import { listNote } from "@forget-me-not/schema";
import { and, eq, inArray, sql } from "drizzle-orm";
import { freshId } from "./assist/match.ts";
import type { DbOrTx } from "./db/client.ts";
import { asked, importRecords, listItems, lists, type ThereAlready } from "./db/schema.ts";
import { SaveProblem } from "./things.ts";

/**
 * Something is on a list once. When it is put there again after it was ticked
 * off, or two on a list become one, one of them goes, and whatever spoke of
 * that speaks of the other from then on.
 *
 * Every function here is scoped to one owner. Nothing reads or writes across accounts.
 */

export type Item = typeof listItems.$inferSelect;

/** The one that is on the list now, by the names of now, and the note that asked for it. */
type Stays = Omit<ThereAlready, "anew"> & { noteId: string | null };

/** Keeps with a note that what it asked for is on a list because of something else, so that its day can say so whatever becomes of the list. */
export async function keepThere(tx: DbOrTx, ownerId: string, noteId: string, there: ThereAlready): Promise<void> {
  const { itemId, list, name, anew } = there;
  await tx
    .insert(asked)
    .values({ id: freshId(noteId, `there|${itemId}`), ownerId, noteId, kind: "list", text: `"${name}" is on "${list}"${anew ? "" : " already"}.`, about: { there }, state: "answered" })
    .onConflictDoNothing();
}

/** The same for a whole list that was there already when a note asked for it. */
export async function keepListThere(tx: DbOrTx, ownerId: string, noteId: string, { id: listId, name: list }: { id: string; name: string }): Promise<void> {
  await tx
    .insert(asked)
    .values({ id: freshId(noteId, `there|${listId}`), ownerId, noteId, kind: "list", text: `There is a list "${list}" already.`, about: { there: { listId, list } }, state: "answered" })
    .onConflictDoNothing();
}

/** Those of these notes that did something to your lists, or asked for what was there already. They stay when their entry is deleted. */
export async function notesOnLists(db: DbOrTx, noteIds: readonly string[]): Promise<Set<string>> {
  if (noteIds.length === 0) return new Set();
  const ids = [...noteIds];
  const rows = await db
    .select({ id: listItems.noteId })
    .from(listItems)
    .where(inArray(listItems.noteId, ids))
    .union(db.select({ id: lists.noteId }).from(lists).where(inArray(lists.noteId, ids)))
    .union(db.select({ id: asked.noteId }).from(asked).where(and(inArray(asked.noteId, ids), sql`${asked.about} ? 'there'`)));
  return new Set(rows.flatMap(({ id }) => id ?? []));
}

/** One is gone and another is there in its place. What was asked and said about it goes on about that one, and the note that asked for it is not lost. */
export async function giveWay(tx: DbOrTx, ownerId: string, gone: Pick<Item, "id" | "noteId">, { noteId, ...stays }: Stays): Promise<void> {
  const { listId, itemId } = stays;
  const about = (part: "item" | "there") => and(eq(asked.ownerId, ownerId), sql`${asked.about} -> ${part} ->> 'itemId' = ${gone.id}`);
  await tx.update(asked).set({ about: sql`jsonb_set(${asked.about}, '{item}', ${JSON.stringify({ listId, itemId })}::jsonb)` }).where(about("item"));
  await tx.update(asked).set({ about: sql`jsonb_set(${asked.about}, '{there,itemId}', ${JSON.stringify(itemId)}::jsonb)` }).where(about("there"));
  if (gone.noteId && gone.noteId !== noteId) await keepThere(tx, ownerId, gone.noteId, { ...stays, anew: true });
}

/** What two notes about the same come to: both, one under the other, or the one that says it all. */
function bothNotes(first: string | null, second: string | null): string | null {
  if (!first || !second) return first || second;
  const says = (note: string, other: string) => `\n${note}\n`.includes(`\n${other}\n`);
  return says(first, second) ? first : says(second, first) ? second : `${first}\n${second}`;
}

/** The note that is next to one of two that are the same. Nothing of it is cut off, so two that are too long together are refused. */
export function noteOfBoth(there: Item, item: Item, { name, list }: Pick<ThereAlready, "name" | "list">): string | null {
  const note = bothNotes(there.note, item.note);
  if (listNote.nullable().safeParse(note).success) return note;
  throw new SaveProblem(409, `"${name}" is on "${list}" already, and both have a note. Together they are too long. Shorten one of them first.`);
}

/** Makes one of two that are the same: the one that is there stays and takes over what it lacks, and the other one is gone. */
export async function joinItems(tx: DbOrTx, ownerId: string, there: Item, item: Item, names: Pick<ThereAlready, "name" | "list">): Promise<void> {
  const { doneOn, donePrecision, doneEntryId } = there.doneOn === null ? item : there;
  const noteId = there.noteId ?? item.noteId;
  await tx
    .update(listItems)
    .set({
      note: noteOfBoth(there, item, names),
      suggestedBy: there.suggestedBy ?? item.suggestedBy,
      noteId,
      reaction: there.reaction ?? item.reaction,
      notBy: [...new Set([...there.notBy, ...item.notBy])],
      doneOn,
      donePrecision,
      doneEntryId,
    })
    .where(eq(listItems.id, there.id));
  // The file that brought in the one that is gone has it here now, and does not put it back.
  await tx.update(importRecords).set({ targetId: there.id }).where(and(eq(importRecords.ownerId, ownerId), eq(importRecords.type, "item"), eq(importRecords.targetId, item.id)));
  await tx.delete(listItems).where(eq(listItems.id, item.id));
  await giveWay(tx, ownerId, item, { listId: there.listId, itemId: there.id, noteId, ...names });
}
