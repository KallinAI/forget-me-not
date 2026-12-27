import type { LeftOutDTO } from "@forget-me-not/schema";
import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm";
import type { Db, DbOrTx } from "../db/client.ts";
import { asked, media, notes } from "../db/schema.ts";
import { entriesOfNote, READ_FOR_GOOD, readAgain, thingsIn, typedIn } from "../placing.ts";
import { isTakenOff, shownIn } from "../shown.ts";
import { tieWords } from "../tags.ts";
import { addThings } from "../things.ts";
import { changeEntry, put } from "./change.ts";
import { decisions } from "./clarify.ts";
import { isLeftOut, LEFT_OUT, namesBefore } from "./guess.ts";
import { knownThings } from "./known.ts";
import { type KnownThing, resolveName } from "./match.ts";
import { isNamedIn } from "./mentioned.ts";

/**
 * Names that are nobody to keep. "Leave out “Mirela” from now on" holds for
 * every later note, and none of those says a word about it. So there is a way
 * back, and then it is as if you had not said it: they are on the entries, and
 * you are asked who they are.
 *
 * Every function here is scoped to one owner. Nothing reads or writes across accounts.
 */

const isLeaveOut = (ownerId: string) => and(eq(asked.ownerId, ownerId), eq(asked.kind, "which"), eq(asked.state, "answered"), eq(asked.answer, LEFT_OUT));

/** Whom you left out when you were asked about these entries. */
export async function leftOutOn(db: DbOrTx, ownerId: string, entryIds: readonly string[]): Promise<(LeftOutDTO & { entryId: string })[]> {
  if (entryIds.length === 0) return [];
  const rows = await db
    .select({ entryId: asked.entryId, id: asked.id, about: asked.about })
    .from(asked)
    .where(and(isLeaveOut(ownerId), inArray(asked.entryId, [...entryIds])))
    .orderBy(asc(asked.position), asc(asked.id));
  return rows.flatMap(({ entryId, id, about }) => (entryId && about.link ? [{ entryId, id, name: about.link.name }] : []));
}

/** Every name that is left out wherever it comes up, the last one first. */
export async function leftOutNames(db: DbOrTx, ownerId: string): Promise<LeftOutDTO[]> {
  const rows = await db.select({ id: asked.id, about: asked.about }).from(asked).where(isLeaveOut(ownerId)).orderBy(desc(asked.updatedAt), asc(asked.id));
  if (rows.length === 0) return [];
  const [mine, before, decided] = [await knownThings(db, ownerId), await namesBefore(db, ownerId), await decisions(db, ownerId, "")];
  return [...Map.groupBy(rows, ({ about }) => about.link?.key).values()].flatMap(([last]) => {
    const name = last?.about.link?.name;
    return last && name && isLeftOut(name, mine, decided, before) ? [{ id: last.id, name }] : [];
  });
}

/** Everybody in the log who goes by a name. */
function calledSo(name: string, mine: readonly KnownThing[]): string[] {
  const found = resolveName(mine, { kind: "person", name, placeId: null }, undefined);
  if (found.type === "new") return [];
  return (found.type === "known" ? [found.thing] : found.candidates).map(({ id }) => id);
}

/** Has a question open again, with whomever the name was taken for on the entries of its note, as before you answered. False when it would be another question by now. */
async function openAgain(tx: DbOrTx, ownerId: string, { id, noteId, entryId, about: { link, guess } }: typeof asked.$inferSelect): Promise<boolean> {
  if (!link || !guess || !entryId || isTakenOff(await shownIn(tx, ownerId, noteId), { ...link, id: guess })) return false;
  const mine = await knownThings(tx, ownerId);
  if (!mine.some((thing) => thing.id === guess)) {
    if (calledSo(link.name, mine).length > 0) return false;
    await addThings(tx, ownerId, [{ id: guess, kind: "person", name: link.name, data: link.data, allowSameName: true }], "note");
  }
  for (const entry of await entriesOfNote(tx, noteId)) {
    // One whose words another note keeps comes with the answer about that.
    if (entry.isKept || (entry.id !== entryId && !isNamedIn([entry.title, entry.body].join("\n"), link.name))) continue;
    await changeEntry(tx, ownerId, entry.id, (save) => put(save, { role: link.role, thingId: guess, detail: link.detail }));
    await tieWords(tx, entry.id, link, guess);
  }
  await tx.update(asked).set({ state: "open", answer: null, made: [] }).where(eq(asked.id, id));
  return true;
}

/**
 * Takes it back that a name is left out, wherever that was said. Notes from
 * after that, which nobody asked about, are read again. False when there is
 * nothing to take back.
 */
export async function takeBackLeftOut(db: Db, ownerId: string, id: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [one] = await tx.select({ about: asked.about }).from(asked).where(and(isLeaveOut(ownerId), eq(asked.id, id)));
    const { key, name } = one?.about.link ?? {};
    if (!key || !name) return false;
    const its = and(isLeaveOut(ownerId), sql`${asked.about} -> 'link' ->> 'key' = ${key}`);
    // The notes first, like everything else that changes their entries.
    await tx.select({ id: notes.id }).from(notes).where(inArray(notes.id, tx.select({ id: asked.noteId }).from(asked).where(its))).orderBy(asc(notes.id)).for("update");
    const answers = await tx.select().from(asked).where(its).orderBy(asc(asked.updatedAt), asc(asked.id)).for("update");
    const [first] = answers;
    if (!first) return false;
    const anew: string[] = [];
    for (const question of answers) {
      if (await openAgain(tx, ownerId, question)) continue;
      await tx.delete(asked).where(eq(asked.id, question.id));
      anew.push(question.noteId);
    }

    const people = calledSo(name, await knownThings(tx, ownerId));
    const since = await tx
      .select({ note: notes, heard: sql<string | null>`(select string_agg(${media.transcript}, ' ') from ${media} where ${media.noteId} = ${notes.id})` })
      .from(notes)
      .where(and(eq(notes.ownerId, ownerId), eq(notes.status, "used"), eq(notes.readState, "done"), or(sql`${notes.updatedAt} > ${first.updatedAt}`, inArray(notes.id, anew))))
      .orderBy(asc(notes.id));
    for (const { note, heard } of since) {
      if (!isNamedIn([typedIn(note), heard].filter(Boolean).join("\n"), name)) continue;
      const there = await thingsIn(tx, (await entriesOfNote(tx, note.id)).map((entry) => entry.id));
      if (there.some((thing) => people.includes(thing))) continue;
      const why = note.readVersion < READ_FOR_GOOD ? await readAgain(tx, ownerId, note.id) : "for good";
      // One that is not read again as a whole is still gone over for whom it names.
      if (why && why !== "gone") await tx.update(notes).set({ namedVersion: 0, updatedAt: sql`${notes.updatedAt}` }).where(eq(notes.id, note.id));
    }
    return true;
  });
}
