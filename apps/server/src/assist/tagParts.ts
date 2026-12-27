import { calledBy, type NotedTag, type ReadDetail, type ReadLink } from "@forget-me-not/schema";
import type { StoredExchange } from "../db/schema.ts";
import { readDetails, withDetails } from "./details.ts";
import { isForARoom, onlyGetsSomething } from "./given.ts";
import type { TagWithDetails } from "./held.ts";
import { literally, norm } from "./match.ts";
import { sentencesOf } from "./oldNoteRules.ts";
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

/** Works out what the note is tagged with, and puts each tag on the entries it is about. `isOwnOnly` leaves out the usual tags, and `day` is when all of it was, where that is known. */
export async function tagParts(
  assistant: Assistant,
  text: string,
  parts: readonly PartToTag[],
  inUse: readonly OwnTag[],
  transcript: StoredExchange[] = [],
  { aboutPhotos = false, isOwnOnly = false, day }: { aboutPhotos?: boolean; isOwnOnly?: boolean; day?: string } = {},
): Promise<void> {
  const isShared = parts.length > 1 && parts.some(({ words }) => words === "");
  const isUsual = (tag: string) => !inUse.some((one) => norm(one.name) === norm(tag) && one.about);
  const isTitled = parts.some(({ links }) => links.some(({ kind }) => kind === "work"));
  const found: FoundTag[] = isOwnOnly
    ? (await whichFit(assistant, text, theirOwn(inUse), inUse, {}, transcript)).map((tag) => ({ words: text, tag }))
    : await whichTags(assistant, text, inUse, transcript, { parts: isShared ? [] : parts.map(({ words }) => words), aboutPhotos, isTitled, day });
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
    const signs = others.length > 0 ? hinted(part.words, day).map(({ tag }) => tag) : [];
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

const ASKS_OCCASION = /\b(?:occasion|holiday|event)\b/i;
/** The days on which everybody has something for everybody. */
const FOR_EVERYBODY = /(?<!\p{L})(?:christmas(?: eve| day)?|xmas|hanukkah|secret santa|white elephant|yankee swap|gift exchange)(?!\p{L})/iu;
const isAt = (words: string, text: string) => text.toLowerCase().indexOf(words.toLowerCase());

/**
 * "Christmas on the ferry this year." at the beginning of a note goes for every
 * present in it, in whichever of its entries that is told. Each of those is
 * read by itself, and says nothing of Christmas. "Got Omar a kite for his
 * birthday" is about that kite alone.
 */
function saidForAll(text: string, parts: readonly PartToTag[], { name: tag, details: [first, ...others] }: TagWithDetails): void {
  const occasion = others.find(({ name, kind }) => kind === "words" && ASKS_OCCASION.test(name));
  const its = parts.filter((part) => part.details.some((one) => one.tag === tag));
  if (!first || !occasion || its.length === 0) return;
  const said = its.flatMap(({ details }) => details.filter((one) => one.tag === tag));
  const things = said.filter(({ detail }) => detail === first.name).map((one) => one.words);
  const begins = Math.min(...things.map((thing) => isAt(thing, text)).filter((at) => at >= 0));
  const named = [...new Set(said.filter(({ detail }) => detail === occasion.name).map((one) => one.words))];
  const words = named.length > 0 ? named : [FOR_EVERYBODY.exec(text)?.[0] ?? ""];
  const [only = "", another] = words;
  // Where no answer has it, only what the note begins with is about all of it.
  const sentence = only === "" ? undefined : sentencesOf(text).slice(0, named.length > 0 ? undefined : 2).find((one) => isAt(only, one) >= 0);
  if (another !== undefined || sentence === undefined || things.some((thing) => isAt(thing, sentence) >= 0) || !(isAt(only, text) < begins)) return;
  for (const part of its) {
    if (part.details.some((one) => one.tag === tag && one.detail === occasion.name)) continue;
    const lines = new Set(part.details.flatMap((one) => (one.tag === tag && one.detail === first.name ? [one.set ?? 0] : [])));
    for (const set of lines) part.details.push({ tag, detail: occasion.name, kind: "words", words: only, ...(set > 0 ? { set } : {}) });
  }
}

const isEnd = (said: ReadDetail, end: "from" | "to") => said.kind === "person" && norm(said.detail) === end;
/** "Found a lamp for the porch" was tagged a present, and nobody gave or got one. */
const isOnlyForARoom = (said: readonly ReadDetail[], { details: [first, ...others] }: TagWithDetails, text: string): boolean => {
  const things = said.filter(({ detail }) => detail === first?.name);
  return others.some(({ name }) => norm(name) === "to") && things.length > 0 && !said.some((one) => isEnd(one, "to")) && things.every((thing) => isForARoom(thing.words, text));
};

/** Fills in what the note says for the details of the tags that its entries have. */
export async function detailParts(assistant: Assistant, text: string, parts: readonly PartToTag[], inUse: readonly OwnTag[], transcript: StoredExchange[] = [], people: readonly { name: string; aliases: readonly string[] }[] = []): Promise<void> {
  /** Whatever a note may call them: "Dana Whitfield" is Dana, and "Grandma Jo" most often just grandma. */
  const namesOf = (name: string) => [name, ...people.filter((one) => norm(one.name) === norm(name)).flatMap(({ aliases }) => aliases)].flatMap((one) => [...calledBy(one), ...(/^(?:grand(?:ma|pa)|granny)(?= )/i.exec(one) ?? [])]);
  const twice = new Map<string, TagWithDetails>();
  for (const part of parts) {
    for (const tag of [...part.tags]) {
      const its = withDetails(tag, inUse);
      if (!its) continue;
      // Two herons in one note were seen in two places.
      const isTwice = part.words !== "" && parts.some((one) => one !== part && one.words !== "" && one.tags.includes(tag));
      if (isTwice) twice.set(tag, its);
      const said = await readDetails(assistant, isTwice ? part.words : text, its, transcript);
      if (isOnlyForARoom(said, its, isTwice ? part.words : text)) part.tags.splice(part.tags.indexOf(tag), 1);
      else part.details.push(...said);
    }
    // "Shopping done: Mom - slippers, Dad - a drill" was no meeting with them. Whoever was called or written to was.
    const isAboutPresents = part.details.some(({ kind, detail }) => kind === "person" && /^(?:from|to)$/i.test(detail.trim()));
    if (isAboutPresents) part.links = part.links.filter(({ role, name, detail }) => role !== "with" || !(detail.medium === undefined || detail.medium === "in_person") || !onlyGetsSomething(namesOf(name), text));
  }
  for (const its of twice.values()) saidForAll(text, parts, its);
}
