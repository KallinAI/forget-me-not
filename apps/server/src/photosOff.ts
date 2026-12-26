import { addDays, type PhotosOffChange } from "@forget-me-not/schema";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { lookAgain } from "./connect/connections.ts";
import type { Db, DbOrTx } from "./db/client.ts";
import { asked, days, entries, entryPhotos, notes, photosOff } from "./db/schema.ts";

/**
 * Photos that you took off their day, because they have nothing to do with it.
 * In Immich they stay the way they are. Here they are as good as not there:
 * whatever reads photos from Immich, or puts some on an entry, leaves out those
 * that `photosTakenOff` names. Only one that is on a note is still that note's.
 *
 * Every function here is scoped to one owner. Nothing reads or writes across accounts.
 */

/** Which photos those are, of all days, by their id in Immich. */
export async function photosTakenOff(db: DbOrTx, ownerId: string): Promise<ReadonlySet<string>> {
  const rows = await db.select({ id: photosOff.immichId }).from(photosOff).where(eq(photosOff.ownerId, ownerId));
  return new Set(rows.map(({ id }) => id));
}

/** Takes photos off a day and off every entry that has them, or puts them back on both. Doing either once more changes nothing. */
export async function takePhotosOff(db: Db, ownerId: string, date: string, { photos, off }: PhotosOffChange): Promise<void> {
  const ids = [...new Set(photos)];
  // A photo from after midnight is held against the evening before.
  const before = addDays(date, -1);
  await db.transaction(async (tx) => {
    // The notes first, like everything else that changes their entries.
    await tx.select({ id: notes.id }).from(notes).where(and(eq(notes.ownerId, ownerId), inArray(notes.day, [before, date, addDays(date, 1)]))).orderBy(asc(notes.id)).for("update");
    // This is something you did to the day, so undoing an import of it leaves it be.
    await tx.insert(days).values({ ownerId, day: date }).onConflictDoUpdate({ target: [days.ownerId, days.day], set: { updatedAt: sql`now()` } });
    await (off ? takeOff(tx, ownerId, date, ids) : putBack(tx, ownerId, ids));
    // Who was there and where may have come from them.
    await lookAgain(tx, ownerId, [before, date]);
  });
}

async function takeOff(tx: DbOrTx, ownerId: string, day: string, ids: readonly string[]): Promise<void> {
  const had = await tx
    .select({ entryId: entryPhotos.entryId, immichId: entryPhotos.immichId, kind: entryPhotos.kind, takenAt: entryPhotos.takenAt, lat: entryPhotos.lat, lng: entryPhotos.lng })
    .from(entryPhotos)
    .innerJoin(entries, eq(entries.id, entryPhotos.entryId))
    .where(and(eq(entries.ownerId, ownerId), inArray(entryPhotos.immichId, [...ids])));
  const wasOn = (id: string) => had.filter(({ immichId }) => immichId === id).map(({ entryId, kind, takenAt, lat, lng }) => ({ entryId, kind, takenAt: takenAt.toISOString(), lat, lng }));
  await tx.insert(photosOff).values(ids.map((id) => ({ ownerId, immichId: id, day, wasOn: wasOn(id) }))).onConflictDoNothing();
  if (had.length > 0) await tx.delete(entryPhotos).where(and(inArray(entryPhotos.entryId, had.map(({ entryId }) => entryId)), inArray(entryPhotos.immichId, [...ids])));
  // What was asked about them is asked anew by the next look, about the ones that are left.
  const isAboutThem = sql`exists (select 1 from jsonb_array_elements(${asked.about} -> 'photos') as photo where photo ->> 'id' = any(${sql.param(ids)}::text[]))`;
  await tx.delete(asked).where(and(eq(asked.ownerId, ownerId), eq(asked.state, "open"), inArray(asked.kind, ["photos", "face"]), isAboutThem));
}

async function putBack(tx: DbOrTx, ownerId: string, ids: readonly string[]): Promise<void> {
  const back = await tx.delete(photosOff).where(and(eq(photosOff.ownerId, ownerId), inArray(photosOff.immichId, [...ids]))).returning({ immichId: photosOff.immichId, wasOn: photosOff.wasOn });
  const rows = back.flatMap(({ immichId, wasOn }) => wasOn.map(({ takenAt, ...its }) => ({ ...its, immichId, takenAt: new Date(takenAt) })));
  if (rows.length === 0) return;
  // An entry can be gone by now.
  const there = await tx.select({ id: entries.id }).from(entries).where(and(eq(entries.ownerId, ownerId), inArray(entries.id, rows.map(({ entryId }) => entryId))));
  const its = rows.filter(({ entryId }) => there.some(({ id }) => id === entryId));
  if (its.length > 0) await tx.insert(entryPhotos).values(its).onConflictDoNothing();
}
