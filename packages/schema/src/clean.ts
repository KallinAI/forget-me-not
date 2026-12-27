import type { LinkRole } from "./links.ts";

/** A name as part of a pattern, whatever is in it: "O'Brien", "Florence + The Machine". */
export const literally = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

/** The first words of something, to tell it by. */
export const firstWords = (words: string): string => (words.length > 60 ? `${words.slice(0, 60).replace(/\s+\S*$/, "")}…` : words);

interface Linked {
  role: LinkRole;
  thing: { name: string };
}

/** Where an entry was, who was there and what they had, by name: "Joe's, Dana". Whoever only comes up is not among them. */
export const linkedNames = (links: readonly Linked[]): string => [...new Set(links.filter(({ role }) => role !== "mentioned").map(({ thing }) => thing.name))].join(", ");

/** What an entry goes by as a line of a list: its title, its own words, or else where it was and who was there. */
export const inALine = ({ title, body, links }: { title: string | null; body: string | null; links: readonly Linked[] }): string => title || body || linkedNames(links) || "An entry without words";

/** Without what says nothing: null, "", [] and {}. */
export const withoutEmpty = <T extends object>(record: T): T =>
  Object.fromEntries(Object.entries(record).filter(([, value]) => value !== null && value !== undefined && value !== "" && !(typeof value === "object" && Object.keys(value).length === 0))) as T;
