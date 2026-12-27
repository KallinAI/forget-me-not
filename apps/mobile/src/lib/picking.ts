import { type EntryDTO, inALine, linkedNames, type LogAllDTO } from "@forget-me-not/schema";
import { countOf, formatDate } from "./format";

/** Entries under the month they are from. One known only by its year stands under the year. */
export function byMonth<Its extends { date: string }>(entries: readonly Its[]): { month: string; entries: Its[] }[] {
  const groups: { month: string; entries: Its[] }[] = [];
  for (const entry of entries) {
    const month = entry.date.slice(0, 7);
    const last = groups.at(-1);
    if (last?.month === month) last.entries.push(entry);
    else groups.push({ month, entries: [entry] });
  }
  return groups;
}

/** Every entry of each month, by their ids. Where more fit than can be picked, the last month may not be all there, and is left out. */
export function wholeMonths({ entries, more }: LogAllDTO): Map<string, string[]> {
  const months = byMonth(entries);
  return new Map((more ? months.slice(0, -1) : months).map(({ month, entries: its }) => [month, its.map(({ id }) => id)]));
}

/** An entry in a line or two: how it starts, then when it was, who and where unless it goes by just that, its photos and its tags. */
export function lineOf({ title, body, date, links, tags, sources }: EntryDTO): { name: string; rest: string[] } {
  const files = [...sources.photos, ...sources.media, ...sources.notes.flatMap(({ media }) => media)];
  const name = inALine({ title, body, links });
  const named = linkedNames(links);
  return {
    name,
    rest: [formatDate(date), named === name ? "" : named, countOf(files), tags.map((tag) => `#${tag}`).join(" ")].filter(Boolean),
  };
}
