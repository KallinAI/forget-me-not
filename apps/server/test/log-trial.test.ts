import type { AnswerDTO, EntryDTO, TagValueDTO } from "@forget-me-not/schema";
import { describe, expect, it } from "vitest";
import { heldAgainst, linesOf, type RightNote, searchesFor, wrongAnswer, wrongFound } from "../src/assist/logTrial.ts";

/** How somebody's own notes are held against what they should come to (cli/try-log.ts), shown on made-up ones. */

type Entry = Pick<EntryDTO, "id" | "sources" | "links" | "tags" | "tagValues">;

interface Made {
  id?: string;
  notes?: string[];
  links?: [role: string, name: string, detail?: Record<string, unknown>][];
  tags?: string[];
  /** What a tag says more about, "To: Tessa", for each of the things with it. */
  says?: [tag: string, ...sets: string[][]][];
}

const entry = ({ id = "e1", notes = [], links = [], tags = [], says = [] }: Made): Entry => ({
  id,
  sources: { notes: notes.map((note) => ({ id: note })) } as EntryDTO["sources"],
  links: links.map(([role, name, detail = {}]) => ({ role, thing: { id: name, kind: "person", name }, detail })) as EntryDTO["links"],
  tags,
  tagValues: says.flatMap(([tag, ...sets]) =>
    sets.flatMap((lines, set) =>
      lines.map((line): TagValueDTO => {
        const [name = "", words = ""] = line.split(": ");
        return { tag, detailId: name, name, kind: "words", thing: null, words, set };
      }),
    ),
  ),
});
const held = (made: Made | Made[], lines: string[], more: Partial<RightNote> = {}, yours: string[] = []) => heldAgainst([made].flat().map(entry), { note: "1a2b", lines, ...more }, yours);

const PARTY: Made = {
  links: [["with", "Tessa", { medium: "in_person" }], ["read", "The Tin Drum", { reaction: "liked", from: "photos" }]],
  tags: ["party", "gift"],
  says: [["gift", ["What it is: a kite", "From: me", "To: Ronan"], ["What it is: Boggle", "What it is: Qwirkle", "To: Odette"]]],
};

describe("what an entry has on it", () => {
  it("is a line for each person, title and tag, and one for each thing with a tag", () => {
    expect(linesOf(entry(PARTY))).toEqual([
      "with Tessa [in_person]",
      "read The Tin Drum [liked]",
      "#party",
      "#gift [What it is: a kite; From: me; To: Ronan]",
      "#gift [What it is: Boggle; To: Odette]",
      "#gift [What it is: Qwirkle; To: Odette]",
    ]);
  });
});

describe("holding it against what is right", () => {
  it("says what is missing and what is one too many", () => {
    expect(held(PARTY, ["with Tessa", "read The Tin Drum [liked]", "#party", "#gift [What it is: kite; To: Ronan]", "#gift [What it is: Boggle]", "#gift [What it is: Qwirkle]"])).toEqual({ missed: [], extra: [], facts: 6, found: 6 });
    expect(held(PARTY, ["with Tessa", "with Ronan", "#party", "#gift"])).toEqual({ missed: ["with Ronan"], extra: ["read The Tin Drum [liked]"], facts: 4, found: 3 });
  });

  it("says so when it is there and says something else", () => {
    const { missed, extra } = held(PARTY, ["with Tessa [call]", "read The Tin Drum [disliked]", "#party", "#gift"]);
    expect(missed).toEqual(["with Tessa [call], but it says with Tessa [in_person]", "read The Tin Drum [disliked], but it says read The Tin Drum [liked]"]);
    expect(extra).toEqual([]);
  });

  it("lets some of it be there or not, and one of several be enough", () => {
    expect(held(PARTY, ["?with Tessa", "?with Ronan", "read The Tin Drum | read Bel Canto", "#gift", "#party | #holiday"])).toMatchObject({ missed: [], extra: [], facts: 3 });
    expect(held({ links: [["with", "Tessa"]] }, ["with Ronan | with Odette", "?with Tessa"]).missed).toEqual(["with Ronan | with Odette"]);
  });

  it("does not count what somebody put there themselves, and counts the entries where that matters", () => {
    expect(held({ tags: ["party", "lake"] }, ["#party"], {}, ["Lake"]).extra).toEqual([]);
    expect(held({ tags: ["party", "lake"] }, ["#party"]).extra).toEqual(["#lake"]);
    expect(held([{ tags: ["party"] }, { id: "e2" }], ["#party"], { entries: 1 })).toEqual({ missed: ["1 entry, but it is 2"], extra: [], facts: 2, found: 1 });
  });
});

describe("holding what was found against what should be", () => {
  const found = [entry({ id: "e1f0", notes: ["1a2b77", "9c9c11"] }), entry({ id: "77aa" })] as EntryDTO[];

  it("knows an entry by its own id and by those of its notes", () => {
    expect(wrongFound(found, { finds: ["1A2B", "77aa"] })).toEqual([]);
    expect(wrongFound(found, { finds: ["5555"], not: ["9c9c"] })).toEqual(["does not find 5555", "finds 9c9c, which does not belong there"]);
  });

  it("looks for every name, tag and detail on a note, once each", () => {
    const right = { notes: [{ note: "1a2b", lines: ["with Tessa [call]", "?with Ronan", "#gift [To: Odette]"] }, { note: "77aa", lines: ["with Tessa", "read Emma | read Rebecca"] }] };
    expect(searchesFor(right)).toEqual([{ for: "Tessa", finds: ["1a2b", "77aa"] }, { tag: "gift", finds: ["1a2b"] }, { for: "odette", finds: ["1a2b"] }]);
  });

  it("says what is wrong with an answer: what comes first, whom it names and what it says in short", () => {
    const answer = { entries: found, things: [{ name: "Tessa" }, { name: "Ronan" }], inShort: { type: "when", date: "2025-06-04" } } as unknown as AnswerDTO;
    expect(wrongAnswer(answer, { ask: "?", first: "1a2b", things: ["Tessa"], short: { type: "when", date: "2025-06-04" } })).toEqual([]);
    expect(wrongAnswer(answer, { ask: "?", first: "77aa", things: ["Ronan"], short: { date: "2025-06-05" } })).toEqual([
      "77aa is not the first",
      "names Tessa, Ronan, and not Ronan",
      'says {"type":"when","date":"2025-06-04"}, and not {"date":"2025-06-05"}',
    ]);
  });
});
