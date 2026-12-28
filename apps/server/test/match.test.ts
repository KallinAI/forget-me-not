import type { ThingKind } from "@forget-me-not/schema";
import { describe, expect, it } from "vitest";
import { isInitialsOf, nearlyCalled, resolveName } from "../src/assist/match.ts";
import { isCloseFamily, livesWithYou } from "../src/assist/relations.ts";
import type { NamedThing } from "../src/things.ts";

/** Which thing of the log a name means. Nothing here needs a database or a model. */

const thing = (id: string, kind: ThingKind, name: string, aliases: string[] = [], placeId: string | null = null): NamedThing => ({ id, kind, name, aliases, placeId });
const mine = [
  thing("dana", "person", "Dana Whitfield"),
  thing("sam-o", "person", "Sam Okafor"),
  thing("sam-r", "person", "Sam Reyes"),
  thing("grandma", "person", "Josephine Marsh", ["Grandma"]),
  thing("margaret", "person", "Margaret Sands"),
  thing("mike", "person", "Mike Torres"),
  thing("lars", "person", "Lars Holm"),
  thing("joes", "place", "Joe's Diner"),
  thing("rib", "dish", "Short rib", [], "joes"),
];
const person = (name: string) => ({ kind: "person" as const, name, placeId: null });
const ids = (found: readonly NamedThing[]) => found.map(({ id }) => id);

describe("a name", () => {
  it.each([
    ["Dana", "dana"],
    ["grandma", "grandma"],
    ["Sam Okafor", "sam-o"],
  ])("%s is somebody in the log", (name, id) => {
    expect(resolveName(mine, person(name), undefined)).toMatchObject({ type: "known", thing: { id } });
  });

  it("that fits two has to be asked, until it was answered", () => {
    const asked = resolveName(mine, person("Sam"), undefined);
    expect(asked.type === "unsure" && ids(asked.candidates)).toEqual(["sam-o", "sam-r"]);
    expect(resolveName(mine, person("Sam"), "sam-r")).toMatchObject({ type: "known", thing: { id: "sam-r" } });
    expect(resolveName(mine, person("Sam"), "new")).toEqual({ type: "new", sameNameOk: true });
  });

  it("that nobody goes by is somebody new", () => {
    expect(resolveName(mine, person("Priya"), undefined)).toMatchObject({ type: "new" });
  });
});

describe("a title", () => {
  const work = (name: string) => ({ kind: "work" as const, name, placeId: null });
  const shelf = [thing("club", "work", "The Thursday Murder Club"), thing("heat", "work", "Heat"), thing("bfg", "place", "Big Fish Grill")];

  it("may be said by its first letters", () => {
    for (const short of ["TTMC", "TMC", "ttmc", "Ttmc", "T.T.M.C.", "TtMC"]) expect(resolveName(shelf, work(short), undefined), short).toMatchObject({ type: "known", thing: { id: "club" } });
    // The log may have the short one.
    expect(resolveName([thing("short", "work", "FNKC")], work("The Friday Night Knitting Club"), undefined)).toMatchObject({ type: "known", thing: { id: "short" } });
    // Of two that could be meant neither is.
    expect(resolveName([...shelf, thing("other", "work", "The Tuesday Mahjong Circle")], work("TTMC"), undefined)).toMatchObject({ type: "unsure" });
  });

  it("is on either side of a colon", () => {
    expect(isInitialsOf("TSO", "The Second Oar: A Life on the Canal")).toBe(true);
    expect(isInitialsOf("ALOTC", "The Second Oar: A Life on the Canal")).toBe(true);
    expect(isInitialsOf("LOTC", "The Second Oar (A Life on the Canal)")).toBe(true);
    expect(isInitialsOf("TSOALOTC", "The Second Oar - A Life on the Canal")).toBe(true);
  });

  it("is never a word that only happens to have those letters, nor two letters", () => {
    expect(isInitialsOf("Heat", "How Everyone Ate Tomatoes")).toBe(false);
    expect(isInitialsOf("heat", "How Everyone Ate Tomatoes")).toBe(false);
    expect(isInitialsOf("HEAT", "How Everyone Ate Tomatoes")).toBe(true);
    expect(isInitialsOf("PH", "Puppet Hour")).toBe(false);
    expect(isInitialsOf("TTM", "The Thursday Murder Club")).toBe(false);
    // Only titles are said like that.
    expect(resolveName(shelf, { kind: "place", name: "BFG", placeId: null }, undefined)).toMatchObject({ type: "new" });
  });
});

describe("a whole name", () => {
  const lars = (isClose: boolean, name = "Lars", aliases: string[] = []) => [{ ...thing("lars", "person", name, aliases), ...(isClose ? { isClose } : {}) }];
  it("is somebody else than a brother of whom the log has no last name", () => {
    expect(resolveName(lars(true), person("Lars Holm"), undefined)).toMatchObject({ type: "new" });
    expect(resolveName(lars(true), person("Lars"), undefined)).toMatchObject({ type: "known", thing: { id: "lars" } });
    // Of a friend it may well be the last name.
    expect(resolveName(lars(false), person("Lars Holm"), undefined)).toMatchObject({ type: "known", thing: { id: "lars" } });
    // A brother with a last name in the log is known by it.
    expect(resolveName(lars(true, "Lars", ["Lars Holm"]), person("Lars Holm"), undefined)).toMatchObject({ type: "known", thing: { id: "lars" } });
    expect(resolveName(lars(true, "Lars Holm"), person("Lars"), undefined)).toMatchObject({ type: "known", thing: { id: "lars" } });
    // And there may be more to what a family calls somebody.
    expect(resolveName(lars(true, "Grandma"), person("Grandma Jo"), undefined)).toMatchObject({ type: "known", thing: { id: "lars" } });
  });

  it("says who is as good as family, and whom you live with", () => {
    for (const one of ["brother", "my sister", "my little brother", "my stepbrother, and Omar's barber", "mother-in-law", "stepdad", "wife", "my wife's sister", "twin"]) expect(isCloseFamily(one), one).toBe(true);
    for (const one of ["friend", "my friend's sister", "Omar's brother", "Omar's barber", "cousin", "brother of a friend", "business partner", "coworker", "", null]) expect(isCloseFamily(one), String(one)).toBe(false);
    expect(isCloseFamily("Dana's brother", ["Dana", "Dana Whitfield"])).toBe(true);
    for (const one of ["wife", "my husband", "partner", "fiancé", "my roommate", "wife, and my best friend"]) expect(livesWithYou(one), one).toBe(true);
    for (const one of ["ex-wife", "business partner", "old roommate", "Omar's wife", "girlfriend of a friend", "roommate from college", "mom", null]) expect(livesWithYou(one), String(one)).toBe(false);
  });
});

describe("a name that is nearly one in the log", () => {
  it.each([
    [person("Danna"), ["dana"]],
    [person("Sam Okafer"), ["sam-o"]],
    // Two letters the wrong way round are one slip.
    [person("Dnaa"), ["dana"]],
    [person("Sam Okafro"), ["sam-o"]],
    [person("Sam Reyse"), ["sam-r"]],
    [person("Miek"), ["mike"]],
    // Or Dan is somebody else. It is asked once, and known from then on.
    [person("Dan"), ["dana"]],
    [person("Mags"), ["margaret"]],
    [person("Maggie Sands"), ["margaret"]],
    [person("Mags Torres"), []],
    // You call your friends what you call them: whoever is Mike to you is no Michael the next day.
    [person("Michael"), []],
    [{ kind: "place" as const, name: "Joes Dinner", placeId: null }, ["joes"]],
    [{ kind: "dish" as const, name: "Short ribs", placeId: "joes" }, ["rib"]],
    // Somebody else altogether, or something of another place.
    [person("Danielle"), []],
    // Nobody types one letter too many that makes another name of it.
    [person("Larsa"), []],
    [person("Lasr"), ["lars"]],
    [person("Larss"), ["lars"]],
    [person("Dana Whitfield Junior"), []],
    [{ kind: "dish" as const, name: "Short ribs", placeId: "elsewhere" }, []],
    [person(""), []],
  ])("%o", (want, expected) => {
    expect(ids(nearlyCalled(mine, want))).toEqual(expected);
  });
});
