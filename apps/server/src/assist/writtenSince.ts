import { isSlip, SMALL, words } from "./match.ts";
import { sentencesOf } from "./wishes.ts";

/**
 * What you wrote in an entry since it was read the last time. Only that puts
 * anything on it, or on a list: whatever is missing of the rest, you may have
 * taken off. Rules alone, sentence by sentence.
 */

const keyOf = (sentence: string) => words(sentence).join(" ");

/** Whether a sentence is new. Without `seen`, nothing was read before, and all of them are. */
export function isNewIn(seen: string | undefined): (sentence: string) => boolean {
  const before = new Set(sentencesOf(seen ?? "").map(keyOf));
  return (sentence) => seen === undefined || !before.has(keyOf(sentence));
}

/** Only the sentences that are new. */
export const writtenSince = (text: string, seen: string | undefined): string => (seen === undefined ? text : sentencesOf(text).filter(isNewIn(seen)).join("\n"));

/** Whether only the words from before name something. What neither has, like a town that goes by another name, may be new. */
export function isOnlyBefore(text: string, seen: string | undefined): (name: string) => boolean {
  if (seen === undefined) return () => false;
  const [before, since] = [seen, writtenSince(text, seen)].map((its) => new Set(words(its)));
  return (name) => {
    const its = words(name).filter((word) => !SMALL.has(word));
    return its.some((word) => before?.has(word)) && !its.some((word) => since?.has(word));
  };
}

/**
 * Whether you put a name right: it said "Celai", and where that was it says
 * "Celia" now. Asked with all the names of whoever was there before, and with
 * one that the new words have. A name that is still in them was no slip.
 */
export function isPutRight(text: string, seen: string | undefined): (before: readonly string[], now: string) => boolean {
  if (seen === undefined) return () => false;
  const [had, has] = [new Set(words(seen)), new Set(words(text))];
  return (before, now) => {
    const theirs = before.flatMap(words);
    const gone = theirs.filter((word) => had.has(word) && !has.has(word));
    return words(now).some((word) => has.has(word) && !had.has(word) && !theirs.includes(word) && gone.some((other) => isSlip(other, word)));
  };
}
