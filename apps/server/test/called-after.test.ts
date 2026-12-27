import type { ReadLink } from "@forget-me-not/schema";
import { describe, expect, it } from "vitest";
import { type Called, isCalledAfter } from "../src/assist/calledAfter.ts";
import { mentionParts } from "../src/assist/mentioned.ts";
import { homeOf } from "../src/assist/oldNoteRules.ts";
import type { Assistant } from "../src/assist/provider.ts";
import { isOnlyBought, pathsTaken, shopsVisited } from "../src/assist/shopsSaid.ts";
import { TRIAL_SHOPS, wrongInShops } from "../src/assist/shopTrial.ts";
import { spelledRight } from "../src/assist/wellKnown.ts";

const called = (name: string, ...aliases: string[]) => ({ name, aliases });
const people = (...names: string[]) => ({ people: names.map((name) => called(name)) });

describe("somebody whom only a shop or a dish is called after", () => {
  it.each<[name: string, told: string, there?: Called]>([
    // Shops and restaurants that most people know, however they are written.
    ["Joe", "Stopped at Trader Joe's for dumplings."],
    ["Trader Joe", "Stopped at Trader Joe's for dumplings."],
    ["Dave", "Dave's Hot Chicken for lunch. Too spicy for me."],
    ["Ben", "got ice cream at ben & jerrys w nell"],
    ["Jerry", "got ice cream at ben & jerrys w nell"],
    ["Denny", "Denny's at two in the morning with Casimir."],
    ["John", "Grabbed a sandwich at Jimmy John's."],
    ["Cane", "Raising Cane's is open at last."],
    ["Bob Evans", "Bob Evans for breakfast with Grandpa."],
    ["Ann Sather", "Pancakes at Ann Sather with Omar."],
    ["Jo-Ann", "Stopped by Ulta and Jo-Ann for yarn."],
    ["Barnes", "Read on the floor of Barnes & Noble for an hour."],
    // Any other that says what it is.
    ["Joe", "Rowed to the jetty, then dumplings at Joe's Diner."],
    ["Harold", "Took the bikes to Harold's Garage, they were done by noon."],
    ["Paco", "Tacos at Paco's Tacos."],
    ["Bettina", "Bought Ivo a kite at Bettina's Toys."],
    ["Wendeline", "Popped into Wendeline's Famous Bakery for rye."],
    ["Fenwick", "Dropped the lamp off at Fenwick & Sons."],
    ["Hollis", "Picked up the varnish at Hollis Locksmiths."],
    ["Gus", "Haircut at Gus's Barbershop."],
    ["Joe", "went to joes diner w priya"],
    ["Grandma", "Dinner at Grandma's Kitchen, the one by the pier."],
    // Buildings, streets and days.
    ["Abbott", "Three books from the Abbott Library."],
    ["Thibault", "Sledding at Thibault Field until our toes gave out."],
    ["Thibault Field", "Sledding at Thibault Field until our toes gave out."],
    ["Fenwick", "Watched the rowers from Fenwick Park."],
    ["Fenwick", "Ran past Nell on Fenwick Street."],
    ["Casimir", "Got the ankle checked at St. Casimir Hospital."],
    ["Lorcan Moll", "The choir met at the Lorcan Moll Center."],
    ["Vincent de Paul", "Volunteered at St. Vincent de Paul, sorted coats until noon."],
    ["Patrick", "St. Patrick's Day, the river was green."],
    ["Fenwick", "Drinks at the Fenwick with the rowers."],
    ["Fenwick", "Swam in the Fenwick pool until noon."],
    ["thibault", "went sledding at thibault field"],
    // What people eat, drink and wear.
    ["Tito", "Tito's and soda on the rooftop with Casimir."],
    ["Shirley Temple", "Shirley Temple for Bea, cider for me."],
    ["Arnold Palmer", "Arnold Palmer on the porch with Thea."],
    ["Annie", "Annie's mac and cheese again."],
    ["Levi", "Found my old Levi's in the shed."],
    ["Achilles", "My Achilles is sore again."],
    ["Omar", "An Omar for me and a cider for Bea.", { dishes: ["Omar"] }],
    // Where the entry or the log has it.
    ["Odile", "Dinner at Odile with Priya.", { places: ["Odile"] }],
    ["Ruth", "Coffee at Ruth's before the ferry.", { known: [called("Ruth's")] }],
    ["Joe", "Burgers at Joe's again.", { known: [called("Joe's Diner")] }],
    ["Joe", "burgers at joes again", { places: ["Joe's Diner"] }],
    ["Joe", "Lunch at Joe's Diner.", people("Joe")],
  ])("%s is nobody in “%s”", (name, told, there = {}) => expect(isCalledAfter(name, told, there)).toBe(true));

  it.each<[name: string, told: string, there?: Called]>([
    // Their home, or something else of theirs.
    ["Omar", "Mended the kite at Omar's cabin all afternoon.", { places: ["Omar's cabin"] }],
    ["Omar", "Board games at Omar's until midnight.", { places: ["Omar's"] }],
    ["Ruth", "Coffee at Ruth's before the ferry.", { places: ["Ruth's"] }],
    ["Dana", "Carried the couch up to Dana's apartment.", { places: ["Dana's apartment"] }],
    ["Dana", "carried the couch up to danas apartment", { places: ["Dana's apartment"] }],
    ["Harold", "Took the bikes to Harold's garage."],
    ["Omar", "Omar's Place was packed, he had asked the whole choir."],
    ["Theo", "Theo's school called about the kite."],
    ["Wendy", "Wendy's party went on until two."],
    ["Levi", "Levi's dog ate my sandal."],
    ["Marshall", "Board games at Marshall's until midnight."],
    ["Big Omar", "Dumplings at Big Omar's.", { places: ["Big Omar's"] }],
    // You know somebody who is called that, or they are named once more.
    ["Wendy", "Lunch at Wendy's.", people("Wendy")],
    ["Wendy", "Dinner at Omar and Wendy's."],
    ["Ruth", "Coffee at Ruth's.", { known: [called("Ruth's")], ...people("Ruth") }],
    ["Joe", "Worked on the raft with Joe, then dinner at Joe's Diner."],
    ["Nell", "Ran past Nell on Fenwick Street."],
    ["Thea", "Finished the pint of Ben & Jerry's Thea left.", { dishes: ["Ben & Jerry's"] }],
    // People who are called like a place.
    ["Jo-Ann", "Lunch with Jo-Ann."],
    ["Jo-Ann", "Jo-Ann called about the regatta."],
    ["Bob Evans", "Lunch with Bob Evans from the choir."],
    ["Bob Evans", "Bob Evans told us about the regatta."],
    ["Jiyoung Park", "Coffee with Jiyoung Park."],
    ["Jiyoung Park", "Ran into Jiyoung Park at the rink."],
    ["Arnold Palmer", "Watched a film about Arnold Palmer."],
    ["Shirley Temple", "Shirley Temple was only six in that movie."],
    ["T.J. Quillfeather", "Started listening to the T.J. Quillfeather audiobook on the ferry."],
    ["Mary Oliver", "Stayed in the Mary Oliver poems until the ferry came."],
    ["Fiona Apple", "Danced at the Fiona Apple concert with Omar."],
    ["Omar", "Omar brought cider.", { dishes: ["Cider"] }],
  ])("%s is somebody in “%s”", (name, told, there = {}) => expect(isCalledAfter(name, told, there)).toBe(false));
});

describe("whose home a place is", () => {
  const home = (place: string, ...known: string[]) => homeOf(place, { ...people(...known), places: [], tags: [] });

  it("is nobody's where a shop is called like somebody you know", () => {
    for (const place of ["Trader Joe's", "Joe's Diner", "Papa Joe's"]) expect(home(place, "Joe"), place).toEqual([]);
    for (const place of ["Papa John's", "Jimmy John's"]) expect(home(place, "John", "Jimmy"), place).toEqual([]);
    expect(home("Wendy's")).toEqual([]);
  });

  it("is theirs otherwise", () => {
    expect(home("Joe's", "Joe")).toEqual(["Joe"]);
    expect(home("Wendy's", "Wendy")).toEqual(["Wendy"]);
    expect(home("Big Omar's", "Omar")).toEqual(["Big Omar"]);
    expect(home("Dana Whitfield's", "Dana")).toEqual(["Dana Whitfield"]);
    expect(home("Dana's", "Dana Whitfield")).toEqual(["Dana"]);
    expect(home("Omar and Wendy's", "Omar", "Wendy")).toEqual(["Omar", "Wendy"]);
    expect(home("Mom's")).toEqual(["Mom"]);
    expect(home("Thea's place")).toEqual(["Thea"]);
  });
});

describe("what somebody only bought", () => {
  /** The words around a dish, as the rules for a note have them. */
  const bought = (dish: string, told: string, next = "") => {
    const at = told.toLowerCase().indexOf(dish.toLowerCase());
    return isOnlyBought({ before: told.slice(0, at), its: told.slice(at, at + dish.length), after: told.slice(at + dish.length), next });
  };

  it.each([
    ["dumplings", "Stopped at Trader Joe's for dumplings and tulips."],
    ["lemon", "Quick stop at Whole Foods for leeks and a lemon."],
    ["garlic", "went to aldi for lentils n garlic"],
    ["plums", "Sam's Club run: towels, diesel, a crate of plums."],
    ["honey", "Farmers market: leeks, plums, honey."],
    ["lentils", "Aldi: lentils, raisins, soap."],
    ["raisins", "Aldi with Thea for lentils and raisins."],
    ["dumplings", "Got dumplings and tulips at Trader Joe's with Thea."],
    ["cheese", "Picked up bread and cheese from the farmers market."],
    ["leeks", "Bought leeks and a lemon."],
    ["eggs", "Ran out of eggs, so no pancakes."],
    ["garlic", "Groceries: leeks, garlic, cider."],
    ["garlic", "went to aldi for garlic, saw wendeline in line"],
    ["plums", "Picked up plums for Thea and Omar."],
  ])("%s in “%s”", (dish, told) => expect(bought(dish, told)).toBe(true));

  it.each([
    ["dumplings", "Trader Joe's dumplings for dinner."],
    ["dumplings", "Got dumplings at Trader Joe's for dinner."],
    ["strawberries", "Bought strawberries at Aldi, ate half of them in the car."],
    ["strawberries", "Bought strawberries at Aldi.", "Ate half of them in the car."],
    ["dumplings", "Dumplings at Joe's Diner after the regatta."],
    ["eggs", "Got eggs and toast at Joe's Diner."],
    ["hot dog", "Got a hot dog at Sam's Club with Greta."],
    ["pretzel", "Stopped at Target for a pretzel, ate it in line."],
    ["tacos", "Went to Paco's Tacos for tacos."],
    ["lentils", "Nell made lentils."],
    ["leeks", "Leeks and garlic from the farmers market for lunch."],
  ])("%s was eaten in “%s” %s", (dish, told, next = "") => expect(bought(dish, told, next)).toBe(false));
});

describe("shops that somebody went to", () => {
  it.each([
    ["Stopped by Ulta and Jo-Ann for yarn.", ["Ulta", "Jo-Ann"]],
    ["Stopped by Home Depot and Menards, and came home with a ladder.", ["Home Depot", "Menards"]],
    ["Errands: Target, Aldi and Hollis Locksmiths.", ["Target", "Aldi", "Hollis Locksmiths"]],
    ["went to home depot n menards", ["Home Depot", "Menards"]],
    ["Ran to Kohl's, Marshalls, and then Macy's for one pair of boots.", ["Kohl's", "Marshalls", "Macy's"]],
    ["Hit Aldi and the Abbott Library before noon.", ["Aldi", "Abbott Library"]],
    // One by itself, where it says what was done there.
    ["Returned the boots at Marshalls and came home with a lamp.", ["Marshalls"]],
    ["Lunch with Thea, then we picked the lamp up at Target.", ["Target"]],
    ["Bought two ladders at Harold's Hardware.", ["Harold's Hardware"]],
  ])("%s", (told, names) => expect(shopsVisited(told).map(({ name }) => name)).toEqual(names));

  it.each([
    "Stopped by Home Depot with Omar and Thea.",
    "Went to Omar and Dana's for dinner.",
    "Walked past Target and Aldi on the way to the rink.",
    "Omar works at Target and Thea at Aldi.",
    "Went to Target and Aldi was closed.",
    "Lunch at Wendy's and then the ferry.",
    "The dentist is next to Aldi and Target now.",
    "Omar returned the boots at Marshalls.",
    "Bought the boots Omar saw at the pier. Lars works at Target.",
    "Returned the boots. Lunch at Wendy's.",
  ])("not in “%s”", (told) => expect(shopsVisited(told)).toEqual([]));
});

describe("paths that somebody took", () => {
  it.each([
    ["Biked around the Wexcombe Loop with Omar.", ["Wexcombe Loop"]],
    ["We did two miles on the Canal Path before breakfast.", ["Canal Path"]],
    ["Cold today! Skated along the Canal Path until my toes gave out.", ["Canal Path"]],
    ["First ride of the spring, all of it on the Lantern Trail.", ["Lantern Trail"]],
    ["Omar came by and we walked the Canal Path.", ["Canal Path"]],
    ["Did 3 laps around the Wexcombe Loop, the last one in fog.", ["Wexcombe Loop"]],
  ])("%s", (told, names) => expect(pathsTaken(told).map(({ name }) => name)).toEqual(names));

  it.each([
    "Omar walked the Canal Path.",
    "We should walk the Canal Path.",
    "We want to do a lap around the Wexcombe Loop, a mile on the Canal Path and then some.",
    "Ran the Lantern Trail Relay in the fog.",
    "Read about the Lantern Trail.",
    "Walked to work. The Lantern Trail is closed.",
    "We walked the Lantern Trail last summer.",
    "Walked past the sign for the Lantern Trail.",
    "Took a picture of the Harbor Bridge.",
  ])("not in “%s”", (told) => expect(pathsTaken(told)).toEqual([]));
});

it("writes a shop the way it writes itself", () => {
  expect(["chilis", "Arbys", "ben and jerrys", "TJ Maxx", "marshalls", "whole foods"].map(spelledRight)).toEqual(["Chili's", "Arby's", "Ben & Jerry's", "T.J. Maxx", "Marshalls", "Whole Foods"]);
  expect(["Hollis Locksmiths", "Chili", "Ben", "Dr Pepper"].map(spelledRight)).toEqual([null, null, null, null]);
});

describe("everybody in the notes about shops", () => {
  /** What a careless model takes for somebody: whatever sounds like a name, wherever it stands. */
  const NAMES =
    "Ann Sather|Arnold Palmer|Bob Evans|Jo-Ann|Lou Malnati|Lorcan Moll|Thibault Field|Fenwick Park|Tim Hortons|St\\. Olaf|Vincent de Paul|Trader Joe|Papa John|Jimmy John|Raising Cane|\\p{Lu}\\p{Ll}+(?=['’]s)|Priya|Omar|Joe|Nell|Ruth|Hollis|Gus|Noor|Harold|Theodora|Paco|Thea|Sam|Fenwick|Mom|Dad|Leo|Orla|Bea|Wendeline|Barnaby|Elin|Casimir|Odile|Abbott|Klara|Ivo|Bettina|Nadine|Renske|Greta|Grandpa|Dana|Wendy|Barnes|Dave|Ben|Jerry|Denny|Aldi|Kohl|Macy|Applebee|Lawson";
  const careless: Assistant = {
    provider: "test",
    model: "careless",
    async extract({ shape, text }) {
      const [, note = ""] = /<note>\n([\s\S]*)\n<\/note>/.exec(text) ?? [];
      const names = [...note.matchAll(new RegExp(`(?<![\\p{L}'’])(?:${NAMES})(?!\\p{L})`, "gu"))].map(([name]) => name);
      const [, listed = ""] = /<names>\n([\s\S]*)\n<\/names>/.exec(text) ?? [];
      const value = shape === "names" ? { names: [...new Set(names)] } : { people: listed.split("\n").map((name, at) => ({ number: at + 1, words: name, is: "someone they know" })) };
      return { value, model: null, usage: null };
    },
  };

  it.each(TRIAL_SHOPS.map((trial) => [trial.text, trial] as const))("%s", async (text, trial) => {
    const links = trial.right
      .filter((line) => !/^\??mentioned /.test(line))
      .map((line): ReadLink => {
        const [, role = "at", name = ""] = /^\??(\p{L}+) ([^:]+?)(?: :\S+)?$/u.exec(line) ?? [];
        return { role: role as ReadLink["role"], kind: role === "with" ? "person" : role === "at" ? "place" : role === "ate" || role === "drank" ? "dish" : "work", name, medium: null, detail: {} };
      });
    const part = { words: text, links };
    await mentionParts(careless, text, [part], { people: [] });
    expect(wrongInShops(part.links, trial).wrong.filter((line) => line.startsWith("made up: mentioned"))).toEqual([]);
  });
});
