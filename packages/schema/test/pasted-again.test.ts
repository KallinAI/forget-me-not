import { describe, expect, it } from "vitest";
import { asSort, listsAsBefore, type PastedItem, type PastedSort, readPasted, type ReviewedList } from "../src/index.ts";
import { MESSY, NOTES } from "./pasted-notes.ts";

const FILMS: PastedSort = { kind: "work", medium: "movie" };

/** The lists of a note the way you get to see them. */
const look = (text: string): ReviewedList[] =>
  readPasted(text).map((list) => {
    const first = { ...list, skip: false };
    return { ...first, first };
  });
/** Says something about one list, by its heading. */
const say = (lists: ReviewedList[], heading: string, change: (list: ReviewedList) => ReviewedList) => lists.map((list) => (list.heading === heading ? change(list) : list));
/** Puts something right in one line, by what is written there. */
const correct = (lists: ReviewedList[], text: string, change: Partial<PastedItem>, which = 0) => {
  let nth = 0;
  return lists.map((list) => ({ ...list, items: list.items.map((item) => (item.text === text && nth++ === which ? { ...item, ...change } : item)) }));
};
const named = (list: ReviewedList | undefined) => list?.items.map(({ name, out }) => (out ? `(${name})` : name));
const lineOf = (lists: ReviewedList[], text: string) => lists.flatMap(({ items }) => items).find((item) => item.text === text);

const NOTE = "Books to read\n- Dune\n- Babel\n- Piranesi\n\nStuff\n- Heat\n- Tampopo";

describe("a pasted note that is read again after something in it was changed", () => {
  it("keeps what was put right in every line that says what it did", () => {
    const before = correct(correct(look(NOTE), "Dune", { settled: true, by: ["Frank Herbert"], note: "the old one" }), "Babel", { out: true });
    const [books] = listsAsBefore(look("Books to read\n- Persuasion\n- Dune\n- Babel\n- Piranesi by Susanna Clarke\n\nStuff\n- Heat"), before);
    expect(named(books)).toEqual(["Persuasion", "Dune", "(Babel)", "Piranesi"]);
    expect(books?.items[1]).toMatchObject({ line: 3, by: ["Frank Herbert"], note: "the old one", settled: true });
    expect(books?.items[3]).toMatchObject({ by: ["Susanna Clarke"], settled: false });
  });

  it("reads a line anew when it says something else, or something else is written under it", () => {
    const before = correct(look(NOTE), "Dune", { settled: true, name: "Dune, part one" });
    expect(lineOf(listsAsBefore(look("Books to read\n- Dune Messiah\n- Babel"), before), "Dune Messiah")).toMatchObject({ name: "Dune Messiah", settled: false });
    expect(lineOf(listsAsBefore(look("Books to read\n- Dune\n   the one with the worms\n- Babel"), before), "Dune")).toMatchObject({ name: "Dune", note: "the one with the worms", settled: false });
  });

  it("keeps what was said about a list, and reads its new lines that way", () => {
    const before = say(look(NOTE), "Stuff", (list) => ({ ...list, ...asSort({ ...list, use: "did", when: "2019" }, FILMS), name: "Seen" }));
    const [books, seen] = listsAsBefore(look(`${NOTE}\n- Ran (loved it)`), say(before, "Books to read", (list) => ({ ...list, skip: true })));
    expect(books).toMatchObject({ skip: true, use: "todo" });
    expect(seen).toMatchObject({ sort: FILMS, use: "did", when: "2019", name: "Seen", skip: false });
    expect(seen?.items.at(-1)).toMatchObject({ name: "Ran", reaction: "loved" });
  });

  it("keeps a list of just words, and leaves its new lines as they are written", () => {
    const before = say(look(NOTE), "Stuff", (list) => ({ ...list, ...asSort({ ...list, use: "todo" }, { kind: "words" }) }));
    const [, words] = listsAsBefore(look(`${NOTE}\n- a kite, for Theo (loved the last one)`), before);
    expect(words).toMatchObject({ sort: { kind: "words" }, use: "todo" });
    expect(named(words)).toEqual(["Heat", "Tampopo", "a kite, for Theo (loved the last one)"]);
  });

  it("reads a line anew that was ticked off in the note since", () => {
    const before = correct(look(NOTE), "Dune", { settled: true, by: ["Frank Herbert"] });
    expect(lineOf(listsAsBefore(look(NOTE.replace("- Dune", "- [x] Dune")), before), "Dune")).toMatchObject({ ticked: true, done: true });
  });

  it("knows a guess that was said to be right from one that nobody looked at", () => {
    const text = "Books to read\n- Dune\n\nFinished 2023\n- Babel";
    const [, guessed] = look(text);
    expect(guessed).toMatchObject({ guessed: true, sort: { medium: "book" } });
    const films = look(text.replace("Books to read", "Films to see"));
    // It goes by the list before it, whatever that is now.
    expect(listsAsBefore(films, look(text))[1]).toMatchObject({ guessed: true, sort: FILMS });
    const said = say(look(text), "Finished 2023", (list) => ({ ...list, ...asSort(list, list.sort) }));
    expect(listsAsBefore(films, said)[1]).toMatchObject({ guessed: false, sort: { medium: "book" } });
  });

  it("goes by a new heading, and still keeps what was put right in the lines", () => {
    const before = correct(say(look(NOTE), "Stuff", (list) => ({ ...list, ...asSort(list, FILMS), name: "Best films" })), "Heat", { settled: true, by: ["Michael Mann"] });
    const [, dishes] = listsAsBefore(look(NOTE.replace("Stuff", "Shows to watch")), before);
    expect(dishes).toMatchObject({ heading: "Shows to watch", name: "Shows to watch", sort: { medium: "tv" } });
    expect(dishes?.items[0]).toMatchObject({ name: "Heat", by: ["Michael Mann"] });
  });

  it("tells two lines and two lists that are called the same apart", () => {
    const twice = "Books to read\n- Dune\n- Dune\n- Babel";
    expect(named(listsAsBefore(look(`${twice}\n- Emma`), correct(look(twice), "Dune", { out: true }, 1))[0])).toEqual(["Dune", "(Dune)", "Babel", "Emma"]);
    const lists = "Books\n- Dune\n\nBooks\n- Babel";
    const before = look(lists).map((list, at) => ({ ...list, skip: at === 1 }));
    expect(listsAsBefore(look(`${lists}\n- Emma`), before).map(({ skip }) => skip)).toEqual([false, true]);
  });

  it("does not take a list without a name for another one without a name", () => {
    const before = look("- Dune\n- Babel").map((list) => ({ ...list, ...asSort(list, FILMS), skip: true }));
    expect(listsAsBefore(look("- Dune\n- Emma"), before)[0]).toMatchObject({ sort: FILMS, skip: true });
    expect(listsAsBefore(look("- Kasama\n- Avec"), before)[0]).toMatchObject({ sort: null, skip: false });
  });

  it("changes nothing by itself, in any note", () => {
    for (const { about, text } of [...NOTES, ...MESSY]) expect(listsAsBefore(look(text), look(text)), about).toEqual(look(text));
  });
});
