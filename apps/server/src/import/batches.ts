import { type ImportBatchDTO, type ImportCounts, type ImportUndoneDTO, PASTED_SOURCE, PHOTOS_SOURCE, TIMELINE_SOURCE, UNKNOWN_DATE } from "@forget-me-not/schema";
import { and, desc, eq, inArray, isNotNull, isNull, like, not, notInArray, or, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { takeBack } from "../birthdays.ts";
import { IMMICH_PERSON } from "../connect/connections.ts";
import type { Db, DbOrTx } from "../db/client.ts";
import { type AskedBirthday, days, entries, entryLinks, entrySources, importBatches, importRecords, listItems, lists, tagDetails, taggings, taggingValues, tags, thingIds, things } from "../db/schema.ts";
import { settleNotes } from "../placing.ts";
import { hydrateEntries, newestFirst } from "../queries.ts";
import { noCounts } from "./load.ts";
import { entryInShort } from "./said.ts";
import { GOOGLE_PLACE } from "./timeline.ts";

/** Every function here is scoped to one owner. Nothing reads or writes across accounts. */

type RecordType = (typeof importRecords.$inferSelect)["type"];
type Imported = typeof days | typeof entries | typeof lists | typeof listItems | typeof tags | typeof things;

/** Nothing was done with a row since it was made. Compared here, where the times keep their full precision. */
const untouched = (row: Imported) => sql`${row.updatedAt} = ${row.createdAt}`;

const isEmpty = sql`not exists (select 1 from ${listItems} where ${listItems.listId} = ${lists.id})`;
const dish = alias(things, "dish");
/** Something else in the log is about a thing that came with this import. */
const isNeeded = (batchId: SQL) =>
  or(
    sql`exists (select 1 from ${entryLinks} where ${entryLinks.thingId} = ${things.id})`,
    sql`exists (select 1 from ${taggingValues} where ${taggingValues.thingId} = ${things.id})`,
    sql`exists (select 1 from ${listItems} where ${listItems.thingId} = ${things.id} or ${listItems.suggestedBy} = ${things.id})`,
    sql`exists (select 1 from ${things} as ${dish} where ${dish.placeId} = ${things.id})`,
    // A face in your photos that you said is this person, unless the file said so.
    sql`exists (select 1 from ${thingIds} where ${thingIds.thingId} = ${things.id} and ${thingIds.source} = 'immich_person' and not exists (
      select 1 from ${importRecords} where ${importRecords.batchId} = ${batchId} and ${importRecords.type} = 'thing' and ${importRecords.targetId} = ${things.id}
        and ${importRecords.record} -> 'ids' -> 'immich_person' ? ${thingIds.externalId}))`,
  ) as SQL;
const isUnused = sql`not exists (select 1 from ${taggings} where ${taggings.tagId} = ${tags.id}) and not exists (select 1 from ${lists} where ${lists.tagId} = ${tags.id})`;

/** What a record became is still in the log, and `such`. */
const isIn = (type: RecordType, table: Imported | typeof tagDetails, such = sql`true`) =>
  sql`(${importRecords.type} = ${type} and exists (select 1 from ${table} where ${table.id} = ${importRecords.targetId} and ${such}))`;
const isThere = or(isIn("thing", things), isIn("entry", entries), isIn("list", lists), isIn("item", listItems), isIn("day", days), isIn("tag", tags), isIn("tag", tagDetails)) as SQL;
/** An undo had to leave it because something needed it, and nothing does any more. What you changed is never free. */
const isFree = or(
  isIn("list", lists, sql`${untouched(lists)} and ${isEmpty}`),
  isIn("thing", things, sql`${untouched(things)} and not (${isNeeded(sql`${importBatches.id}`)})`),
  isIn("tag", tags, sql`${untouched(tags)} and ${isUnused}`),
) as SQL;

/** What was imported, the latest first. */
export async function listImports(db: DbOrTx, ownerId: string): Promise<ImportBatchDTO[]> {
  const rows = await db.select().from(importBatches).where(eq(importBatches.ownerId, ownerId)).orderBy(desc(importBatches.createdAt), importBatches.id);
  const undone = rows.filter(({ undoneAt }) => undoneAt !== null).map(({ id }) => id);
  const hasSome = (such: SQL) => sql`exists (select 1 from ${importRecords} where ${importRecords.batchId} = ${importBatches.id} and ${such})`;
  // Something of it is free by now, or nothing of it is there any more, and it is only to be forgotten.
  const isUnfinished = or(hasSome(isFree), not(hasSome(isThere)));
  const unfinished = undone.length === 0 ? [] : await db.select({ id: importBatches.id }).from(importBatches).where(and(eq(importBatches.ownerId, ownerId), inArray(importBatches.id, undone), isUnfinished));
  return rows.map(({ id, source, filename, createdAt, counts, undoneAt }) => ({
    id,
    source,
    filename,
    createdAt: createdAt.toISOString(),
    inserted: { ...noCounts(), ...counts.inserted },
    undoneAt: undoneAt?.toISOString() ?? null,
    canUndo: undoneAt === null || unfinished.some((one) => one.id === id),
  }));
}

/** Which parts of a pasted note came in before, by their keys (`noteKey`). One whose entries you deleted since counts too: it does not come back. */
export async function knownNotes(db: DbOrTx, ownerId: string, keys: readonly string[]): Promise<string[]> {
  const rows = await db
    .select({ sourceId: importRecords.sourceId })
    .from(importRecords)
    .where(and(eq(importRecords.ownerId, ownerId), eq(importRecords.source, PASTED_SOURCE), eq(importRecords.type, "entry"), like(importRecords.sourceId, "note:%")));
  const there = new Set(rows.map(({ sourceId }) => sourceId.replace(/:\d+$/, "")));
  return keys.filter((key) => there.has(key));
}

/**
 * Takes an import out of the log again. What you changed since stays, and so
 * does everything that something else needs by now. Null when there is no such
 * import. After that the same file comes in as if it had never been there.
 * It can be asked for again, when its answer got lost on the way.
 */
export async function undoImport(db: Db, ownerId: string, batchId: string): Promise<ImportUndoneDTO | null> {
  return db.transaction(async (tx) => {
    const [batch] = await tx
      .select({
        source: importBatches.source,
        birthdays: sql<AskedBirthday[] | null>`${importBatches.counts} -> 'birthdays'`,
        undone: sql<ImportCounts | null>`${importBatches.counts} -> 'undone'`,
      })
      .from(importBatches)
      .where(and(eq(importBatches.id, batchId), eq(importBatches.ownerId, ownerId)))
      .for("update");
    if (!batch) return null;

    const madeHere = (type: RecordType) =>
      tx
        .select({ id: importRecords.targetId })
        .from(importRecords)
        .where(and(eq(importRecords.batchId, batchId), eq(importRecords.type, type), eq(importRecords.made, true)));
    const removed = noCounts();
    removed.birthdays = await takeBack(tx, (batch.birthdays ?? []).map((birthday) => ({ ownerId, about: { birthday } })));

    // The quick notes an export's entries were built from may be free again afterwards.
    const noted = await tx
      .selectDistinct({ noteId: entrySources.noteId })
      .from(entrySources)
      .where(and(inArray(entrySources.entryId, madeHere("entry")), isNotNull(entrySources.noteId)));

    const goneDays = await tx.delete(days).where(and(eq(days.ownerId, ownerId), inArray(days.id, madeHere("day")), untouched(days))).returning({ id: days.id });
    removed.days = goneDays.length;

    const goneEntries = await tx
      .delete(entries)
      .where(and(eq(entries.ownerId, ownerId), inArray(entries.id, madeHere("entry")), untouched(entries)))
      .returning({ id: entries.id });
    removed.entries = goneEntries.length;
    // Tags point at either kind and do not go by themselves.
    const untag = (gone: readonly { id: string }[]) => tx.execute(sql`delete from ${taggings} where ${taggings.targetId} = any(${sql.param(gone.map(({ id }) => id))}::uuid[])`);
    await untag(goneEntries);

    const goneItems = await tx.delete(listItems).where(and(inArray(listItems.id, madeHere("item")), untouched(listItems))).returning({ id: listItems.id });
    removed.items = goneItems.length;
    const goneLists = await tx
      .delete(lists)
      .where(and(eq(lists.ownerId, ownerId), inArray(lists.id, madeHere("list")), untouched(lists), isEmpty))
      .returning({ id: lists.id });
    removed.lists = goneLists.length;

    // Whose face or which place it was is asked again when the photos or the Timeline are looked through the next time.
    const idsFrom = batch.source === PHOTOS_SOURCE ? IMMICH_PERSON : batch.source === TIMELINE_SOURCE ? GOOGLE_PLACE : null;
    if (idsFrom) {
      await tx.execute(sql`
        delete from ${thingIds} using ${importRecords}
        where ${importRecords.batchId} = ${batchId} and ${importRecords.type} = 'thing' and not ${importRecords.made}
          and ${thingIds.thingId} = ${importRecords.targetId} and ${thingIds.source} = ${idsFrom}
          and ${importRecords.record} -> 'ids' -> ${idsFrom}::text ? ${thingIds.externalId}
      `);
    }

    // Dishes first: a place stays as long as one of its dishes does.
    const goneThings: { id: string }[] = [];
    for (const kind of [eq(things.kind, "dish"), sql`${things.kind} <> 'dish'`]) {
      goneThings.push(
        ...(await tx
          .delete(things)
          .where(and(eq(things.ownerId, ownerId), kind, inArray(things.id, madeHere("thing")), untouched(things), sql`not (${isNeeded(sql`${batchId}`)})`))
          .returning({ id: things.id })),
      );
    }
    removed.things = goneThings.length;
    await untag(goneThings);

    // A detail that a tag of yours got, unless something says it by now or the tag was changed.
    await tx.delete(tagDetails).where(
      and(
        inArray(tagDetails.id, madeHere("tag")),
        sql`not exists (select 1 from ${taggingValues} where ${taggingValues.detailId} = ${tagDetails.id})`,
        sql`exists (select 1 from ${tags}, ${importBatches} where ${tags.id} = ${tagDetails.tagId} and ${importBatches.id} = ${batchId} and ${tags.updatedAt} <= ${importBatches.createdAt})`,
      ),
    );
    const goneTags = await tx
      .delete(tags)
      .where(and(eq(tags.ownerId, ownerId), inArray(tags.id, madeHere("tag")), untouched(tags), isUnused))
      .returning({ id: tags.id });
    removed.tags = goneTags.length;

    await settleNotes(tx, ownerId, noted.flatMap(({ noteId }) => noteId ?? []), "dismiss");

    // Only what is still there is remembered, so that the file does not bring it in a second time.
    await tx.delete(importRecords).where(and(eq(importRecords.batchId, batchId), or(eq(importRecords.made, false), sql`not (${isThere})`)));
    const rest = await tx.select({ type: importRecords.type, targetId: importRecords.targetId }).from(importRecords).where(eq(importRecords.batchId, batchId));
    if (rest.length === 0) {
      await tx.delete(importBatches).where(eq(importBatches.id, batchId));
      return { removed, kept: [], imports: await listImports(tx, ownerId) };
    }
    // Asked for again, with nothing left to take out: what was taken out then.
    const before = Object.values(removed).every((count) => count === 0) ? batch.undone : null;
    if (!before) {
      // The birthdays are done with. One of them that is on a page again was put there by you.
      await tx
        .update(importBatches)
        .set({ undoneAt: sql`now()`, counts: sql`(${importBatches.counts} - 'birthdays') || ${JSON.stringify({ undone: removed })}::jsonb` })
        .where(eq(importBatches.id, batchId));
    }
    return { removed: { ...removed, ...before }, kept: await namesOf(tx, ownerId, rest), imports: await listImports(tx, ownerId) };
  });
}

/** What stayed of an import, by the names it goes by. */
async function namesOf(tx: DbOrTx, ownerId: string, rest: readonly { type: RecordType; targetId: string }[]): Promise<ImportUndoneDTO["kept"]> {
  const ids = (type: RecordType) => rest.filter((record) => record.type === type).map(({ targetId }) => targetId);
  const stayed = await hydrateEntries(tx, ownerId, await tx.select().from(entries).where(inArray(entries.id, ids("entry"))).orderBy(...newestFirst));
  const named = {
    list: await tx.select({ id: lists.id, name: lists.name }).from(lists).where(inArray(lists.id, ids("list"))).orderBy(lists.name),
    // Only where neither its list nor the thing itself is named here.
    item: await tx
      .select({ id: listItems.id, name: sql<string>`coalesce(${things.name}, ${listItems.line}) || ' on “' || ${lists.name} || '”'` })
      .from(listItems)
      .innerJoin(lists, eq(lists.id, listItems.listId))
      .leftJoin(things, eq(things.id, listItems.thingId))
      .where(and(inArray(listItems.id, ids("item")), notInArray(lists.id, ids("list")), or(isNull(listItems.thingId), notInArray(listItems.thingId, ids("thing")))))
      .orderBy(lists.name, listItems.position),
    entry: stayed.map((entry) => ({ id: entry.id, name: entryInShort(entry), ...(entry.title === null && entry.date !== UNKNOWN_DATE ? { date: entry.date } : {}) })),
    day: await tx.select({ id: days.id, name: days.day }).from(days).where(inArray(days.id, ids("day"))).orderBy(desc(days.day)),
    thing: await tx.select({ id: things.id, name: things.name }).from(things).where(inArray(things.id, ids("thing"))).orderBy(things.name),
    tag: [
      ...(await tx.select({ id: tags.id, name: sql<string>`'#' || ${tags.name}` }).from(tags).where(inArray(tags.id, ids("tag"))).orderBy(tags.name)),
      ...(await tx
        .select({ id: tagDetails.id, name: sql<string>`${tagDetails.name} || ' (#' || ${tags.name} || ')'` })
        .from(tagDetails)
        .innerJoin(tags, eq(tags.id, tagDetails.tagId))
        .where(inArray(tagDetails.id, ids("tag")))
        .orderBy(tags.name, tagDetails.position)),
    ],
  };
  return (["list", "item", "entry", "day", "thing", "tag"] as const).flatMap((type) => named[type].map((one) => ({ type, ...one })));
}
