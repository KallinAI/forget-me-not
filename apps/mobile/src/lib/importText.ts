import { EXPORT_SOURCE, type FileSort, type ImportBatchDTO, type ImportCounts, type ImportDouble, type ImportReport, isDay, PHOTOS_SOURCE, type ThingKind, TIMELINE_SOURCE, type WorkMedium } from "@forget-me-not/schema";
import { WORKS } from "./answerText";
import { formatBirthday, formatDate, listed, plural } from "./format";

/** Putting an import into words. */

const KINDS: Record<Exclude<ThingKind, "work">, [one: string, many: string]> = {
  person: ["person", "people"],
  place: ["place", "places"],
  dish: ["dish", "dishes"],
};
const SOURCES: Record<string, string> = { goodreads: "Goodreads", notes: "Your notes", [PHOTOS_SOURCE]: "Your photos", [TIMELINE_SOURCE]: "Google Timeline", [EXPORT_SOURCE]: "A Forget Me Not export" };

/** What a file is called after where it comes from. With `within`, inside a sentence. */
export function sourceName(source: string | null, within = false): string {
  const name = source ? (SOURCES[source] ?? source) : "The file";
  return within ? name.replace(/^(?:Your|The|A) /, (word) => word.toLowerCase()) : name;
}

/** What stands above the button for each file, in the order they have on the page. */
export const FILE_HEADINGS: Record<FileSort, string> = { goodreads: "Goodreads", timeline: "Google Timeline", clio: "A Forget Me Not export, or a file like it" };
const WHAT_IT_IS: Record<FileSort, string> = { goodreads: "This is a file from Goodreads.", timeline: "This is a Google Timeline.", clio: "This is a Forget Me Not export." };

/** Said of a file that was picked where another one belongs. */
export function belongsElsewhere(sort: FileSort, picked: FileSort): string {
  const order = Object.keys(FILE_HEADINGS);
  return `${WHAT_IT_IS[sort]} Pick it ${order.indexOf(sort) < order.indexOf(picked) ? "above" : "below"}, under “${FILE_HEADINGS[sort]}”.`;
}

const ofKind = (count: number, kind: ThingKind, medium: WorkMedium | null) => plural(count, ...(kind === "work" ? WORKS[medium ?? "other"] : KINDS[kind]));

/** "312 books", "3 people, 2 places and 1 dish". */
export const newThings = ({ kinds }: ImportReport) => listed(kinds.map(({ count, kind, medium }) => ofKind(count, kind, medium)));

/** How many birthdays are named. */
const NAMED = 5;

/** What comes in, a line for each. Empty when there is nothing new. */
export function comesIn(report: ImportReport): string[] {
  const { inserted, entries, lists } = report;
  const born = report.birthdays.map(({ name, birthday }) => `${name} (${formatBirthday(birthday)})`);
  const whose = born.length > NAMED ? [...born.slice(0, NAMED - 1), `${born.length - NAMED + 1} more`] : born;
  const { dated = null, undated = 0 } = entries ?? {};
  const days = dated && (dated.first === dated.last ? `${isDay(dated.first) ? "on" : "in"} ${formatDate(dated.first)}` : `from ${formatDate(dated.first)} to ${formatDate(dated.last)}`);
  const when = !days ? (undated > 0 ? " without a date" : "") : undated > 0 ? `: ${inserted.entries - undated} ${days} and ${undated} without a date` : `, ${days}`;
  return [
    ...(report.kinds.length > 0 ? [newThings(report)] : []),
    ...(inserted.birthdays > 0 ? [`${birthdays(inserted.birthdays)} for ${inserted.birthdays === 1 ? "somebody" : "people"} you have already${whose.length > 0 ? `: ${listed(whose)}` : ""}`] : []),
    ...(inserted.entries > 0 ? [`${plural(inserted.entries, "entry", "entries")}${when}`] : []),
    ...(inserted.tags > 0 ? [plural(inserted.tags, "tag", "tags")] : []),
    ...lists.flatMap(({ name, made, tag, added }) =>
      added > 0 ? [`${added} on ${made ? "a new list" : "your list"}, “${name}”`] : !made ? [] : [tag === null ? `An empty list, “${name}”` : `A list that fills itself with everything tagged #${tag}, “${name}”`],
    ),
    ...(inserted.days > 0 ? [`${plural(inserted.days, "day", "days")}, with what you told about ${inserted.days === 1 ? "it" : "them"}`] : []),
  ];
}

const birthdays = (count: number) => plural(count, "birthday", "birthdays");

/** What stays as it is, a line for each. */
export function staysPut({ matched, skipped, inserted, lists, notes }: ImportReport): string[] {
  const { things, entries, days, tags } = skipped;
  const before = [
    ...(things > 0 ? [plural(things, "thing", "things")] : []),
    ...(entries > 0 ? [plural(entries, "entry", "entries")] : []),
    ...(days > 0 ? [plural(days, "day", "days")] : []),
    ...(tags > 0 ? [plural(tags, "tag", "tags")] : []),
  ];
  const isOne = things + entries + days + tags === 1;
  return [
    ...(matched.things > 0 ? [`${matched.things === 1 ? "One is something" : `${matched.things} are things`} you have already. Nothing ${inserted.birthdays > 0 ? "else " : ""}about ${matched.things === 1 ? "it" : "them"} changes.`] : []),
    ...(before.length > 0 ? [`${listed(before)} came in before, or you wrote ${isOne ? "it" : "them"} down yourself. ${isOne ? "It stays as it is" : "They stay as they are"}.`] : []),
    ...lists.flatMap(({ name, gone }) => (gone > 0 ? [`${gone} on your list “${name}” ${gone === 1 ? "is" : "are"} no longer on it in the file. ${gone === 1 ? "It stays" : "They stay"} on yours.`] : [])),
    ...(notes > 0 ? [`${plural(notes, "quick note", "quick notes")} in the file ${notes === 1 ? "is" : "are"} not brought in. What you made of ${notes === 1 ? "it" : "them"} is.`] : []),
  ];
}

/** The entries that one of the file may be the same as, a line for each: "In your log: “Breakfast with Pat”". */
export const whatThereIs = ({ date, existing }: ImportDouble) =>
  existing.map((one) => `In ${one.inFile ? "this file" : "your log"}${one.date === date ? "" : `, ${formatDate(one.date)}`}: ${one.title || one.body ? `“${cut(one.title ?? one.body ?? "")}”` : "without any words"}`);

export const NOTHING = "nothing";

/** What an import brought in or took away, in one go: "312 things, 240 entries and 75 on lists". The lists themselves count only when there is nothing else. */
export function counts({ things, entries, lists, items, days, tags, birthdays: born }: ImportCounts): string {
  const parts = [
    ...(things > 0 ? [plural(things, "thing", "things")] : []),
    ...(entries > 0 ? [plural(entries, "entry", "entries")] : []),
    ...(items > 0 ? [`${items} on lists`] : []),
    ...(days > 0 ? [plural(days, "day", "days")] : []),
    ...(tags > 0 ? [plural(tags, "tag", "tags")] : []),
    ...(born > 0 ? [birthdays(born)] : []),
  ];
  if (parts.length === 0 && lists > 0) return plural(lists, "list", "lists");
  return parts.length > 0 ? listed(parts) : NOTHING;
}

/** What an import is called where they are listed. */
export const importName = ({ source, filename }: ImportBatchDTO) => (filename ? `${sourceName(source)}, ${filename}` : sourceName(source));

/** What something is called that may go by its date: "2026-12-20" becomes "Dec 20, 2026". Or it has one with it: "Kasama (Dec 20, 2026)". */
export const calledBy = (name: string, date?: string) => (date ? `${name} (${formatDate(date)})` : isDay(name) ? formatDate(name) : name);

/** Enough of a long text to know it by. */
export const cut = (text: string, most = 160) => (text.length > most ? `${text.slice(0, most).trimEnd()}…` : text);
