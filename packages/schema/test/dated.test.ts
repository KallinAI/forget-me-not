import { describe, expect, it } from "vitest";
import { asSort, inYear, readPasted, splitDated, tagOfTitle } from "../src/index.ts";
import { DATED } from "./dated-notes.ts";

describe("notes that say when", () => {
  it.each(DATED.map((note) => [note.about, note] as const))("takes apart %s", (_, { text, right, lists, aside, tag }) => {
    const { dated, rest, alone } = splitDated(text);
    expect(dated.map((piece) => [`${piece.date}${piece.guessed ? "?" : ""}`, piece.text])).toEqual(right);
    const left = readPasted(rest, alone).map((list) => (list.sort ? list : asSort(list, { kind: "work", medium: "book" })));
    const named = left.map((list): [string, string[]] => [list.name, list.items.filter(({ out }) => !out).map(({ name }) => name)]);
    expect(Object.fromEntries(named.filter(([, items]) => items.length > 0))).toEqual(lists ?? {});
    expect(left.flatMap(({ items }) => items.filter(({ out }) => out).map((item) => item.text))).toEqual(aside ?? []);
    if (tag !== undefined) expect([...new Set(dated.map(({ under }) => tagOfTitle(under)))]).toEqual([tag]);
  });

  it("knows the line each piece is on, also behind a list", () => {
    const { dated, rest } = splitDated("Books to read\n- Dune\n\n5/12/19 dinner with Sam\n5/13/19 lunch with Priya");
    expect(dated.map(({ line }) => line)).toEqual([4, 5]);
    expect(rest.split("\n")).toEqual(["Books to read", "- Dune", "", "", ""]);
  });

  it("takes no title from a line that says what happened", () => {
    const under = (text: string) => splitDated(text).dated.at(-1)?.under;
    expect(under("2016 Moved to Chicago\n\n4/2/2019 - lunch with Sam")).toBeNull();
    expect(under("called Grandma\n\n4/2/2019 - lunch with Sam")).toBeNull();
  });

  it("knows a title that says nothing about its days", () => {
    const nothing = ["Journal", "My notes 2018 to 2019", "JOURNAL 2018-2019 (from the old phone)", "Everything I wrote down on the old phone", "=== Diary ===", "Food diary", "What happened in 2019", "January 2019", "Summer 2019", "2019", ""];
    expect(nothing.map(tagOfTitle)).toEqual(nothing.map(() => null));
    const something = ["Japan trip 2018", "Food 2019", "The year we moved to Chicago", "Notes from Lisbon", "Summer Getaway '23", "Christmas 2018"];
    expect(something.map(tagOfTitle)).toEqual(something.map((title) => title.toLowerCase()));
    // A comma parts tags where they are typed.
    expect(tagOfTitle("Winter in Lisbon, 2023")).toBe("winter in lisbon 2023");
  });

  it("goes on from the year you give the first of them", () => {
    const days = (text: string, year: number) => inYear(splitDated(text).dated, year).map(({ date }) => date);
    expect(days("11/20 - dinner with Sam\n12/25 - lunch at Dana's\n1/3 - saw Dune with Ben", 2019)).toEqual(["2019-11-20", "2019-12-25", "2020-01-03"]);
    expect(days("1/3 - saw Dune with Ben\n12/25 - lunch at Dana's\n11/20 - dinner with Sam", 2020)).toEqual(["2020-01-03", "2019-12-25", "2019-11-20"]);
  });
});
