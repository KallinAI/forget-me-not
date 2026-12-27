import { namedIn } from "@forget-me-not/schema";
import { describe, expect, it } from "vitest";
import { whereOf } from "../src/share/entries.ts";
import { waysToCall } from "../src/share/names.ts";

/**
 * Before a page is shared, it says whom your words name. One name too many is
 * soon read past, and one that is missed is on the internet.
 */

const person = (name: string, { aliases = [], ...data }: { aliases?: string[]; relationship?: string; public?: boolean } = {}) => ({ name, aliases, data });
const PEOPLE = [
  person("Uncle Ravi"),
  person("Grandma Jo"),
  person("Sam Rivera"),
  person("Dana Whitfield"),
  person("Jiyoung Park"),
  person("Margaret Hale"),
  person("Kit", { aliases: ["Katharina Moll"] }),
  person("Mom"),
  person("Priya", { relationship: "sister" }),
  person("Omar from work", { relationship: "friend" }),
  person("Bill"),
  person("Theo's Dad"),
  person("Octavia Butler", { public: true }),
];
const named = (text: string, people = PEOPLE) => namedIn(text, people.flatMap(waysToCall));

describe("whom the words of a page name", () => {
  it("finds the name behind an uncle, and a last name by itself", () => {
    expect(named("Ravi drove us down, Jo slept the whole way, and Mr. Rivera paid for lunch.")).toEqual(["Ravi", "Jo", "Rivera"]);
    expect(named("S. Rivera came by, and Whitfield too. Later we met Moll.")).toEqual(["Rivera", "Whitfield", "Moll"]);
    expect(named("Uncle Ravi, Grandma Jo and Dana Whitfield")).toEqual(["Uncle Ravi", "Grandma Jo", "Dana Whitfield"]);
  });

  it("finds them where something is theirs, with an apostrophe and without", () => {
    expect(named("Dana's friend wore Sam's hat")).toEqual(["Dana", "Sam"]);
    expect(named("Danas friend wore sams hat, and the Riveras laughed")).toEqual(["Danas", "sams", "Riveras"]);
    expect(named("At the Hales' and with the Molls")).toEqual(["Hales", "Molls"]);
    expect(named("A week with the Lopezes", [person("Ana Lopez")])).toEqual(["Lopezes"]);
  });

  it("finds family by any word for them", () => {
    expect(named("Grandmother told us about the farm")).toEqual(["Grandmother"]);
    expect(named("my mother cried, and mum's the word")).toEqual(["mother", "mum"]);
    expect(named("My sister drove, my little sister of all people")).toEqual(["My sister", "my little sister"]);
    // A friend can be any of them, and somebody else's father is not yours.
    expect(named("my friend and his father", [person("Omar", { relationship: "friend" }), person("Theo's Dad")])).toEqual([]);
  });

  it("finds them by what a name is short for, and by what it is long for", () => {
    expect(named("Maggie brought pie, and Peggy the plates")).toEqual(["Maggie", "Peggy"]);
    expect(named("William was late")).toEqual(["William"]);
  });

  it("does not find a word that is only that", () => {
    expect(named("We walked in the park until the bills came, and he will jot that down")).toEqual([]);
    expect(named("Ms. Park and Dr Park were late")).toEqual(["Ms. Park", "Dr Park"]);
    expect(named("Everyone from work came to the farm")).toEqual([]);
    expect(named("a van from the rental, la la la", [person("Ludwig van Dijk"), person("Marta La Rosa")])).toEqual([]);
    expect(named("Al cooked", [person("Al Green")])).toEqual(["Al"]);
  });

  it("has a place called after one of them say its town only", () => {
    const where = (name: string) => whereOf([{ name, data: { city: "Duluth" } }], PEOPLE.flatMap(waysToCall), false);
    expect(["Ravi's barn", "Rivera cabin", "Grandmother's farm", "Moll & Sons"].map(where)).toEqual(Array(4).fill("Duluth"));
    expect(["Park Point", "The old mill", "Octavia's Diner"].map(where)).toEqual(["Park Point, Duluth", "The old mill, Duluth", "Octavia's Diner, Duluth"]);
  });

  it("goes by the whole name of somebody everyone has heard of", () => {
    expect(named("Octavia made soup, and I read Octavia Butler")).toEqual(["Octavia Butler"]);
  });
});
