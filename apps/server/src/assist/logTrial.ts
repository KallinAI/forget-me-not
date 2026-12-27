import { type AnswerDTO, bySet, type EntryDTO, valueText } from "@forget-me-not/schema";
import { and, eq, inArray, notExists, sql } from "drizzle-orm";
import type { DbOrTx } from "../db/client.ts";
import { entries, entrySources, media, notes, tags } from "../db/schema.ts";
import { isKeptByAnother, wordsChanged } from "../placing.ts";
import { asWords } from "../shown.ts";
import { norm } from "./match.ts";

/**
 * What somebody's own notes should come to, written down by hand, and what
 * their searches and questions should find. The assistant's reading of a private
 * copy of their log is held against it (cli/try-log.ts). Made-up notes show
 * whether a rule does what it says, and only real ones what is still missing.
 *
 * What an entry has on it is written as lines: "with Dana [in_person]",
 * "read Dune [liked]", "#exercise", or "#gift [What it is: scarf; To: Mom]", one
 * for each present. What stands in the brackets has to be there, and more may
 * be. A line with "?" in front may be there and need not, and " | " parts lines
 * of which one is enough. Anything on the entries that no line is about is one
 * too many.
 *
 * A file like that is as private as the notes it is about. None belongs into
 * this repository.
 */
export interface RightLog {
  notes: RightNote[];
  searches?: RightSearch[];
  questions?: RightQuestion[];
}

export interface RightNote {
  /** The note, or an entry in the log that has none, by the beginning of its id. */
  note: string;
  /** How many entries it should be, where that matters. */
  entries?: number;
  lines: string[];
}

export interface RightSearch {
  for?: string;
  tag?: string;
  /** Notes or entries that have to be among what is found, and ones that must not. */
  finds?: string[];
  not?: string[];
}

export interface RightQuestion {
  ask: string;
  /** The day it is asked, or else the day after the last note. */
  today?: string;
  finds?: string[];
  not?: string[];
  /** The one that has to come first. */
  first?: string;
  /** One of these is enough. */
  any?: string[];
  /** Who or what has to be named, in this order. */
  things?: string[];
  /** What it has to say, in words of an entry or as the detail of a tag. One of these is enough. */
  says?: string[];
  /** Nothing in the log answers it, so nothing may be said to. */
  none?: boolean;
  /** The log does not say when it was, whatever else it says. */
  noDate?: boolean;
  /** What the short answer has to say, such as { "type": "when", "date": "2026-05-12" }. */
  short?: Record<string, unknown>;
}

interface Line {
  /** What it is about: "with Dana", "#gift". */
  head: string;
  /** What it says of that, such as how you liked it. */
  says: string[];
}

const written = ({ head, says }: Line) => (says.length > 0 ? `${head} [${says.join(head.startsWith("#") ? "; " : ", ")}]` : head);

function parsed(line: string): Line {
  const [, head = line, says = ""] = /^(.*?)(?:\s*\[(.*)\])?$/s.exec(line.trim()) ?? [];
  return { head: head.trim(), says: says.split(head.startsWith("#") ? ";" : ",").map((one) => one.trim()).filter(Boolean) };
}

/** What an entry has on it, a line for each. */
export function linesOf({ links, tags, tagValues }: Pick<EntryDTO, "links" | "tags" | "tagValues">): string[] {
  const its = links.map(({ role, thing, detail: { from: _from, ...detail } }): Line => ({ head: `${role} ${thing.name}`, says: Object.values(detail).map(String) }));
  const tagged = tags.flatMap((tag): Line[] => {
    const values = tagValues.filter((value) => norm(value.tag) === norm(tag));
    if (values.length === 0) return [{ head: `#${tag}`, says: [] }];
    // Several with the same said of them are one set, and each of them is still a thing of its own.
    return bySet(values).flatMap((its) => {
      const things = its.filter(({ name }) => name === values[0]?.name);
      const rest = its.filter((value) => !things.includes(value));
      return (things.length > 0 ? things : [null]).map((thing) => ({ head: `#${tag}`, says: [...(thing ? [thing] : []), ...rest].map((value) => `${value.name}: ${valueText(value)}`) }));
    });
  });
  return [...its, ...tagged].map(written);
}

const isAbout = (right: Line, got: Line) => norm(right.head) === norm(got.head);

/** A detail of a tag and what is said for it: "To: Mom". */
const inTwo = (said: string): [string, string] => [norm(said.slice(0, said.indexOf(":"))), norm(said.slice(said.indexOf(":") + 1))];

/** Whether everything the one says is in the other. For a detail of a tag, a part of its words is enough. */
const saysAll = (right: Line, got: Line) =>
  right.says.every((said) => {
    if (!right.head.startsWith("#")) return got.says.some((one) => norm(one) === norm(said));
    const [detail, words] = inTwo(said);
    return got.says.map(inTwo).some(([its, are]) => its === detail && are.includes(words));
  });

export interface Held {
  /** What should be there and is not. */
  missed: string[];
  /** What is there and should not be. */
  extra: string[];
  /** How much had to be there, and how much of that is. */
  facts: number;
  found: number;
}

/** Holds what the entries of a note have on them against what is right. `yours` are tags that somebody put on it themselves, and none of those is one too many. */
export function heldAgainst(entries: readonly Pick<EntryDTO, "links" | "tags" | "tagValues">[], right: RightNote, yours: readonly string[] = []): Held {
  const got = entries.flatMap((entry) => linesOf(entry).map(parsed));
  const left = new Set(got);
  const held: Held = { missed: [], extra: [], facts: 0, found: 0 };
  const wanted = right.lines.map((line) => ({ mayBe: line.startsWith("?"), either: line.replace(/^\?/, "").split(" | ").map(parsed), line }));
  // What has to be there has the first pick, and what says more goes before what says less.
  const inOrder = wanted.toSorted((a, b) => Number(a.mayBe) - Number(b.mayBe) || (b.either[0]?.says.length ?? 0) - (a.either[0]?.says.length ?? 0));
  const near: { line: string; either: Line[] }[] = [];
  for (const { mayBe, either, line } of inOrder) {
    const its = either.flatMap((one) => [...left].filter((each) => isAbout(one, each) && saysAll(one, each)));
    // With nothing said of it, a line is about all there is of it.
    for (const one of either.some(({ says }) => says.length === 0) ? its : its.slice(0, 1)) left.delete(one);
    if (mayBe) continue;
    held.facts += 1;
    if (its.length > 0) held.found += 1;
    else near.push({ line, either });
  }
  for (const { line, either } of near) {
    const other = [...left].find((each) => either.some((one) => isAbout(one, each)));
    if (other) left.delete(other);
    held.missed.push(other ? `${line}, but it says ${written(other)}` : line);
  }
  held.extra.push(...[...left].filter(({ head }) => !(head.startsWith("#") && yours.some((tag) => norm(tag) === norm(head.slice(1))))).map(written));
  if (right.entries !== undefined) {
    held.facts += 1;
    if (entries.length === right.entries) held.found += 1;
    else held.missed.push(`${right.entries} ${right.entries === 1 ? "entry" : "entries"}, but it is ${entries.length}`);
  }
  return held;
}

/**
 * Has notes say only their own words again, to be read as if they had just been
 * written. What was answered about them is kept. What somebody put on an entry
 * that they wrote or changed by hand would be on it again whatever is read, and
 * always be right, so of such a one only the words are left, and tags that
 * nobody but them puts on anything. Only for a copy of a log that is thrown away.
 */
export async function asJustWritten(tx: DbOrTx, ownerId: string, ids: readonly string[]): Promise<void> {
  // One that you wrote more in goes on by itself, and the notes it came of are entries of their own again.
  const parted = await tx.delete(entrySources).where(and(inArray(entrySources.noteId, [...ids]), isKeptByAnother(entrySources.entryId, entrySources.noteId))).returning({ id: entrySources.noteId });
  const left = parted.flatMap(({ id }) => id ?? []);
  if (left.length > 0) await tx.update(notes).set({ status: "inbox" }).where(and(inArray(notes.id, left), notExists(tx.select({ id: entrySources.id }).from(entrySources).where(eq(entrySources.noteId, notes.id)))));
  const made = tx.select({ id: entrySources.entryId }).from(entrySources).where(inArray(entrySources.noteId, [...ids]));
  await tx.update(entries).set({ clioAt: sql`now()`, updatedAt: sql`now()` }).where(inArray(entries.id, made));
  const its = await tx.select().from(notes).where(and(eq(notes.ownerId, ownerId), inArray(notes.id, [...ids])));
  const theirs = (await tx.select({ name: tags.name }).from(tags).where(and(eq(tags.ownerId, ownerId), eq(tags.byHand, true)))).map(({ name }) => norm(name));
  for (const { id, given, tagsOn } of its) {
    if (!given) continue;
    const { title, body, first, date } = given;
    const nothing = { links: [], values: [], detailed: [], photos: [], events: [], picked: false, off: [] };
    await tx
      .update(notes)
      .set({ text: asWords(given) || null, given: { title, body, first, ...nothing, ...(date === undefined ? {} : { date }) }, tagsOn: tagsOn.filter((tag) => theirs.includes(norm(tag))), tagsOff: [] })
      .where(eq(notes.id, id));
    // What was said in a recording is among the words of its entry by now.
    await tx.update(media).set({ transcript: null }).where(eq(media.noteId, id));
  }
  for (const id of ids) await wordsChanged(tx, ownerId, id);
}

/** The entries of an answer, each by its own id and those of its notes. */
type Found = Pick<EntryDTO, "id" | "sources">;
const isOne = (id: string) => (entry: Found) => [entry.id, ...entry.sources.notes.map((note) => note.id)].some((its) => its.startsWith(id.toLowerCase()));

/** What is wrong with what was found. */
export const wrongFound = (entries: readonly Found[], { finds = [], not = [] }: Pick<RightSearch, "finds" | "not">): string[] => [
  ...finds.filter((id) => !entries.some(isOne(id))).map((id) => `does not find ${id}`),
  ...not.filter((id) => entries.some(isOne(id))).map((id) => `finds ${id}, which does not belong there`),
];

/** What is wrong with the answer to a question. */
export function wrongAnswer(answer: AnswerDTO, right: RightQuestion): string[] {
  const { first, any, things, says, none, noDate, short } = right;
  const [top] = answer.entries;
  const [told] = answer.said ?? [];
  const inWords = [told?.words ?? "", ...(answer.fromTag?.found ?? []).flatMap(({ values }) => values.map(valueText)), ...(answer.said ? [] : answer.entries.map(({ title, body }) => `${title} ${body}`))].join("\n").toLowerCase();
  const { type } = answer.inShort;
  const named = answer.things.map(({ name }) => name);
  const said = JSON.parse(JSON.stringify(answer.inShort)) as Record<string, unknown>;
  return [
    ...wrongFound(answer.entries, right),
    ...(first && !(top && isOne(first)(top)) ? [`${first} is not the first`] : []),
    ...(any && !any.some((id) => answer.entries.some(isOne(id))) ? [`finds none of ${any.join(", ")}`] : []),
    ...(says && !says.some((words) => inWords.includes(words.toLowerCase())) ? [`does not say ${says.join(" or ")}${told ? `, but "${told.words}"` : ""}`] : []),
    ...(none && !(type === "nothing" || (type === "found" && (answer.said?.length === 0 || answer.asked.names.some((name) => name.things.length === 0) || (answer.fromTag?.unsaid.length ?? 0) > 0))) ? [`says ${told ? `"${told.words}"` : JSON.stringify(said).slice(0, 200)}, and there is nothing about it`] : []),
    ...(noDate && type === "when" ? [`says ${JSON.stringify(said)}, and that is not when it was`] : []),
    ...(things && things.some((name, at) => norm(named[at] ?? "") !== norm(name)) ? [`names ${named.slice(0, 6).join(", ") || "nobody and nothing"}, and not ${things.join(", ")}`] : []),
    ...(short && Object.entries(short).some(([key, value]) => JSON.stringify(said[key]) !== JSON.stringify(value)) ? [`says ${JSON.stringify(said).slice(0, 200)}, and not ${JSON.stringify(short)}`] : []),
  ];
}

/** What has to be found by every name, tag and word that belongs on a note. */
export const searchesFor = (right: RightLog): RightSearch[] => {
  const all = right.notes.flatMap(({ note, lines }) =>
    lines
      .filter((line) => !line.startsWith("?") && !line.includes(" | "))
      .map(parsed)
      .flatMap(({ head, says }): (RightSearch & { note: string })[] =>
        head.startsWith("#")
          ? [{ tag: head.slice(1), note }, ...says.map((said) => ({ for: inTwo(said)[1], note }))]
          : [{ for: head.slice(head.indexOf(" ") + 1), note }],
      ),
  );
  const found = new Map<string, RightSearch>();
  for (const { note, ...search } of all) {
    const key = JSON.stringify(search);
    const its = found.get(key) ?? { ...search, finds: [] };
    found.set(key, { ...its, finds: [...new Set([...(its.finds ?? []), note])] });
  }
  return [...found.values()];
};
