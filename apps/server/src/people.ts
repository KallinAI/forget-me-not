import { birthdayInWords } from "@forget-me-not/schema";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import { isMore, says, settleBirthday } from "./birthdays.ts";
import type { DbOrTx } from "./db/client.ts";
import { comparisons, entryLinks, importRecords, listItems, lists, taggings, taggingValues, thingIds, things } from "./db/schema.ts";
import { joinItems } from "./items.ts";

type Known = Record<string, unknown>;
const said = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/**
 * What is known of somebody who was in the log twice. What it says of the one
 * who stays, it goes on saying. What was only known of the other one comes with
 * it, and what was said of them differently goes with the notes, so that none of
 * it is lost. Somebody you know does not get famous by that.
 */
function asOne(stays: Known, gone: Known): Known {
  const [born, other] = [said(stays.birthday), said(gone.birthday)];
  const birthday = isMore(born, other) ? other : born || other;
  const relationship = said(stays.relationship) || said(gone.relationship);
  const own = said(stays.notes);
  const more = [said(gone.relationship), other && !says(birthday, other) ? `Birthday ${birthdayInWords(other)}` : "", said(gone.notes)];
  const isNew = (line: string, at: number) => ![relationship, own, ...more.slice(0, at)].some((before) => before.toLowerCase().includes(line.toLowerCase()));
  const notes = [own, ...more.filter(isNew)].filter(Boolean).join("\n");
  return { ...stays, ...(birthday ? { birthday } : {}), ...(relationship ? { relationship } : {}), ...(notes ? { notes } : {}) };
}

/**
 * Makes one person of two: "Mirela", whom the assistant made of a first name,
 * was Mirela Sands all along. Whatever says something of `from` says it of `to`
 * from then on, wherever it stands, and `from` is gone. No entry counts as
 * changed by that.
 *
 * Scoped to one owner. Nothing reads or writes across accounts.
 */
export async function mergePeople(tx: DbOrTx, ownerId: string, from: string, to: string): Promise<void> {
  const both = await tx.select({ id: things.id, name: things.name, data: things.data }).from(things).where(and(eq(things.ownerId, ownerId), eq(things.kind, "person"), or(eq(things.id, from), eq(things.id, to)))).for("update");
  const [gone, stays] = [from, to].map((id) => both.find((person) => person.id === id));
  if (from === to || !gone || !stays) return;

  // Whoever was there did not only come up, and nobody was there twice.
  await tx.execute(sql`
    delete from entry_links as l using entry_links as o
    where l.entry_id = o.entry_id and ((l.thing_id = ${from} and o.thing_id = ${to} and (o.role = l.role or l.role = 'mentioned')) or (l.thing_id = ${to} and l.role = 'mentioned' and o.thing_id = ${from} and o.role <> 'mentioned'))`);
  await tx.update(entryLinks).set({ thingId: to }).where(eq(entryLinks.thingId, from));
  await tx.execute(sql`
    delete from tagging_values as v using tagging_values as o
    where v.thing_id = ${from} and o.thing_id = ${to} and (v.target_type, v.target_id, v.detail_id, v.set) = (o.target_type, o.target_id, o.detail_id, o.set)`);
  await tx.update(taggingValues).set({ thingId: to }).where(eq(taggingValues.thingId, from));

  const same = { updatedAt: sql`${listItems.updatedAt}` };
  await tx.update(listItems).set({ suggestedBy: to, ...same }).where(eq(listItems.suggestedBy, from));
  // On a list of both they are one, with all that it says of either.
  const listed = await tx.select({ item: listItems, list: lists.name }).from(listItems).innerJoin(lists, eq(lists.id, listItems.listId)).where(inArray(listItems.thingId, [from, to])).orderBy(listItems.listId);
  for (const { item, list } of listed.filter(({ item: { thingId } }) => thingId === from)) {
    const there = listed.find((one) => one.item.thingId === to && one.item.listId === item.listId);
    if (there) await joinItems(tx, ownerId, there.item, item, { list, name: stays.name });
  }
  await tx.update(listItems).set({ thingId: to, ...same }).where(eq(listItems.thingId, from));
  await tx.delete(comparisons).where(or(eq(comparisons.winnerId, from), eq(comparisons.loserId, from)));

  await tx.execute(sql`delete from thing_ids as t using thing_ids as o where t.thing_id = ${from} and o.thing_id = ${to} and (t.source, t.external_id) = (o.source, o.external_id)`);
  await tx.update(thingIds).set({ thingId: to }).where(eq(thingIds.thingId, from));
  await tx.execute(sql`insert into taggings (tag_id, target_type, target_id) select tag_id, target_type, ${to}::uuid from taggings where target_type = 'thing' and target_id = ${from} on conflict do nothing`);
  await tx.delete(taggings).where(and(eq(taggings.targetType, "thing"), eq(taggings.targetId, from)));

  // What was asked and answered goes by ids too, and so does what was picked next to old photos, or put on an entry by hand.
  const renamed = (column: string) => sql`${sql.raw(column)} = replace(${sql.raw(column)}::text, ${from}::text, ${to}::text)::jsonb`;
  await tx.execute(sql`
    update asked set ${renamed("about")}, ${renamed("choices")}, ${renamed("made")}, answer = replace(answer, ${from}::text, ${to}::text)
    where owner_id = ${ownerId} and position(${from}::text in concat(about, choices, made, answer)) > 0`);
  await tx.execute(sql`update photo_groups set ${renamed("shown")} where owner_id = ${ownerId} and position(${from}::text in shown::text) > 0`);
  await tx.execute(sql`update notes set ${renamed("given")} where owner_id = ${ownerId} and position(${from}::text in given::text) > 0`);
  // The same file knows them again. It did not make the one who stays, so undoing it must not take them out.
  await tx.update(importRecords).set({ targetId: to, made: false }).where(and(eq(importRecords.ownerId, ownerId), eq(importRecords.type, "thing"), eq(importRecords.targetId, from)));
  // The birthdays an import put on pages, so that it can still be undone.
  await tx.execute(sql`update import_batches set ${renamed("counts")} where owner_id = ${ownerId} and position(${from}::text in counts::text) > 0`);

  const data = asOne(stays.data, gone.data);
  if (Object.keys(data).some((key) => data[key] !== stays.data[key])) await tx.update(things).set({ data }).where(eq(things.id, to));
  // Nobody has to be asked for what one of the two pages said.
  if (data.birthday) await settleBirthday(tx, ownerId, to, "when");
  await tx.delete(things).where(eq(things.id, from));
}
