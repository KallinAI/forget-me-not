import { asSort, type PastedItem, type PastedList } from "./pasted.ts";

/** A pasted list as you look it over. */
export interface ReviewedList extends PastedList {
  /** It is not to come in. */
  skip: boolean;
  /** The way it was when you first saw it. Whatever is different now is what you put right. */
  first: Omit<ReviewedList, "first">;
}

/** A line the way it was read, and the way you left it. */
interface Line {
  first: PastedItem | undefined;
  now: PastedItem;
}
const linesOf = (list: ReviewedList): Line[] => list.items.map((now, at) => ({ first: list.first.items[at], now }));

const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const lower = (text: string) => text.trim().toLowerCase();
/** A list goes by its heading. One without any is the same when they have a line in common. */
const isOne = (a: PastedList, b: PastedList) => lower(a.heading) === lower(b.heading) && (a.heading !== "" || a.items.some(({ text }) => b.items.some((one) => one.text === text)));

/** Takes the first that fits out of what is left, so that two of one name are told apart by their order. */
function take<T>(left: T[], fits: (one: T) => boolean): T | null {
  const at = left.findIndex(fits);
  return at < 0 ? null : (left.splice(at, 1)[0] ?? null);
}

/** What you said about a list, for the same list as it is read now. */
function withSaid(list: ReviewedList, was: ReviewedList): ReviewedList {
  const said = <K extends "use" | "when" | "name" | "skip">(key: K): ReviewedList[K] => (was[key] === was.first[key] ? list[key] : was[key]);
  const isSorted = was.guessed !== was.first.guessed || !isSame(was.sort, was.first.sort);
  const now = { ...list, use: said("use"), when: said("when"), name: said("name"), skip: said("skip") };
  return isSorted || now.use !== list.use || now.when !== list.when ? { ...now, ...asSort(now, isSorted ? was.sort : list.sort) } : now;
}

/** What you put right in a line, for the line that says the same now, with the same written under it. */
function withLines(list: ReviewedList, lines: readonly Line[]): ReviewedList {
  const left = [...lines];
  const items = list.items.map((item) => {
    const saysIt = ({ now }: Line) => now.text === item.text && now.ticked === item.ticked && isSame(now.remarks, item.remarks);
    const line = take(left, (one) => saysIt(one) && one.now.group === item.group) ?? take(left, saysIt);
    if (!line) return item;
    const { first, now } = line;
    if (now.settled && !isSame(now, first)) return { ...now, line: item.line, group: item.group, tags: item.tags };
    return now.out === first?.out ? item : { ...item, out: now.out, name: item.name || now.name };
  });
  return { ...list, items };
}

/**
 * The lists of a note that is read again, after you went back to it and changed
 * something. What you had said about a list stays as long as its heading does,
 * and what you had put right in a line as long as its words do.
 */
export function listsAsBefore(lists: readonly ReviewedList[], before: readonly ReviewedList[]): ReviewedList[] {
  const left = [...before];
  const known = lists.map((list) => ({ list, was: take(left, (one) => isOne(one, list)) }));
  // Under another heading it is another list, but its lines may well be the ones from before.
  const others = left.flatMap(linesOf);
  return known.map(({ list, was }) => (was ? withLines(withSaid(list, was), linesOf(was)) : withLines(list, others)));
}
