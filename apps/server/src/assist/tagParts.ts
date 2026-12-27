import { calledBy, type NotedTag, type ReadDetail, type ReadLink } from "@forget-me-not/schema";
import type { StoredExchange } from "../db/schema.ts";
import { readDetails, withDetails } from "./details.ts";
import { onlyGetsSomething } from "./given.ts";
import { literally, norm } from "./match.ts";
import { isCutWithin } from "./pieces.ts";
import type { Assistant } from "./provider.ts";
import { type FoundTag, hinted, type OwnTag, partOfTag, runsInto, theirOwn, whichAlso, whichFit, whichTags } from "./tagging.ts";

/**
 * Puts tags on the entries that a note comes to, and fills in what it says for
 * the details of those. Notes of today and old ones that are pasted get theirs
 * the same way.
 */

/** An entry that a note comes to, as far as its tags go. */
export interface PartToTag {
  title: string | null;
  /** Its share of the words of the note. None, when it shares a sentence with another. */
  words: string;
  links: readonly ReadLink[];
  tags: string[];
  details: ReadDetail[];
}

/** The tags somebody wrote themselves, spelled the way they spell them elsewhere. */
export const tagsIn = (words: string, known: readonly string[]) => [
  ...new Set([...words.matchAll(/(?<![\p{L}\p{N}&#/])#(\p{L}[\p{L}\p{N}_-]{0,59})/gu)].map(([, tag = ""]) => known.find((other) => norm(other) === norm(tag)) ?? tag)),
];

/** The entry that a tag is about, going by the words that say so. */
export const partFor = <T extends PartToTag>(tagged: NotedTag, parts: readonly T[]): T | undefined =>
  parts[partOfTag(tagged, parts.map(({ title, words, links }) => ({ title, words, names: links.map(({ name }) => name) })))];

export function putTag(part: PartToTag, tag: string): void {
  if (!part.tags.some((one) => norm(one) === norm(tag))) part.tags.push(tag);
}

/** Works out what the note is tagged with, and puts each tag on the entries it is about. `isOwnOnly` leaves out the usual tags. */
export async function tagParts(
  assistant: Assistant,
  text: string,
  parts: readonly PartToTag[],
  inUse: readonly OwnTag[],
  transcript: StoredExchange[] = [],
  { aboutPhotos = false, isOwnOnly = false }: { aboutPhotos?: boolean; isOwnOnly?: boolean } = {},
): Promise<void> {
  const isShared = parts.length > 1 && parts.some(({ words }) => words === "");
  const isUsual = (tag: string) => !inUse.some((one) => norm(one.name) === norm(tag) && one.about);
  const isTitled = parts.some(({ links }) => links.some(({ kind }) => kind === "work"));
  const found: FoundTag[] = isOwnOnly
    ? (await whichFit(assistant, text, theirOwn(inUse), inUse, {}, transcript)).map((tag) => ({ words: text, tag }))
    : await whichTags(assistant, text, inUse, transcript, { parts: isShared ? [] : parts.map(({ words }) => words), aboutPhotos, isTitled });
  for (const tagged of found) {
    const part = partFor(tagged, parts);
    // "Saw Megalopolis at the Music Box": the reading has it as a film, so it was no concert. "Saw the Swift concert" was one.
    const isFilm = norm(tagged.tag) === "concert" && isUsual(tagged.tag) && !/\b(?:concert|gig|recital|live|band|encore)\b/i.test(tagged.words) && part?.links.some(({ role, name }) => role === "watched" && norm(tagged.words).includes(norm(name)));
    if (part && !isFilm) putTag(part, tagged.tag);
  }
  if (isShared || parts.length < 2) return;
  // A tag is found once in a note, and may be right for more than one thing in it.
  for (const [at, part] of parts.entries()) {
    const others = found.filter(({ tag }) => !part.tags.includes(tag) && parts.some((one) => one.tags.includes(tag)));
    const signs = others.length > 0 ? hinted(part.words).map(({ tag }) => tag) : [];
    const isSaidOf = (tagged: FoundTag) => [tagged.words, ...(tagged.also ?? [])].some((words) => runsInto(words, parts, parts.findIndex((one) => one.tags.includes(tagged.tag))).includes(at));
    const maybe = [...new Set(others.filter((tagged) => signs.includes(norm(tagged.tag)) || isSaidOf(tagged)).map(({ tag }) => tag))];
    if (maybe.length > 0) for (const tag of await whichAlso(assistant, part.words, maybe, inUse, transcript)) putTag(part, tag);
  }
}

/**
 * Puts two parts together again that were cut apart in the middle of a sentence
 * when nothing tells them apart: "Sanded the shelves then put up the brackets".
 * Nobody was there, no place and no title is named, and both have the same tag.
 */
export function inOnePiece<T extends PartToTag>(text: string, parts: readonly T[], together: (one: T, other: T) => T): T[] {
  return parts.reduce<T[]>((all, part) => {
    const before = all.at(-1);
    const isOne = before !== undefined && before.links.length + part.links.length === 0 && before.tags.some((tag) => part.tags.includes(tag)) && isCutWithin(text, before.words, part.words);
    return isOne ? [...all.slice(0, -1), together(before, part)] : [...all, part];
  }, []);
}

/** What two things are called together: "Sanded the shelves and put up the brackets". A name keeps its capital. */
export function calledBoth(one: string | null, other: string | null, text: string): string | null {
  if (!one || !other) return one || other;
  const [first = ""] = /^\p{Lu}\p{Ll}+/u.exec(other) ?? [];
  const isName = first === "" || (new RegExp(`(?<!\\p{L})${literally(first)}(?!\\p{L})`, "u").test(text) && !new RegExp(`(?<!\\p{L})${literally(first.toLowerCase())}(?!\\p{L})`, "u").test(text));
  return `${one} and ${isName ? other : `${first.toLowerCase()}${other.slice(first.length)}`}`.slice(0, 300);
}

/** Fills in what the note says for the details of the tags that its entries have. */
export async function detailParts(assistant: Assistant, text: string, parts: readonly PartToTag[], inUse: readonly OwnTag[], transcript: StoredExchange[] = [], people: readonly { name: string; aliases: readonly string[] }[] = []): Promise<void> {
  /** Whatever a note may call them: "Dana Whitfield" is Dana, and "Grandma Jo" most often just grandma. */
  const namesOf = (name: string) => [name, ...people.filter((one) => norm(one.name) === norm(name)).flatMap(({ aliases }) => aliases)].flatMap((one) => [...calledBy(one), ...(/^(?:grand(?:ma|pa)|granny)(?= )/i.exec(one) ?? [])]);
  for (const part of parts) {
    for (const tag of part.tags) {
      const its = withDetails(tag, inUse);
      // Two herons in one note were seen in two places.
      const isTwice = part.words !== "" && parts.some((one) => one !== part && one.words !== "" && one.tags.includes(tag));
      if (its) part.details.push(...(await readDetails(assistant, isTwice ? part.words : text, its, transcript)));
    }
    // "Shopping done: Mom - slippers, Dad - a drill" was no meeting with them. Whoever was called or written to was.
    const isAboutPresents = part.details.some(({ kind, detail }) => kind === "person" && /^(?:from|to)$/i.test(detail.trim()));
    if (isAboutPresents) part.links = part.links.filter(({ role, name, detail }) => role !== "with" || !(detail.medium === undefined || detail.medium === "in_person") || !onlyGetsSomething(namesOf(name), text));
  }
}
