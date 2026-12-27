import { type AnswerDTO, daysBetween, formatEntryDate } from "@forget-me-not/schema";
import { and, eq, type SQL, sql } from "drizzle-orm";
import { isWithin } from "./answerLists.ts";
import { askedFor, asksWhen, byDate, closest, type EntryTold, isOfItsDay, quoteOf, saysWanted, type Telling, wasThatDay, whichTell } from "./assist/askedWords.ts";
import { words } from "./assist/match.ts";
import { askingWhile, type Assistant, AssistantProblem, NoLongerThere, whyNot } from "./assist/provider.ts";
import { A_WEEK, type Asked } from "./assist/question.ts";
import type { Db } from "./db/client.ts";
import { entries } from "./db/schema.ts";
import { toldIn } from "./older.ts";
import { entriesById } from "./queries.ts";
import { entriesSaying, lookFor } from "./search.ts";

/**
 * Answers a question from the words of entries, where nothing else in the log
 * has the answer: what the glaze cost, why the ferry was late. The few entries
 * that have the most in common with the question go to a model, which says which
 * of them answer it and in which of their own words (`assist/askedWords.ts`). It
 * writes nothing itself, so here, too, an answer is always something the log says.
 */

/** The entries to read for a question, and whether they are of the days it names. */
async function toRead(db: Db, ownerId: string, question: string, { from, to, holiday, want }: Asked): Promise<{ told: EntryTold[]; ofThoseDays: boolean }> {
  const mine = and(eq(entries.ownerId, ownerId), eq(entries.status, "confirmed"));
  const dates = new Map<string, string>();
  const find = async (where: SQL | undefined) => {
    const rows = await db.select({ id: entries.id, day: entries.day, precision: entries.datePrecision }).from(entries).where(and(mine, where));
    for (const { id, day, precision } of rows) dates.set(id, formatEntryDate(day, precision));
    return new Set(rows.map(({ id }) => id));
  };
  const looks = askedFor(question).flatMap((word) => lookFor(word, { typing: false, days: true }) ?? []);
  const [[all], ...having] = await Promise.all([db.select({ entries: sql<number>`count(*)::int` }).from(entries).where(mine), ...looks.map((look) => find(entriesSaying(db, ownerId, [look])))]);
  // Of a few days all there is can be read, whether or not it says one of the words. A holiday is one of those already.
  const dated = holiday === null && (from !== null || to !== null);
  const anyway = dated && from !== null && to !== null && daysBetween(from, to) < A_WEEK;
  if (anyway) await find(sql`${entries.day} between ${from} and ${to}`);

  const found = [...dates].map(([id, date]) => ({ id, date }));
  const then = dated ? found.filter(({ date }) => isWithin(date, from, to)) : [];
  const ofThoseDays = then.length > 0;
  const those = closest(ofThoseDays ? then : found, having, all?.entries ?? 0, { earliest: want === "first", anyway: anyway && ofThoseDays });
  const texts = await toldIn(db, ownerId, those.map(({ id }) => id));
  const told = those.flatMap(({ id, date }) => {
    const text = texts.get(id)?.text;
    return text ? [{ id, date, text }] : [];
  });
  return { told, ofThoseDays };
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
  { reading, usual, linked }: { reading: Asked; usual: AnswerDTO; linked: (ids: readonly string[]) => Promise<ReadonlySet<string>> },
): Promise<AnswerDTO> {
  const { told, ofThoseDays } = await toRead(db, ownerId, question, reading);
  let tells: Telling[];
  try {
    tells = await whichTell(askingWhile(assistant, sayTheSame(db, ownerId, told)), question, told);
  } catch (error) {
    if (!(error instanceof AssistantProblem || error instanceof NoLongerThere)) throw error;
    if (error instanceof AssistantProblem) console.error(`assistant: the entries for a question could not be read: ${whyNot(error)}`);
    return usual;
  }
  if (tells.length === 0) return withoutClaims(usual);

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
  if (asksWhen(question) || LATEST.test(question)) found.sort((a, b) => Number(b.mayBeDay) - Number(a.mayBeDay) || byDate(first)(a.date, b.date));
  const [top] = found;
  const those = await entriesById(db, ownerId, found.map(({ entryId }) => entryId));
  const inOrder = found.flatMap(({ entryId }) => those.find(({ id }) => id === entryId) ?? []);
  const names = usual.asked.names.filter(({ things }) => things.length > 0);
  const named = names.flatMap(({ name }) => words(name));
  return {
    inShort: top?.isDay ? { type: "when", date: top.date } : { type: "found" },
    asked: {
      want: !top?.isDay ? "list" : first ? "first" : "last",
      show: "entries",
      did: "anything",
      workMedium: null,
      reaction: null,
      progress: null,
      from: ofThoseDays ? reading.from : null,
      to: ofThoseDays ? reading.to : null,
      names,
      words: askedFor(question).filter((word) => !named.includes(word)),
      best: false,
    },
    entries: inOrder,
    total: inOrder.length,
    things: [],
    thingTotal: 0,
    said: found.map(({ entryId, words: said, date }) => ({ entryId, words: said, date })),
  };
}
