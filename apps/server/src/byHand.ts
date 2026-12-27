import { createHash } from "node:crypto";
import { type EntryAsOpened, type EntryDTO, type entrySave, MAX_NOTE_CHARS, onTopOf } from "@forget-me-not/schema";
import { and, asc, desc, eq, isNotNull, sql } from "drizzle-orm";
import type { z } from "zod";
import { asSave } from "./assist/change.ts";
import { norm, words } from "./assist/match.ts";
import type { Db, DbOrTx } from "./db/client.ts";
import { asked, entries, entrySources, type GivenByHand, notes, tags } from "./db/schema.ts";
import { saveEntry } from "./entries.ts";
import { hydrateEntries } from "./queries.ts";
import { asWords } from "./shown.ts";

/**
 * An entry that you write by hand is filled in like a note: whoever and
 * whatever its words name gets on it, and tags that fit. For that it gets a note
 * behind it, with its words, and with what you put on it yourself
 * (`notes.given`). That always stays the way you left it. The assistant only
 * adds to it, and "Just my words" takes away what it added and nothing else.
 *
 * One without words or without a whole date has nothing to read, or no day that
 * its words are about, and stays as it is. So does one made out of notes: those
 * are read themselves.
 *
 * Every function here is scoped to one owner. Nothing reads or writes across accounts.
 */

type Saving = z.output<typeof entrySave>;
type NoteRow = typeof notes.$inferSelect;

/** An entry the way the app has it open. */
const asOpened = (entry: EntryDTO): EntryAsOpened => {
  const { date, title, body, tags: its, links, noteIds, mediaIds } = asSave(entry);
  const tagValues = entry.tagValues.map(({ tag, name, thing, words: said, set }) => ({ tag, detail: name, ...(thing ? { thingId: thing.id } : { words: said ?? "" }), set }));
  return { date, title, body, tags: its, links, noteIds, mediaIds, tagValues, photos: entry.sources.photos, events: entry.sources.events };
};

/** Stands for a save, to know it again when it is sent once more because the answer was lost. */
const stampOf = (input: Saving) => createHash("sha256").update(JSON.stringify(input)).digest("hex");

const isWholeDate = (date: string) => /^\d{4}-\d\d-\d\d$/.test(date);

/** Whether there is anything to read in an entry, and a day that it is about. */
function canBeRead({ date, title, body }: Pick<EntryDTO, "date" | "title" | "body">): boolean {
  const said = asWords({ title, body });
  return isWholeDate(date) && said !== "" && said.length <= MAX_NOTE_CHARS;
}

async function lockEntry(tx: DbOrTx, ownerId: string, entryId: string): Promise<EntryDTO | undefined> {
  const rows = await tx.select().from(entries).where(and(eq(entries.id, entryId), eq(entries.ownerId, ownerId))).for("update");
  return (await hydrateEntries(tx, ownerId, rows))[0];
}

/** The note behind an entry that you wrote by hand. It goes by the id of its entry, also when that was deleted. */
const lockBehind = async (tx: DbOrTx, ownerId: string, entryId: string): Promise<(NoteRow & { given: GivenByHand }) | undefined> => {
  const [note] = await tx.select().from(notes).where(and(eq(notes.ownerId, ownerId), eq(notes.clientId, entryId), isNotNull(notes.given))).for("update");
  return note?.given ? { ...note, given: note.given } : undefined;
};

/** What you changed about an entry, besides its words and what you put there. */
interface Changes {
  /** Who and what you took off it, and which tags. */
  off: GivenByHand["off"];
  tagsOff: string[];
  /** Tags whose details you changed. */
  detailed: string[];
  /** You picked photos or plans, or took off something that came from there. */
  picked: boolean;
}

const NOTHING: Changes = { off: [], tagsOff: [], detailed: [], picked: false };

const has = (tags: readonly string[], tag: string) => tags.some((one) => norm(one) === norm(tag));
const idsOf = (all: readonly { id: string }[] = []) => all.map(({ id }) => id).sort().join();

/** What the details of a tag say, to be compared. */
const saysOf = (values: EntryAsOpened["tagValues"] = [], tag: string) =>
  values
    .filter((value) => norm(value.tag) === norm(tag))
    .map(({ detail, thingId, words: said, set = 0 }) => norm(`${set} ${detail} ${thingId ?? said}`))
    .sort()
    .join("\n");

function changesSince(before: EntryDTO, opened: EntryAsOpened, yours: Saving): Changes {
  const gone = opened.links.filter(({ thingId }) => !yours.links.some((link) => link.thingId === thingId)).map(({ thingId }) => thingId);
  const its = before.links.filter(({ thing }) => gone.includes(thing.id));
  const isNew = (was: readonly { id: string }[] | undefined, now: readonly { id: string }[] | undefined) => now !== undefined && idsOf(was) !== idsOf(now);
  return {
    off: [...new Map(its.map(({ thing: { id, kind, name } }) => [id, { id, kind, name }])).values()],
    tagsOff: opened.tags.filter((tag) => !has(yours.tags, tag)),
    detailed: yours.tagValues ? [...(opened.tagValues ?? []), ...yours.tagValues].map(({ tag }) => tag).filter((tag) => saysOf(opened.tagValues, tag) !== saysOf(yours.tagValues, tag)) : [],
    picked: isNew(opened.photos, yours.photos) || isNew(opened.events, yours.events) || its.some(({ detail }) => detail.from !== undefined),
  };
}

/** What is on an entry once you saved it. All of that is yours from then on, also what the assistant had added to it before. */
async function givenIn(tx: DbOrTx, ownerId: string, entry: EntryDTO, { title, first, was, changes }: { title: string | null; first: string; was: GivenByHand | null; changes: Changes }): Promise<GivenByHand> {
  const picked = (was?.picked ?? false) || changes.picked;
  const names = [...changes.detailed, ...entry.tagValues.map(({ tag }) => tag)].map((tag) => tag.toLowerCase());
  const detailed = names.length === 0 ? [] : await tx.select({ id: tags.id }).from(tags).where(and(eq(tags.ownerId, ownerId), sql`lower(${tags.name}) = any(${sql.param(names)}::text[])`));
  return {
    title,
    body: entry.body,
    // What came out of photos or the calendar is worked out anew each time those are looked at.
    links: entry.links.filter(({ detail }) => !detail.from).map(({ role, detail, thing }) => ({ role, thingId: thing.id, detail })),
    values: entry.tagValues.map(({ detailId, thing, words: said, set }) => ({ detailId, thingId: thing?.id ?? null, words: said, set })),
    detailed: [...new Set([...(was?.detailed ?? []), ...detailed.map(({ id }) => id)])],
    photos: picked ? entry.sources.photos : [],
    events: picked ? entry.sources.events : [],
    picked,
    off: [...new Map([...(was?.off ?? []), ...changes.off].map((one) => [one.id, one])).values()].filter(({ id }) => !entry.links.some(({ thing }) => thing.id === id)),
    first,
  };
}

const UNREAD = { readState: "waiting", readVersion: 0, readAttempts: 0, readNextAt: null, readError: null } as const;

/** It is the assistant's to fill in, for as long as nobody changes it. */
const handOver = (tx: DbOrTx, entryId: string, noteId: string) =>
  tx.update(entries).set({ source: "note", sourceId: noteId, clioAt: sql`now()`, updatedAt: sql`now()` }).where(eq(entries.id, entryId));

/** Puts a note behind an entry that has none, with its words, to be read. */
async function putBehind(tx: DbOrTx, ownerId: string, entry: EntryDTO, first: string, { at = new Date(), timezone }: { at?: Date; timezone?: string | undefined } = {}): Promise<void> {
  const [last] = timezone ? [] : await tx.select({ timezone: notes.timezone }).from(notes).where(eq(notes.ownerId, ownerId)).orderBy(desc(notes.capturedAt)).limit(1);
  const picked = entry.sources.photos.length > 0 || entry.sources.events.length > 0;
  const fields = {
    capturedAt: at,
    timezone: timezone ?? last?.timezone ?? "UTC",
    day: entry.date,
    text: asWords(entry),
    status: "used" as const,
    // You wrote it as one entry, so it stays one.
    alone: true,
    tagsOn: entry.tags,
    tagsOff: [],
    given: await givenIn(tx, ownerId, entry, { title: entry.title, first, was: null, changes: { ...NOTHING, picked } }),
    ...UNREAD,
  };
  const [note] = await tx
    .insert(notes)
    .values({ ownerId, clientId: entry.id, ...fields })
    // One is left from before the entry was deleted.
    .onConflictDoUpdate({ target: [notes.ownerId, notes.clientId], set: fields, setWhere: isNotNull(notes.given) })
    .returning({ id: notes.id });
  if (!note) return;
  await tx.insert(entrySources).values({ entryId: entry.id, noteId: note.id });
  await handOver(tx, entry.id, note.id);
}

/** Whether some words say anything that the ones before did not. */
function saysMore(now: string, before: string | null): boolean {
  const had = new Set(words(before ?? ""));
  return words(now).some((word) => !had.has(word));
}

/** Whom you took off an entry, no answer from before brings back. */
async function dropFromAnswers(tx: DbOrTx, noteId: string, off: Changes["off"]): Promise<void> {
  if (off.length === 0) return;
  const answered = await tx.select({ id: asked.id, made: asked.made }).from(asked).where(and(eq(asked.noteId, noteId), eq(asked.state, "answered")));
  for (const { id, made } of answered) {
    const left = made.filter(({ thingId }) => !off.some((one) => one.id === thingId));
    if (left.length < made.length) await tx.update(asked).set({ made: left }).where(eq(asked.id, id));
  }
}

/** The note behind an entry says what you made of that. With words that say something new it is read again, and until then the entry waits for that. */
async function keepBehind(tx: DbOrTx, ownerId: string, note: NoteRow & { given: GivenByHand }, entry: EntryDTO, title: string | null, changes: Changes, isRead: boolean): Promise<void> {
  const given = await givenIn(tx, ownerId, entry, { title, first: note.given.first, was: note.given, changes });
  const text = asWords(given);
  await dropFromAnswers(tx, note.id, changes.off);
  const isWaiting = note.readState === "waiting";
  const isAgain = isRead && note.readState !== "off" && canBeRead({ ...entry, title }) && (isWaiting || saysMore(text, note.text));
  await tx
    .update(notes)
    .set({
      text: text || null,
      ...(isWholeDate(entry.date) ? { day: entry.date } : {}),
      tagsOn: entry.tags,
      tagsOff: [...new Map([...note.tagsOff, ...changes.tagsOff].map((tag) => [norm(tag), tag])).values()].filter((tag) => !has(entry.tags, tag)),
      given,
      ...(isAgain ? UNREAD : isWaiting ? { readState: "done" } : {}),
    })
    .where(eq(notes.id, note.id));
  if (isAgain) await handOver(tx, entry.id, note.id);
}

/** Has an entry of yours read that has nothing behind it yet: a new one, or one that had no words or no day so far. */
async function haveRead(tx: DbOrTx, ownerId: string, saved: { entry: EntryDTO; created: boolean }, first: string, timezone: string | undefined): Promise<{ entry: EntryDTO; created: boolean }> {
  const { entry, created } = saved;
  const [its] = await tx.select({ source: entries.source }).from(entries).where(eq(entries.id, entry.id));
  // One that came in from elsewhere, or that is made of notes, is not one that you wrote by hand.
  if (its?.source !== "manual" || entry.status !== "confirmed" || entry.sources.notes.length > 0 || entry.sources.media.length > 0 || !canBeRead(entry)) return saved;
  await putBehind(tx, ownerId, entry, first, { timezone });
  return { entry: (await lockEntry(tx, ownerId, entry.id)) ?? entry, created };
}

/**
 * Saves an entry that you wrote or changed yourself. With `isRead`, there is a
 * model to read its words with. Safe to repeat, like `saveEntry`: the same save
 * sent again changes nothing, whatever the assistant added in the meantime.
 */
export const saveByHand = (db: Db, ownerId: string, entryId: string, input: Saving, { isRead }: { isRead: boolean }): Promise<{ entry: EntryDTO; created: boolean }> =>
  db.transaction(async (tx) => {
    // Sent twice at the same moment, the second one waits here and finds it done.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${entryId}, 0))`);
    // The note first, like everything else that changes its entries.
    const note = await lockBehind(tx, ownerId, entryId);
    const before = await lockEntry(tx, ownerId, entryId);
    const first = stampOf(input);

    if (!before) {
      const { opened: _, ...yours } = input;
      const noteIds = yours.noteIds.filter((id) => id !== note?.id);
      const saved = await saveEntry(tx, ownerId, entryId, { ...yours, noteIds });
      return isRead ? haveRead(tx, ownerId, saved, first, yours.timezone) : saved;
    }

    if (!note) {
      const saved = await saveEntry(tx, ownerId, entryId, onTopOf(asOpened(before), input));
      return isRead ? haveRead(tx, ownerId, saved, first, input.timezone) : saved;
    }
    if (!input.opened && note.given.first === first) return { entry: before, created: false };
    const opened = input.opened ?? asOpened(before);
    const save = onTopOf(asOpened(before), input);
    // Its own words are no note that could be taken out of it.
    const { entry } = await saveEntry(tx, ownerId, entryId, { ...save, noteIds: [...new Set([...save.noteIds, note.id])] });
    if (entry.sources.notes.length > 1) return { entry, created: false };
    // A title that the assistant made is none of your words, as long as you leave it as it is.
    const isYourTitle = note.given.title !== null || (input.title?.trim() || null) !== (opened.title?.trim() || null);
    await keepBehind(tx, ownerId, note, entry, isYourTitle ? entry.title : null, changesSince(before, opened, input), isRead);
    return { entry: (await lockEntry(tx, ownerId, entryId)) ?? entry, created: false };
  });

/** "That's right", said of an entry you wrote by hand: what was added to it is as good as put there by you. */
export async function keepAdded(tx: DbOrTx, ownerId: string, entryId: string): Promise<void> {
  const note = await lockBehind(tx, ownerId, entryId);
  const entry = note && (await lockEntry(tx, ownerId, entryId));
  if (!entry) return;
  const given = await givenIn(tx, ownerId, entry, { title: note.given.title, first: note.given.first, was: note.given, changes: NOTHING });
  await tx.update(notes).set({ given, tagsOn: entry.tags, updatedAt: sql`${notes.updatedAt}` }).where(eq(notes.id, note.id));
}

/** Entries that you wrote by hand before those were read are read, too. Done once for each, when the server starts. Says how many. */
export async function readByHand(db: Db): Promise<number> {
  const rows = await db
    .select({ id: entries.id, ownerId: entries.ownerId, createdAt: entries.createdAt })
    .from(entries)
    .where(
      and(
        eq(entries.source, "manual"),
        eq(entries.status, "confirmed"),
        eq(entries.datePrecision, "day"),
        sql`${entries.day} is not null and coalesce(${entries.title}, ${entries.body}) is not null and not exists (select 1 from entry_sources as s where s.entry_id = ${entries.id})`,
      ),
    )
    .orderBy(asc(entries.createdAt), asc(entries.id));
  let count = 0;
  for (const { id, ownerId, createdAt } of rows) {
    await db.transaction(async (tx) => {
      const entry = await lockEntry(tx, ownerId, id);
      if (!entry || !canBeRead(entry)) return;
      await putBehind(tx, ownerId, entry, "", { at: createdAt });
      count += 1;
    });
  }
  return count;
}
