import { desc, eq, sql } from "drizzle-orm";
import { slipsBetween } from "./assist/match.ts";
import { cut } from "./assist/otherWords.ts";
import type { Db } from "./db/client.ts";
import { entries, lists, tags, things } from "./db/schema.ts";

/**
 * "Merela", where the log has a Mirela: what may have been meant by a word that
 * nothing in it has. It takes nobody for somebody else. The app asks "Did you
 * mean Mirela?", and goes on with that only when you say so.
 */

/** A word of the log, as it is written there. */
interface Known {
  written: string;
  /** How often it is there. */
  times: number;
  /** Somebody, somewhere or something is called that, or a part of it. */
  isName: boolean;
}

/** So many are offered at most. */
const MOST = 3;
/** The newest entries, so that it never takes long: that many are from many years. */
const MOST_ENTRIES = 20_000;

const A_WORD = /[\p{L}\p{N}]+(?:['’]\p{L}+)*/gu;
const OF_SOMEBODY = /['’]s?$/iu;

/** Every word there is in the log, by its letters alone, as `cut` leaves them. Names, tags and lists count as names. */
async function wordsOfLog(db: Db, ownerId: string, inTexts: boolean): Promise<Map<string, Known>> {
  const [called, tagged, listed, said] = await Promise.all([
    db.select({ name: things.name, aliases: things.aliases, by: sql<string | null>`${things.data} ->> 'creators'` }).from(things).where(eq(things.ownerId, ownerId)),
    db.select({ name: tags.name }).from(tags).where(eq(tags.ownerId, ownerId)),
    db.select({ name: lists.name }).from(lists).where(eq(lists.ownerId, ownerId)),
    inTexts ? db.select({ title: entries.title, body: entries.body }).from(entries).where(eq(entries.ownerId, ownerId)).orderBy(desc(entries.createdAt)).limit(MOST_ENTRIES) : [],
  ]);
  const found = new Map<string, Known>();
  const add = (word: string, times: number, isName: boolean) => {
    const [plain, ...more] = cut(word);
    if (!plain || more.length > 0) return;
    const before = found.get(plain);
    if (before) before.times += times;
    else found.set(plain, { written: word.replace(OF_SOMEBODY, ""), times, isName });
  };
  for (const { name, aliases, by } of called) for (const word of [name, ...aliases, by ?? ""].join(" ").match(A_WORD) ?? []) add(word, 1, true);
  for (const { name } of [...tagged, ...listed]) for (const word of name.match(A_WORD) ?? []) add(word, 1, true);
  // The same few thousand words over and over, so each is cut only once.
  const times = new Map<string, number>();
  for (const { title, body } of said) for (const word of `${title ?? ""} ${body ?? ""}`.toLowerCase().match(A_WORD) ?? []) times.set(word, (times.get(word) ?? 0) + 1);
  for (const [word, count] of times) add(word, count, false);
  return found;
}

/** How far a word that was typed is from one in the log. Null where that is too far to have been meant. */
function slipsTo(typed: string, theirs: string, isName: boolean): number | null {
  const [short, long] = [Math.min(typed.length, theirs.length), Math.max(typed.length, theirs.length)];
  // Of short words nearly any other is a slip away: "boat" and "boot".
  if (short < (isName ? 3 : 4) || long < (isName ? 4 : 5)) return null;
  // The first letter is seldom the wrong one: "beach" is not "peach", and "Kate" is not "Nate".
  const allowed = typed[0] !== theirs[0] ? (isName && short >= 6 ? 1 : 0) : short >= (isName ? 6 : 8) ? 2 : 1;
  if (long - short > allowed) return null;
  const slips = slipsBetween(typed, theirs);
  return slips > 0 && slips <= allowed ? slips : null;
}

/** The words of the log that are as near as any to one that was typed: names first, then whatever is there most. */
function nearest(typed: string, log: ReadonlyMap<string, Known>): string[] {
  if (typed.length < 4 || !/^\p{L}+$/u.test(typed)) return [];
  const near = [...log].flatMap(([plain, known]) => {
    const slips = slipsTo(typed, plain, known.isName);
    return slips === null ? [] : [{ ...known, slips }];
  });
  const least = Math.min(...near.map(({ slips }) => slips));
  return near
    .filter(({ slips }) => slips === least)
    .sort((a, b) => Number(b.isName) - Number(a.isName) || b.times - a.times || (a.written < b.written ? -1 : 1))
    .slice(0, MOST)
    .map(({ written }) => written);
}

/** What was typed, and what was meant by it. */
export type Meant = ReadonlyMap<string, string>;

/**
 * What may have been meant by words that nothing in the log has, the likeliest
 * first. Nothing when one of them is near none. With `inTexts` they may be any
 * words of your entries, and otherwise only names.
 */
export async function meantBy(db: Db, ownerId: string, missing: readonly string[], { inTexts }: { inTexts: boolean }): Promise<Meant[]> {
  if (missing.length === 0) return [];
  const log = await wordsOfLog(db, ownerId, inTexts);
  const near = missing.map((typed) => ({ typed, its: nearest(typed, log) }));
  const [first, ...others] = near;
  if (!first || near.some(({ its }) => its.length === 0)) return [];
  // With several slips, only the likeliest counts for all but one of them.
  return first.its.map((written) => new Map([[first.typed, written], ...others.map(({ typed, its }) => [typed, its[0] ?? typed] as const)]));
}

/** The same text with that put right, "Merela's" with its ending. */
export const putRight = (text: string, meant: Meant): string =>
  text.replace(A_WORD, (word) => {
    const written = meant.get(cut(word).join(" "));
    return written === undefined ? word : `${written}${OF_SOMEBODY.exec(word)?.[0] ?? ""}`;
  });
