import { addDays, type AnswerDTO, daysBetween, formatEntryDate } from "@forget-me-not/schema";
import { and, eq, inArray, type SQL, sql } from "drizzle-orm";
import { isWithin } from "./answerLists.ts";
import { askedBeside, asksOnlyOfDays, asksWhen, byDate, closest, type EntryTold, isOfItsDay, quoteOf, saidOfDays, saysWanted, type Telling, wasThatDay, whichTell } from "./assist/askedWords.ts";
import { words } from "./assist/match.ts";
import { askingWhile, type Assistant, AssistantProblem, NoLongerThere, whyNot } from "./assist/provider.ts";
import { A_WEEK, type Asked } from "./assist/question.ts";
import { type Ahead, speakOf, type SpeaksOf, WRITTEN_BEFORE } from "./assist/stillAhead.ts";
import type { Db } from "./db/client.ts";
import { entries, entryLinks } from "./db/schema.ts";
import { toldIn } from "./older.ts";
import { entriesById, isOneOf } from "./queries.ts";
import { entriesSaying, lookFor } from "./search.ts";

/**
 * Answers a question from the words of entries, where nothing else in the log
 * has the answer: what the glaze cost, why the ferry was late. The few entries
 * that have the most in common with the question go to a model, which says which
 * of them answer it and in which of their own words (`assist/askedWords.ts`). It
 * writes nothing itself, so here, too, an answer is always something the log says.
 * For what is still ahead, the entries that speak of those days come first
 * (`assist/stillAhead.ts`), whenever they were written. Where nothing else is
 * asked ("What are we doing on Friday?"), their sentences are the answer.
 */

/** Entries that speak of the days that a question is about. */
async function whichSpeak(db: Db, ownerId: string, ahead: Ahead, today: string): Promise<SpeaksOf[]> {
  const until = ahead.to !== null && ahead.to < today ? ahead.to : today;
  const rows = await db
    .select({ id: entries.id, date: sql<string>`${entries.day}`, title: entries.title, body: entries.body })
    .from(entries)
    .where(and(eq(entries.ownerId, ownerId), eq(entries.status, "confirmed"), eq(entries.datePrecision, "day"), sql`${entries.day} between ${addDays(ahead.from, -WRITTEN_BEFORE)} and ${until}`));
  return speakOf(rows.map(({ body, ...one }) => ({ ...one, text: body })), ahead);
}

/** Somebody or somewhere has to do with a word when it is in one of so many of their entries. */
const ONE_IN = 3;
/** Those of `some` entries that have on them who or what `others` are about: "The next one is on January 16" says nothing of a haircut, but the barber is on it. */
async function aboutTheSame(db: Db, some: readonly string[], others: readonly string[]): Promise<Set<string>> {
  if (some.length === 0 || others.length === 0) return new Set();
  const onThem = db.select({ id: entryLinks.thingId }).from(entryLinks).where(isOneOf(entryLinks.entryId, some));
  const those = db
    .select({ id: entryLinks.thingId })
    .from(entryLinks)
    .where(inArray(entryLinks.thingId, onThem))
    .groupBy(entryLinks.thingId)
    .having(sql`count(distinct ${entryLinks.entryId}) <= ${ONE_IN} * count(distinct ${entryLinks.entryId}) filter (where ${isOneOf(entryLinks.entryId, others)})`);
  const rows = await db.selectDistinct({ id: entryLinks.entryId }).from(entryLinks).where(and(isOneOf(entryLinks.entryId, some), inArray(entryLinks.thingId, those)));
  return new Set(rows.map(({ id }) => id));
}

interface ToRead {
  told: EntryTold[];
  /** They are of the days that the question names. */
  ofThoseDays: boolean;
  /** Which entries have a word of it, and which speak of the days still ahead that it is about. */
  saying: ReadonlySet<string>;
  speaking: ReadonlyMap<string, SpeaksOf>;
}

/** The entries to read for a question. With `onlySpeaking`, none that do not speak of the days ahead. */
async function toRead(db: Db, ownerId: string, question: string, { from, to, holiday, want, ahead }: Asked, today: string, onlySpeaking: boolean): Promise<ToRead> {
  const mine = and(eq(entries.ownerId, ownerId), eq(entries.status, "confirmed"));
  const dates = new Map<string, string>();
  const find = async (where: SQL | undefined) => {
    const rows = await db.select({ id: entries.id, day: entries.day, precision: entries.datePrecision }).from(entries).where(and(mine, where));
    for (const { id, day, precision } of rows) dates.set(id, formatEntryDate(day, precision));
    return new Set(rows.map(({ id }) => id));
  };
  const speak = ahead ? await whichSpeak(db, ownerId, ahead, today) : [];
  const speaking = new Map(speak.map((one) => [one.id, one]));
  // What was on that holiday in other years says nothing of the next one.
  const looks = onlySpeaking ? [] : askedBeside(question, ahead).flatMap((word) => lookFor(word, { typing: false, days: ahead === null }) ?? []);
  const [[all], ...having] = await Promise.all([
    db.select({ entries: sql<number>`count(*)::int` }).from(entries).where(mine),
    ...looks.map((look) => find(entriesSaying(db, ownerId, [look]))),
    // "When is Priya coming?" names no days, and then speaking of some is not enough to have it read.
    speak.length > 0 && (ahead?.to !== null || ahead.areGoals || looks.length === 0) ? find(isOneOf(entries.id, speak.map(({ id }) => id))) : new Set(speak.map(({ id }) => id)),
    // Of just those days counts twice: "in 2027" for next year, and "on January 5" only once.
    new Set(speak.flatMap(({ id, isJustThose }) => (isJustThose ? [id] : []))),
  ]);
  const saying = new Set(having.slice(0, looks.length).flatMap((ids) => [...ids]));
  if (ahead?.to === null && !ahead.areGoals) {
    const alike = await aboutTheSame(db, [...speaking.keys()], [...saying]);
    if (alike.size > 0) having.push(await find(isOneOf(entries.id, [...alike])));
  }
  // Of a few days all there is can be read, whether or not it says one of the words. A holiday is one of those already.
  const dated = holiday === null && (from !== null || to !== null);
  const anyway = !onlySpeaking && dated && from !== null && to !== null && daysBetween(from, to) < A_WEEK;
  if (anyway) await find(sql`${entries.day} between ${from} and ${to}`);

  const found = [...dates].map(([id, date]) => ({ id, date }));
  const then = dated ? found.filter(({ id, date }) => isWithin(date, from, to) || speaking.has(id)) : [];
  const ofThoseDays = then.length > 0;
  const those = closest(ofThoseDays ? then : found, having, all?.entries ?? 0, { earliest: want === "first", anyway: anyway && ofThoseDays });
  const texts = await toldIn(db, ownerId, those.map(({ id }) => id));
  const told = those.flatMap(({ id, date }) => {
    const text = texts.get(id)?.text;
    return text ? [{ id, date, text, speaksOf: speaking.get(id) }] : [];
  });
  return { told, ofThoseDays, saying, speaking };
}

/** Whether entries still say what they did. */
const sayTheSame = (db: Db, ownerId: string, told: readonly EntryTold[]) => async (): Promise<boolean> => {
  const now = await toldIn(db, ownerId, told.map(({ id }) => id));
  return told.every(({ id, text }) => now.get(id)?.text === text);
};

/** Nothing that was found tells of it, so it says neither when nor how often it was, and names nobody. What says itself that it is not quite what was asked stays. */
function withoutClaims({ fromTag, ...usual }: AnswerDTO): AnswerDTO {
  const { inShort, asked } = usual;
  if (fromTag && (fromTag.unsaid.length > 0 || (fromTag.after === "what" && !saysWanted(fromTag)))) return { ...usual, fromTag };
  if (inShort.type === "nothing" || asked.names.some(({ things }) => things.length === 0)) return usual;
  return { ...usual, inShort: { type: "found" }, asked: { ...asked, want: "list", show: "entries" }, things: [], thingTotal: 0, said: [] };
}

/** So many of what is still ahead are shown. */
const MOST_AHEAD = 20;
/** The days still ahead that a question names, for the app to say what was looked for. "What's coming up?" names none. */
const daysOf = ({ from, to }: Ahead) => (to === null ? { from: null, to } : { from, to });

const NOTHING_ELSE = { want: "list", show: "entries", did: "anything", names: [], workMedium: null, reaction: null, progress: null, best: false } satisfies Partial<AnswerDTO["asked"]>;
const LATEST = /\b(?:last|latest|most recent(?:ly)?|newest)\b/i;

/**
 * `usual` is what was found without this, and stays the answer when no model can
 * be asked. `linked` says which of some entries have everyone and everything on
 * them that the question names, seen, eaten or watched the way it asks.
 */
export async function answerFromWords(
  db: Db,
  assistant: Assistant,
  ownerId: string,
  question: string,
  { reading, usual, today, linked }: { reading: Asked; usual: AnswerDTO; today: string; linked: (ids: readonly string[]) => Promise<ReadonlySet<string>> },
): Promise<AnswerDTO> {
  const { ahead } = reading;
  const asks = askedBeside(question, ahead);
  const allOf = async (ids: readonly string[]) => {
    const those = await entriesById(db, ownerId, ids);
    return ids.flatMap((id) => those.find((one) => one.id === id) ?? []);
  };
  if (ahead && usual.asked.names.length === 0 && asksOnlyOfDays(question, ahead)) {
    const those = saidOfDays(await whichSpeak(db, ownerId, ahead, today)).slice(0, MOST_AHEAD);
    // Nobody spoke of today or of this week before, and there may be something of these days all the same.
    if (those.length === 0 && reading.from !== null) return usual;
    const its = await allOf(those.map(({ id }) => id));
    const said = its.flatMap(({ id, date }) => those.flatMap((one) => (one.id === id ? [{ entryId: id, words: one.words, date }] : [])));
    return { inShort: { type: its.length > 0 ? "found" : "nothing" }, asked: { ...NOTHING_ELSE, ...daysOf(ahead), words: asks }, entries: its, total: its.length, things: [], thingTotal: 0, ...(its.length > 0 ? { said } : {}) };
  }

  // A list has an answer already, so there only what speaks of those very days can be a better one.
  const { told, ofThoseDays, saying, speaking } = await toRead(db, ownerId, question, reading, today, usual.fromLists !== undefined);
  const names = usual.asked.names.filter(({ things }) => things.length > 0);
  const named = names.flatMap(({ name }) => words(name));
  const looked = {
    ...NOTHING_ELSE,
    ...(ahead ? daysOf(ahead) : ofThoseDays ? { from: reading.from, to: reading.to } : { from: null, to: null }),
    names,
    words: asks.filter((word) => !named.includes(word)),
  };
  /** Of what is still ahead, whatever else was found says nothing: it is of days that are over. The entries that were read may, for you to judge. */
  const withoutAnswer = async (wasRead: boolean): Promise<AnswerDTO> => {
    if (usual.fromLists || (ahead && usual.asked.names.length > names.length)) return usual;
    if (!ahead) return wasRead ? withoutClaims(usual) : usual;
    // "What do I want next year?" asks for nothing else, so what speaks of that year is all there is to it.
    const isMore = asks.length + names.length > 0;
    const its = await allOf(told.flatMap(({ id }) => (!isMore || saying.has(id) ? [id] : [])));
    return { inShort: { type: its.length > 0 ? "found" : "nothing" }, asked: looked, entries: its, total: its.length, things: [], thingTotal: 0, ...(wasRead && isMore && its.length > 0 ? { said: [] } : {}) };
  };

  let tells: Telling[];
  try {
    tells = await whichTell(askingWhile(assistant, sayTheSame(db, ownerId, told)), question, told, ahead && { today, ahead });
  } catch (error) {
    if (!(error instanceof AssistantProblem || error instanceof NoLongerThere)) throw error;
    if (error instanceof AssistantProblem) console.error(`assistant: the entries for a question could not be read: ${whyNot(error)}`);
    return withoutAnswer(false);
  }
  if (tells.length === 0) return withoutAnswer(true);

  const isOn = await linked(tells.map(({ id }) => id));
  const found = tells.flatMap((one) => {
    const its = told.find(({ id }) => id === one.id);
    if (!its) return [];
    const mayBeDay = isOn.has(its.id) && isOfItsDay(one, its, question);
    return [{ entryId: its.id, words: quoteOf(its.text, one.words, question), date: its.date, mayBeDay, isDay: mayBeDay && wasThatDay(one, its, question, reading) }];
  });
  const first = reading.want === "first";
  // Whatever is not asked by its day stays as close to the question as it was found. "Squid at Renske's" may have been a
  // meal, and as long as that is so the one before it is not the last for sure.
  const inOrder = [...speaking.keys(), ...told.map(({ id }) => id)];
  if (ahead?.to === null) found.sort((a, b) => inOrder.indexOf(a.entryId) - inOrder.indexOf(b.entryId));
  else if (asksWhen(question) || LATEST.test(question)) found.sort((a, b) => Number(b.mayBeDay) - Number(a.mayBeDay) || byDate(first)(a.date, b.date));
  const [top] = found;
  const its = await allOf(found.map(({ entryId }) => entryId));
  return {
    inShort: top?.isDay ? { type: "when", date: top.date } : { type: "found" },
    asked: { ...looked, want: !top?.isDay ? "list" : first ? "first" : "last" },
    entries: its,
    total: its.length,
    things: [],
    thingTotal: 0,
    said: found.map(({ entryId, words: said, date }) => ({ entryId, words: said, date })),
  };
}
