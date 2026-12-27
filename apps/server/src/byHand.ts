import { createHash } from "node:crypto";
import { type EntryAsOpened, type EntryDTO, type entrySave, localDay, MAX_NOTE_CHARS, onTopOf } from "@forget-me-not/schema";
import { and, asc, desc, eq, inArray, isNull, ne, notInArray, or, sql } from "drizzle-orm";
import type { z } from "zod";
import { asSave } from "./assist/change.ts";
import { LEFT_OUT } from "./assist/guess.ts";
import { norm, words } from "./assist/match.ts";
import { isNamedIn } from "./assist/mentioned.ts";
import type { Db, DbOrTx } from "./db/client.ts";
import { asked, entries, entrySources, type GivenByHand, notes, photoGroups, tags } from "./db/schema.ts";
import { saveEntry } from "./entries.ts";
import { cameIn, dropUnused, handOver, isKeeperOf, ownWordsOf, UNREAD, wordsOfNote } from "./placing.ts";
import { hydrateEntries } from "./queries.ts";
import { asWords, isBehind } from "./shown.ts";
import { forgetWhere } from "./spots.ts";

/**
 * An entry that you write by hand is filled in like a note: whoever and
 * whatever its words name gets on it, and tags that fit. For that it gets a note
 * behind it, with its words, and with what you put on it yourself
 * (`notes.given`). That always stays the way you left it. The assistant only
 * adds to it, and "Just my words" takes away what it added and nothing else.
 *
 * An entry that came of a note is kept the same way from the moment you change
 * it. The note goes on saying what it said. `given.entry` says which entry that
 * is, and from then on that is what is read. Only what is new in it puts anything
 * on it (`given.seen`).
 *
 * One that came in from elsewhere, like a book from Goodreads, stays what it was
 * there. What you write in it later is read in the same way as in one that came
 * of a note: only the new words count.
 *
 * One made of several notes, and one of several that came of the same note, get
 * a note behind them once you write more in them. That one keeps what they say
 * from then on, and the others leave them alone (`given.of`). They still say
 * where it came from.
 *
 * One without words has nothing to read.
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

/** Whether there is anything to read in an entry. */
function canBeRead({ title, body }: Pick<EntryDTO, "title" | "body">): boolean {
  const said = asWords({ title, body });
  return said !== "" && said.length <= MAX_NOTE_CHARS;
}

async function lockEntry(tx: DbOrTx, ownerId: string, entryId: string): Promise<EntryDTO | undefined> {
  const rows = await tx.select().from(entries).where(and(eq(entries.id, entryId), eq(entries.ownerId, ownerId))).for("update");
  return (await hydrateEntries(tx, ownerId, rows))[0];
}

/** All the notes of an entry, and those that are to be part of it, locked in the order in which everything else does that. */
const lockNotes = (tx: DbOrTx, ownerId: string, entryId: string, more: readonly string[] = []): Promise<NoteRow[]> =>
  tx
    .select()
    .from(notes)
    .where(and(eq(notes.ownerId, ownerId), or(inArray(notes.id, [...more]), inArray(notes.id, tx.select({ id: entrySources.noteId }).from(entrySources).where(eq(entrySources.entryId, entryId))))))
    .orderBy(asc(notes.id))
    .for("update");

const isOn = ({ sources }: EntryDTO, { id }: Pick<NoteRow, "id">) => sources.notes.some((note) => note.id === id);

/**
 * The note that an entry goes with. That is the one behind it, or the one it
 * came of, when you changed it since. Both are known by the entry's id, also
 * when that was deleted. Or it is the one note it is made of so far, as long as
 * nothing else came of that.
 */
async function lockNote(tx: DbOrTx, ownerId: string, entryId: string): Promise<NoteRow | undefined> {
  const wrote = sql`(${notes.clientId} = ${entryId} and ${isBehind(notes.given)})`;
  const changed = sql`(${notes.given} is not null and ${notes.given} ->> 'entry' = ${entryId})`;
  const cameOf = sql`(${notes.id} in (select s.note_id from entry_sources as s where s.entry_id = ${entryId})
    and (select count(*) from entry_sources as s where s.entry_id = ${entryId}) = 1
    and not exists (select 1 from entry_sources as s where s.note_id = ${notes.id} and s.entry_id <> ${entryId}))`;
  const [note] = await tx
    .select()
    .from(notes)
    .where(and(eq(notes.ownerId, ownerId), or(wrote, changed, cameOf)))
    .orderBy(sql`case when ${wrote} then 0 when ${changed} then 1 else 2 end`)
    .limit(1)
    .for("update");
  return note;
}

/** The note is only there for an entry that you wrote, or wrote more in. */
const isWritten = ({ given }: NoteRow) => given !== null && given.entry === undefined;

/** Whether this note is the one to keep what an entry says: it does already, or the entry is made of it and nothing else, and nothing else of the note. */
async function isMadeOf(tx: DbOrTx, { id, status, sources: { notes: its, media } }: EntryDTO, note: NoteRow): Promise<boolean> {
  if (status !== "confirmed" || media.length > 0 || !its.some((one) => one.id === note.id)) return false;
  if (isKeeperOf(note, id)) return true;
  if (its.length > 1) return false;
  const [other] = await tx.select({ id: entrySources.id }).from(entrySources).where(and(eq(entrySources.noteId, note.id), ne(entrySources.entryId, id))).limit(1);
  return !other;
}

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

/** Whom the assistant has only guessed on the entry of a note, as long as you were asked about them and said nothing. */
async function guessedOn(tx: DbOrTx, noteId: string): Promise<string[]> {
  const open = await tx.select({ about: asked.about }).from(asked).where(and(eq(asked.noteId, noteId), eq(asked.state, "open"), sql`${asked.about} ? 'guess'`));
  return open.flatMap(({ about }) => about.guess ?? []);
}

/** What `givenIn` goes by besides the entry. */
interface Giving {
  title: string | null;
  first: string;
  changes: Changes;
  /** What the note that keeps it said of it before. */
  was: GivenByHand | null;
  /** Whom the assistant has only guessed on it. */
  guessed: readonly string[];
  /** The note that keeps it, once there is one. */
  noteId?: string;
}

/** What is on an entry once you saved it. All of that is yours from then on, also what the assistant had added to it before. Only a guess stays one until you say something about it. */
async function givenIn(tx: DbOrTx, ownerId: string, entry: EntryDTO, { title, first, was, changes, guessed, noteId }: Giving): Promise<GivenByHand> {
  const picked = (was?.picked ?? false) || changes.picked;
  const others = entry.sources.notes.flatMap(({ id }) => (id === noteId ? [] : [id]));
  // What a tag says of somebody guessed is as open as who that is.
  const open = entry.tagValues.filter(({ tag, thing }) => thing && guessed.includes(thing.id) && !has(changes.detailed, tag)).map(({ tag }) => tag);
  const values = entry.tagValues.filter(({ tag }) => !has(open, tag));
  const names = [...changes.detailed, ...values.map(({ tag }) => tag)].map((tag) => tag.toLowerCase());
  const detailed = names.length === 0 ? [] : await tx.select({ id: tags.id }).from(tags).where(and(eq(tags.ownerId, ownerId), sql`lower(${tags.name}) = any(${sql.param(names)}::text[])`));
  return {
    title,
    body: entry.body,
    // What came out of photos or the calendar is worked out anew each time those are looked at.
    links: entry.links.filter(({ detail, thing }) => !detail.from && !guessed.includes(thing.id)).map(({ role, detail, thing }) => ({ role, thingId: thing.id, detail })),
    values: values.map(({ detailId, thing, words: said, set }) => ({ detailId, thingId: thing?.id ?? null, words: said, set })),
    detailed: [...new Set([...(was?.detailed ?? []), ...detailed.map(({ id }) => id)])],
    photos: picked ? entry.sources.photos : [],
    events: picked ? entry.sources.events : [],
    picked,
    off: [...new Map([...(was?.off ?? []), ...changes.off].map((one) => [one.id, one])).values()].filter(({ id }) => !entry.links.some(({ thing }) => thing.id === id)),
    first,
    ...(was?.entry ? { entry: entry.id } : {}),
    ...(isWholeDate(entry.date) ? {} : { date: entry.date }),
    ...(was?.seen === undefined ? {} : { seen: was.seen }),
    ...(others.length === 0 ? {} : { of: others }),
  };
}

type AskedRow = typeof asked.$inferSelect;

/** What was asked about an entry because of its notes so far. */
interface ItsQuestions {
  /** They are about this one alone. */
  its: AskedRow[];
  /** About a name that another entry of the same note has as well, which is `other`. */
  shared: { question: AskedRow; other: string }[];
  /** Whether it is one with another. It stays the one it is now. */
  needless: string[];
}

async function questionsAbout(tx: DbOrTx, entryId: string, its: readonly NoteRow[]): Promise<ItsQuestions> {
  const found: ItsQuestions = { its: [], shared: [], needless: [] };
  if (its.length === 0) return found;
  const noteIds = its.map(({ id }) => id);
  // What a note put on a list or on somebody's page stays with it.
  const questions = await tx.select().from(asked).where(and(inArray(asked.noteId, noteIds), notInArray(asked.kind, ["list", "birthday"]))).orderBy(asc(asked.position), asc(asked.id));
  const all = await tx
    .select({ noteId: entrySources.noteId, id: entries.id, title: entries.title, body: entries.body, has: sql<string[]>`array(select l.thing_id::text from entry_links as l where l.entry_id = ${entries.id})` })
    .from(entrySources)
    .innerJoin(entries, eq(entries.id, entrySources.entryId))
    .where(inArray(entrySources.noteId, noteIds));
  for (const question of questions) {
    const { guess, link, same } = question.about;
    if (question.kind === "same") {
      if (question.state === "open" && (question.entryId === entryId || same?.entryId === entryId)) found.needless.push(question.id);
      continue;
    }
    const isAbout = (one: (typeof all)[number]) => {
      if (question.state === "open" && guess) return one.has.includes(guess);
      if (question.answer === LEFT_OUT && link) return isNamedIn([one.title, one.body].join("\n"), link.name);
      return one.id === question.entryId;
    };
    const those = all.filter((one) => one.noteId === question.noteId && isAbout(one)).map(({ id }) => id);
    const other = those.find((id) => id !== entryId);
    if (!those.includes(entryId)) continue;
    if (other) found.shared.push({ question, other });
    else found.its.push(question);
  }
  return found;
}

/** Those are asked about the note that keeps the entry from now on, or because of both. */
async function takeQuestions(tx: DbOrTx, entryId: string, noteId: string, { its, shared, needless }: ItsQuestions): Promise<void> {
  if (needless.length > 0) await tx.delete(asked).where(inArray(asked.id, needless));
  // What was answered then is no answer of today.
  const asOld = { updatedAt: sql`${asked.updatedAt}` };
  if (its.length > 0) await tx.update(asked).set({ noteId, entryId, ...asOld }).where(inArray(asked.id, its.map(({ id }) => id)));
  for (const { question: { id, ...question }, other } of shared) {
    await tx.insert(asked).values({ ...question, noteId, entryId });
    if (question.entryId === entryId) await tx.update(asked).set({ entryId: other, ...asOld }).where(eq(asked.id, id));
  }
}

const theEarliest = (its: readonly NoteRow[]): NoteRow | undefined => its.toSorted((one, other) => one.capturedAt.getTime() - other.capturedAt.getTime() || (one.id < other.id ? -1 : 1))[0];

/** What is known about an entry that gets a note behind it. */
interface Behind {
  first: string;
  /** Without one that the assistant made. */
  title?: string | null;
  changes?: Changes;
  /** The notes it came of. */
  its?: readonly NoteRow[];
  /** What it said before. Then only what is new in its words counts. */
  seen?: string | undefined;
  at?: Date;
  timezone?: string | undefined;
}

/** Puts a note behind an entry that none keeps yet, with its words, to be read. */
async function putBehind(tx: DbOrTx, ownerId: string, entry: EntryDTO, { first, title = entry.title, changes = NOTHING, its = [], seen, at = new Date(), timezone }: Behind): Promise<void> {
  // It stands where it did in its day.
  const from = theEarliest(its);
  const [last] = from || timezone ? [] : await tx.select({ timezone: notes.timezone }).from(notes).where(eq(notes.ownerId, ownerId)).orderBy(desc(notes.capturedAt)).limit(1);
  const zone = from?.timezone ?? timezone ?? last?.timezone ?? "UTC";
  const capturedAt = from?.capturedAt ?? at;
  // On one that came of notes, photos and plans are the assistant's, unless you did something about them.
  const picked = changes.picked || (its.length === 0 && (entry.sources.photos.length > 0 || entry.sources.events.length > 0));
  const questions = await questionsAbout(tx, entry.id, its);
  const guessed = [...questions.its, ...questions.shared.map(({ question }) => question)].flatMap(({ state, about }) => (state === "open" ? (about.guess ?? []) : []));
  const given = await givenIn(tx, ownerId, entry, { title, first, was: null, changes: { ...changes, picked }, guessed });
  const fields = {
    capturedAt,
    timezone: zone,
    // Without a whole date it is about no day (`given.date`), and this is only when you wrote it.
    day: isWholeDate(entry.date) ? entry.date : localDay(capturedAt, zone),
    text: asWords(given),
    status: "used" as const,
    // You wrote it as one entry, so it stays one.
    alone: true,
    tagsOn: entry.tags,
    tagsOff: offOf([...its.flatMap(({ tagsOff }) => tagsOff), ...changes.tagsOff], entry.tags),
    given: seen === undefined ? given : { ...given, seen },
    ...UNREAD,
  };
  const [note] = await tx
    .insert(notes)
    .values({ ownerId, clientId: entry.id, ...fields })
    // One is left from before the entry was deleted.
    .onConflictDoUpdate({ target: [notes.ownerId, notes.clientId], set: fields, setWhere: isBehind(notes.given) })
    .returning({ id: notes.id });
  if (!note) return;
  await tx.insert(entrySources).values({ entryId: entry.id, noteId: note.id });
  await handOver(tx, ownerId, entry.id, note.id);
  await takeQuestions(tx, entry.id, note.id, questions);
  await dropFromAnswers(tx, note.id, changes.off);
}

/** Tags that you took off, each once, but for those that are on it again. */
const offOf = (off: readonly string[], on: readonly string[]) => [...new Map(off.map((tag) => [norm(tag), tag])).values()].filter((tag) => !has(on, tag));

/** Whether some words say anything that the ones before did not. */
export function saysMore(now: string, before: string | null): boolean {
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

/** How an entry was saved, as far as its note has to know. */
interface Saved {
  changes: Changes;
  /** Its title, unless the assistant made that. */
  title: string | null;
  first: string;
  /** What it said when it was read. Nothing, when it never was. */
  seen: string | undefined;
  isRead: boolean;
  /** It was deleted, so it is read whatever it says. */
  isBack?: boolean;
}

/** The note of an entry keeps what you made of that. With words that say something new the entry is read again, and until then it waits for that. */
async function keepGiven(tx: DbOrTx, ownerId: string, note: NoteRow, entry: EntryDTO, { changes, title, first, seen, isRead, isBack = false }: Saved): Promise<void> {
  const { seen: _, ...given } = await givenIn(tx, ownerId, entry, { title, first, was: note.given, changes, guessed: await guessedOn(tx, note.id), noteId: note.id });
  const text = asWords(given);
  await dropFromAnswers(tx, note.id, changes.off);
  const isWaiting = note.readState === "waiting";
  const isAgain = isRead && canBeRead({ title, body: entry.body }) && (isBack || (note.readState !== "off" && (isWaiting || saysMore(text, seen ?? null))));
  await tx
    .update(notes)
    .set({
      // One that is only there for its entry has the words of that. Any other says what it always did.
      ...(isWritten(note) ? { text: text || null } : {}),
      ...(isWholeDate(entry.date) ? { day: entry.date } : {}),
      tagsOn: entry.tags,
      tagsOff: offOf([...note.tagsOff, ...changes.tagsOff], entry.tags),
      given: { ...given, ...(isWritten(note) ? {} : { entry: entry.id }), ...(seen === undefined ? {} : { seen }) },
      ...(isAgain ? UNREAD : isWaiting ? { readState: "done" } : {}),
    })
    .where(eq(notes.id, note.id));
  if (isAgain) await handOver(tx, ownerId, entry.id, note.id);
  // Nothing says any more that it is there.
  await dropUnused(tx, ownerId, changes.off.map(({ id }) => id));
}

/** The words of several notes, one after the other. */
async function wordsOfAll(tx: DbOrTx, its: readonly NoteRow[], wordsOf: (tx: DbOrTx, note: NoteRow) => Promise<string>): Promise<string[]> {
  const all: string[] = [];
  for (const note of its) all.push(await wordsOf(tx, note));
  return all;
}

/** What had been read of an entry before it was saved this time, if anything. What other notes say that became part of it with this save is nothing new either, unless nobody has read them yet. */
async function seenIn(tx: DbOrTx, before: string | undefined, since: readonly NoteRow[]): Promise<string | undefined> {
  const others = await wordsOfAll(tx, since.filter(({ readVersion, readState }) => readVersion > 0 || readState === "off"), wordsOfNote);
  return before === undefined && others.length === 0 ? undefined : [before, ...others].filter(Boolean).join("\n\n");
}

/** Whether a note is about old photos. Then those are on its entry because you wrote about them. */
const isAboutPhotos = async (tx: DbOrTx, noteId: string) => (await tx.select({ id: photoGroups.id }).from(photoGroups).where(eq(photoGroups.noteId, noteId)).limit(1)).length > 0;

/** You wanted just your words of all of them. That holds for what you add as well. */
const isLeftAlone = (its: readonly NoteRow[]) => its.length > 0 && its.every(({ readState }) => readState === "off");

/**
 * Has an entry read that no note keeps yet: a new one, one that had no words so
 * far, or one with something new in its words that came in from elsewhere, of
 * several notes, or of one together with others. `its` are the notes it had or
 * has now.
 */
async function haveRead(tx: DbOrTx, ownerId: string, saved: { entry: EntryDTO; created: boolean }, { before, its, ...saving }: Omit<Behind, "seen" | "at"> & { before: EntryDTO | undefined; its: readonly NoteRow[] }): Promise<{ entry: EntryDTO; created: boolean }> {
  const { entry, created } = saved;
  const { title = entry.title } = saving;
  const now = its.filter((note) => isOn(entry, note));
  const had = now.filter((note) => before && isOn(before, note));
  if (entry.status !== "confirmed" || entry.sources.media.length > 0 || !canBeRead({ title, body: entry.body }) || isLeftAlone(had)) return saved;
  const [row] = await tx.select({ cameIn: cameIn(entries.source) }).from(entries).where(eq(entries.id, entry.id));
  // What it said when it came in, or when its notes were read, is nothing new, and you may have taken something off since.
  const wasRead = before && (row?.cameIn || had.some(({ readVersion }) => readVersion > 0));
  const seen = await seenIn(tx, wasRead ? asWords(before) : undefined, now.filter((note) => !had.includes(note)));
  if (seen !== undefined && !saysMore(asWords({ title, body: entry.body }), seen)) return saved;
  await putBehind(tx, ownerId, entry, { ...saving, its: now, seen });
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
    // The notes first, like everything else that changes their entries.
    const its = await lockNotes(tx, ownerId, entryId, input.noteIds);
    const note = await lockNote(tx, ownerId, entryId);
    const before = await lockEntry(tx, ownerId, entryId);
    const stamp = stampOf(input);
    const asItIs = async (saved: { entry: EntryDTO; created: boolean }) => ({ entry: (await lockEntry(tx, ownerId, entryId)) ?? saved.entry, created: saved.created });

    if (!before) {
      const { opened: _, ...yours } = input;
      // What is behind it is put there anew.
      const saved = await saveEntry(tx, ownerId, entryId, { ...yours, noteIds: note && isWritten(note) ? yours.noteIds.filter((id) => id !== note.id) : yours.noteIds });
      if (!note?.given?.entry || !(await isMadeOf(tx, saved.entry, note))) return isRead ? haveRead(tx, ownerId, saved, { before, its, first: stamp, timezone: yours.timezone }) : saved;
      const { title, sources } = saved.entry;
      const changes = { ...NOTHING, picked: sources.photos.length > 0 || sources.events.length > 0 };
      await keepGiven(tx, ownerId, note, saved.entry, { changes, title, first: stamp, seen: note.given.seen, isRead, isBack: true });
      return asItIs(saved);
    }

    if (!input.opened && note?.given?.first === stamp) return { entry: before, created: false };
    const opened = input.opened ?? asOpened(before);
    const save = onTopOf(asOpened(before), input);
    const changes = changesSince(before, opened, input);
    const [row] = await tx.select({ isYours: sql<boolean>`${entries.clioAt} is null` }).from(entries).where(eq(entries.id, entryId));
    const own = (await wordsOfAll(tx, note ? [note] : its.filter((one) => isOn(before, one)), ownWordsOf)).join("\n\n");
    // A title that the assistant made is none of your words, as long as you leave it as it is and there are others.
    const isAsItWas = (input.title?.trim() || null) === (opened.title?.trim() || null);
    const wasYours = note?.given ? note.given.title !== null : row?.isYours === true || own.includes(before.title ?? "");
    const titleOf = ({ title, body }: EntryDTO) => (isAsItWas && !wasYours && body !== null ? null : title);
    if (!note || (!isWritten(note) && !save.noteIds.includes(note.id))) {
      // Taken out of it, a note is an entry by itself again, in its own words.
      if (note?.given) await tx.update(notes).set({ given: null }).where(eq(notes.id, note.id));
      const saved = await saveEntry(tx, ownerId, entryId, save);
      await forgetWhere(tx, ownerId, before, saved.entry);
      if (!isRead) return saved;
      return haveRead(tx, ownerId, saved, { before, its, first: stamp, timezone: input.timezone, ...(note ? {} : { changes, title: titleOf(saved.entry) }) });
    }
    // The words behind an entry are no note that could be taken out of it.
    const saved = await saveEntry(tx, ownerId, entryId, { ...save, noteIds: [...new Set([...save.noteIds, note.id])] });
    const { entry } = saved;
    await forgetWhere(tx, ownerId, before, entry);
    if (!(isRead || note.given)) return saved;
    // Another note became part of it with this save, so none of them keeps it alone.
    if (!(await isMadeOf(tx, entry, note))) return isRead && !note.given ? haveRead(tx, ownerId, saved, { before, its, first: stamp, timezone: input.timezone, changes, title: titleOf(entry) }) : saved;
    const since = its.filter((one) => one.id !== note.id && isOn(entry, one) && !note.given?.of?.includes(one.id));
    await keepGiven(tx, ownerId, note, entry, {
      changes: { ...changes, picked: changes.picked || (await isAboutPhotos(tx, note.id)) },
      title: titleOf(entry),
      first: input.opened ? (note.given?.first ?? "") : stamp,
      // A title that was there is nothing new, whoever made it.
      seen: await seenIn(tx, note.given?.seen ?? (note.readVersion > 0 ? asWords({ title: before.title, body: own || null }) : undefined), since),
      isRead,
    });
    return asItIs(saved);
  });

/** "That's right", said of an entry that you wrote or changed by hand: what was added to it is as good as put there by you. */
export async function keepAdded(tx: DbOrTx, ownerId: string, entryId: string): Promise<void> {
  await lockNotes(tx, ownerId, entryId);
  const note = await lockNote(tx, ownerId, entryId);
  const entry = note?.given && (await lockEntry(tx, ownerId, entryId));
  if (!entry || !note.given || !(await isMadeOf(tx, entry, note))) return;
  const given = await givenIn(tx, ownerId, entry, { title: note.given.title, first: note.given.first, was: note.given, changes: NOTHING, guessed: await guessedOn(tx, note.id), noteId: note.id });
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
        sql`coalesce(${entries.title}, ${entries.body}) is not null and not exists (select 1 from entry_sources as s where s.entry_id = ${entries.id})`,
      ),
    )
    .orderBy(asc(entries.createdAt), asc(entries.id));
  let count = 0;
  for (const { id, ownerId, createdAt } of rows) {
    await db.transaction(async (tx) => {
      const entry = await lockEntry(tx, ownerId, id);
      if (!entry || !canBeRead(entry)) return;
      await putBehind(tx, ownerId, entry, { first: "", at: createdAt });
      count += 1;
    });
  }
  return count;
}

/** The same for entries that came of notes, where you wrote more in one before that was read. Says how many. */
export async function readAdded(db: Db): Promise<number> {
  const rows = await db
    .select({ id: entries.id, ownerId: entries.ownerId })
    .from(entries)
    .where(
      and(
        isNull(entries.clioAt),
        eq(entries.status, "confirmed"),
        sql`exists (select 1 from entry_sources as s join notes as n on n.id = s.note_id where s.entry_id = ${entries.id} and n.given is null and n.read_state = 'done' and n.read_version > 0)`,
      ),
    )
    .orderBy(asc(entries.createdAt), asc(entries.id));
  let count = 0;
  for (const { id, ownerId } of rows) {
    await db.transaction(async (tx) => {
      const its = await lockNotes(tx, ownerId, id);
      const note = await lockNote(tx, ownerId, id);
      const entry = await lockEntry(tx, ownerId, id);
      if (!entry || note?.given || !canBeRead(entry) || entry.sources.media.length > 0) return;
      const seen = asWords({ title: entry.title, body: (await wordsOfAll(tx, its, ownWordsOf)).join("\n\n") || null });
      if (!saysMore(asWords(entry), seen)) return;
      if (note) {
        if (note.readVersion === 0) return;
        await keepGiven(tx, ownerId, note, entry, { changes: { ...NOTHING, picked: await isAboutPhotos(tx, note.id) }, title: entry.title, first: "", seen, isRead: true });
      } else await putBehind(tx, ownerId, entry, { first: "", its, seen });
      count += 1;
    });
  }
  return count;
}
