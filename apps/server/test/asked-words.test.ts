import { randomUUID } from "node:crypto";
import type { AnswerDTO, AskedReading, EntryDTO, EntrySave, FromTag, InShort } from "@forget-me-not/schema";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { askedBeside, askedFor, asksWhen, checkTells, closest, type EntryTold, hasIt, isSettled, leftOver, partAsked, quoteOf, tellsRequest, wasThatDay, whichTell } from "../src/assist/askedWords.ts";
import { type Assistant, AssistantProblem, type AssistantRequest } from "../src/assist/provider.ts";
import type { Asked } from "../src/assist/question.ts";
import { readInWords, TOLD, TRIAL_IN_WORDS, wrongInWords } from "../src/assist/wordsTrial.ts";
import { createUser } from "../src/users.ts";
import { createTestContext, type TestContext } from "./helpers.ts";

const BLANK: AskedReading = { want: "list", show: "entries", did: "anything", names: [], workMedium: null, reaction: null, progress: null, from: null, to: null, words: [] };
const read = (some: Partial<Asked> = {}): Asked => ({ ...BLANK, unknown: [], best: false, how: false, exercise: false, underWay: false, ofPerson: null, holiday: null, ahead: null, lists: null, ...some });
const told = (text: string, date = "2026-07-18", id = "1"): EntryTold => ({ id, date, text });

describe("which questions are for the words of entries", () => {
  const answer = (inShort: InShort, more: Partial<AnswerDTO> = {}): AnswerDTO => ({ inShort, asked: { ...BLANK, names: [], words: [], best: false }, entries: [{} as EntryDTO], total: 1, things: [], thingTotal: 0, ...more });
  const day: InShort = { type: "when", date: "2026-07-18" };

  it("looks for what a question is about, and a holiday as one thing", () => {
    expect(askedFor("How much did we pay for the glaze?")).toEqual(["pay", "glaze"]);
    expect(askedFor("What did the landlord say about the heating last week?")).toEqual(["landlord", "heating"]);
    expect(askedFor("Where did we go for New Year's Eve in 2024?")).toEqual(["New Year's Eve", "2024"]);
    // Nearly every entry has one of these.
    expect(askedFor("What did I get done?")).toEqual([]);
    expect(askedFor("When did I last see Priya about the ferry?")).toEqual(["priya", "ferry"]);
    // "May" is a month here, and none there.
    expect(askedFor("What did we cook in May?")).toEqual(["cook"]);
    expect(askedFor("Who said that we may borrow the tent?")).toEqual(["may", "borrow", "tent"]);
    // A day that is still ahead is looked for by its date, whatever an entry calls it. A year may well stand there as it is.
    expect(askedFor("What do we have planned for Thursday?")).toEqual([]);
    expect(askedFor("Who is bringing the raft next weekend?")).toEqual(["bringing", "raft"]);
    expect(askedFor("How many beehives do we want in 2027?")).toEqual(["beehives", "2027"]);
    // With a day beside it, a calendar is only where that would stand.
    const friday = { from: "2026-12-25", to: "2026-12-25" };
    for (const question of ["What's on my calendar for Friday?", "What's left to do on Friday?"]) expect([question, askedBeside(question, friday)]).toEqual([question, []]);
    expect(askedBeside("When is my calendar coming?", { from: "2026-12-22", to: null })).toEqual(["calendar"]);
    // Several words can be one thing.
    expect(askedFor("Who carried the washing machine up on New Year's Eve?")).toEqual(["washing machine", "New Year's Eve", "carried"]);
    expect(askedFor("What did we do on Thursday?")).toEqual([]);
    // It is not about winning, nor about somebody called Don.
    expect(askedFor("Why won't the kiln heat up, and why don’t we sell it?")).toEqual(["kiln", "heat", "sell"]);
    expect(askedFor("Who paid $1,250.50 to J. K. Moll at 7 p.m.?")).toEqual(["paid", "1250.50", "j.k", "moll", "7"]);
  });

  it("knows a thing by any of its names", () => {
    const refrigerator = "The refrigerator gave up in the heat.";
    for (const asked of ["fridge", "fridges", "refrigerators", "heat"]) expect([asked, hasIt(refrigerator, asked)]).toEqual([asked, true]);
    for (const [text, asked] of [["Two washers!", "washing machine"], ["Both washing machines wobble.", "washer"], ["Swam to the pier.", "swim"], ["A present from Orla", "gifts"], ["Dr. Moll was on time", "doctor"]] as const) expect([asked, hasIt(text, asked)]).toEqual([asked, true]);
    for (const [text, asked] of [["Lunch/dinner with Orla", "dinner"], ["A book by J.K. Moll", "jk"], ["A book by JK Moll", "j.k"], ["6.50 for the bus", "6.50"], ["I can’t swim", "cant"], ["The T.V. is dusty", "television"], ["Our tv is dusty", "t.v"]] as const) expect([asked, hasIt(text, asked)]).toEqual([asked, true]);
    // Half a name, and what only sounds like it.
    for (const [text, asked] of [["The bread machine is loud", "washing machine"], ["Just kidding", "children"], ["Our presentation is on Friday", "gifts"], ["Even the drill broke", "evening"], ["I am so tired", "tires"], ["50 for the bus", "6.50"], ["They drove with us", "u.s"], ["Vitamin C again", "A/C"]] as const) expect([asked, hasIt(text, asked)]).toEqual([asked, false]);
  });

  it("knows what a reading made nothing of", () => {
    expect(leftOver("When did I last wash the boat?", read({ words: ["boat"] }))).toEqual(["wash"]);
    expect(leftOver("When did I last wash the boat?", read({ words: ["wash", "boat"] }))).toEqual([]);
    expect(leftOver("Which movies did I watch with Priya in May?", read({ did: "watched", show: "works", workMedium: "movie", names: [{ name: "priya", kind: "person" }] }))).toEqual([]);
    expect(leftOver("Did I like the paella?", read({ did: "had", how: true, names: [{ name: "paella", kind: "dish" }] }))).toEqual([]);
    expect(leftOver("What did we do on Thanksgiving?", read())).toEqual([]);
    expect(leftOver("What did Priya give me?", read({ names: [{ name: "priya", kind: "person" }] }))).toEqual(["give"]);
    expect(leftOver("When was the last time I went for a run?", read({ did: "went", exercise: true, words: ["run"] }))).toEqual([]);
  });

  it("leaves what the log knows for sure as it is", () => {
    const priya = { names: [{ name: "priya", kind: "person" as const }] };
    expect(isSettled("When did I last see Priya?", read({ ...priya, want: "last", did: "saw" }), answer(day))).toBe(true);
    expect(isSettled("What did I do yesterday?", read({ from: "2026-12-21", to: "2026-12-21" }), answer({ type: "found" }))).toBe(true);
    expect(isSettled("How often did I row this year?", read({ want: "count", words: ["row"] }), answer({ type: "count", count: 4 }))).toBe(true);
    expect(isSettled("When was my last run?", read({ want: "last", exercise: true, words: ["run"] }), answer(day))).toBe(true);
    expect(isSettled("Who is Priya?", read({ ...priya, ofPerson: "who" }), answer({ type: "found" }, { who: { after: "who", relationship: null, notes: null, birthday: null } }))).toBe(true);
    expect(isSettled("How was the paella?", read({ did: "had", how: true, names: [{ name: "paella", kind: "dish" }] }), answer({ type: "how", reaction: "liked" }))).toBe(true);
  });

  it("looks closer where only words were found, or not all of the question was used", () => {
    // It may only have been spoken of.
    expect(isSettled("When did I last go swimming?", read({ want: "last", did: "went", words: ["swimming"] }), answer(day))).toBe(false);
    expect(isSettled("When did I last wash the boat?", read({ want: "last", words: ["boat"] }), answer(day))).toBe(false);
    expect(isSettled("How much was the glaze?", read({ words: ["glaze"] }), answer({ type: "found" }))).toBe(false);
    expect(isSettled("Why was the ferry late?", read({ want: "count", words: ["ferry", "late"] }), answer({ type: "count", count: 1 }))).toBe(false);
    expect(isSettled("How many dumplings did we make?", read({ want: "count", words: ["dumplings", "make"] }), answer({ type: "count", count: 1 }))).toBe(false);
    expect(isSettled("When did I last see Uncle Bob?", read({ want: "last", did: "saw", unknown: ["uncle bob"], words: ["uncle", "bob"] }), answer({ type: "found" }))).toBe(false);
    expect(isSettled("When did we row to the island?", read({ want: "last" }), answer({ type: "nothing" }, { entries: [], total: 0 }))).toBe(false);
    // Not whether you liked it, but what about it.
    const circe = { did: "read" as const, names: [{ name: "circe", kind: "work" as const }] };
    for (const question of ["What did I like about Circe?", "what didnt i like about circe", "What did Priya love about Circe?", "What do I hate about Circe?"])
      expect(isSettled(question, read({ ...circe, how: true }), answer({ type: "how", reaction: "liked" })), question).toBe(false);
    expect(isSettled("What did I think of Circe?", read({ ...circe, how: true }), answer({ type: "how", reaction: "liked" }))).toBe(true);
  });

  it("takes the word of a tag only for all that was asked", () => {
    const fromTag = (more: Partial<FromTag>): Partial<AnswerDTO> => ({
      fromTag: { tag: "car", after: "when", wanted: null, only: "last", details: [], known: [], besides: [], unsaid: [], found: [], total: 1, lines: 1, ...more },
    });
    const car = read({ want: "last", words: ["wash", "car"] });
    expect(isSettled("When did I last wash the car?", car, answer(day, fromTag({})))).toBe(false);
    expect(isSettled("When was the last oil change?", read({ want: "last", words: ["oil", "change"] }), answer(day, fromTag({ known: [{ detail: "What was done", said: "oil change" }] })))).toBe(true);
    const cost = { position: 0, id: "1", name: "Cost", words: "$60", thing: null, set: 0, tag: "car" };
    const found = [{ id: "1", date: "2026-07-18", title: "Oil change", body: null, says: "Oil change", values: [cost] }] as unknown as FromTag["found"];
    expect(isSettled("How much was the oil change?", read({ words: ["oil", "change"] }), answer({ type: "found" }, fromTag({ after: "what", wanted: "Cost", known: [{ detail: "What was done", said: "oil change" }], found })))).toBe(true);
    const gifts = fromTag({ tag: "gift", after: "count", known: [{ detail: "To", said: "me" }] });
    expect(isSettled("How many presents did I get this month?", read({ want: "count", words: ["presents"], from: "2026-12-01", to: "2026-12-22" }), answer({ type: "count", count: 2 }, gifts))).toBe(true);
    // Whatever is there of a tag so far, it is no answer for next year. For next Friday it may be one.
    const oil = { want: "list", words: ["oil", "change"] } as const;
    const nextYear = { from: "2027-01-01", to: "2027-12-31" };
    const change = answer({ type: "found" }, fromTag({ after: "what", wanted: "Cost", known: [{ detail: "What was done", said: "oil change" }], found }));
    expect(isSettled("How much do we want to pay for the oil change next year?", read({ ...oil, words: [...oil.words], ahead: nextYear }), change)).toBe(false);
    expect(isSettled("Which presents do we get next year?", read({ words: ["presents"], ahead: nextYear }), answer({ type: "found" }, fromTag({ tag: "gift", after: "all" })))).toBe(false);
    expect(isSettled("Which presents do we get on Friday?", read({ words: ["presents"], ahead: { from: "2026-12-25", to: "2026-12-25" } }), answer({ type: "found" }, fromTag({ tag: "gift", after: "all" })))).toBe(true);
    // It has the tag, and nobody filled in what it cost. The words may say it.
    expect(isSettled("How much was the oil change?", read({ words: ["oil", "change"] }), answer({ type: "found" }, fromTag({ after: "what", wanted: "Cost", known: [{ detail: "What was done", said: "oil change" }] })))).toBe(false);
  });
});

describe("which entries are read", () => {
  const of = (...ids: string[]) => new Set(ids);
  const days = ["a", "b", "c", "d"].map((id, at) => ({ id, date: `2026-0${at + 1}-01` }));

  it("goes by the words that few entries have", () => {
    // All of them say "boat", and one says "varnish".
    expect(closest(days, [of("a", "b", "c", "d"), of("b")], 100).map(({ id }) => id)[0]).toBe("b");
    expect(closest(days, [of("a", "b"), of("b", "c")], 100).map(({ id }) => id)).toEqual(["b", "c", "a"]);
  });

  it("puts the latest first, or the earliest, and what has no date last", () => {
    const some = [...days, { id: "e", date: "unknown" }];
    const all = [of("a", "b", "c", "d", "e")];
    expect(closest(some, all, 100).map(({ id }) => id)).toEqual(["d", "c", "b", "a", "e"]);
    expect(closest(some, all, 100, { earliest: true }).map(({ id }) => id)).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("leaves out what has nothing of it, but for a few days that are asked about", () => {
    expect(closest(days, [of("a")], 100).map(({ id }) => id)).toEqual(["a"]);
    expect(closest(days, [of("a")], 100, { anyway: true }).map(({ id }) => id)).toEqual(["a", "d", "c", "b"]);
    const many = Array.from({ length: 30 }, (_, at) => ({ id: String(at), date: "2026-01-01" }));
    expect(closest(many, [new Set(many.map(({ id }) => id))], 100)).toHaveLength(8);
  });

  it("shows a long entry whole where there is room, and otherwise what is around the words", () => {
    const filler = Array.from({ length: 120 }, (_, at) => `Row number ${at} of the fence is up.`).join(" ");
    const long = `${filler} The varnish took three coats. It was worth it. ${filler}`;
    expect(tellsRequest("How many coats did the varnish take?", ["coats", "varnish"], [told(long)]).text).toContain("Row number 119 of the fence is up. The varnish took three coats.");
    // What speaks of the days that are asked about counts as well, whether or not it has a word of the question.
    const quiz = { ...told(`${filler} The quiz is on Friday. ${filler}`), speaksOf: { days: "Friday, December 25, 2026", sentences: ["The quiz is on Friday."] } };
    const several = tellsRequest("What do I have to bring?", ["bring"], [told(long), told(long), { ...quiz, id: "2" }]).text;
    expect(several.slice(several.indexOf("(speaks of Friday")).length).toBeLessThan(2_000);
    expect(several).toContain("The quiz is on Friday.");
    const part = partAsked(long, ["coats", "varnish"]);
    expect(part).toBe("Row number 119 of the fence is up. The varnish took three coats. It was worth it.");
    const eight = Array.from({ length: 8 }, (_, at) => told(long, "2026-07-18", String(at)));
    expect(tellsRequest("How many coats did the varnish take?", ["coats", "varnish"], eight).text.length).toBeLessThan(20_000);
    // Somebody who dictates may leave out every full stop.
    expect(partAsked(`${"and then the fence ".repeat(200)} the varnish took three coats ${"and then the fence ".repeat(200)}`, ["varnish"])).toContain("the varnish took three coats");
  });

  it("says which day of the week an entry is from, as far as its date is known", () => {
    const { text } = tellsRequest("What did we do on Saturday?", [], [told("Off to the island."), told("The canal froze.", "2026-01"), told("A red funnel.", "unknown")]);
    expect(text).toContain("\n1. Saturday, 2026-07-18: Off to the island.\n2. 2026-01: The canal froze.\n3. unknown: A red funnel.\n");
  });
});

describe("what a model says of entries", () => {
  const ferry = told("The ferry was almost three hours late because of the fog. Priya slept on a pile of life vests.");
  const check = (words: string, question = "How late was the ferry?", its = ferry) => checkTells({ answers: [{ entry: 1, words, when: "today" }] }, [its], question).map((one) => one.words);

  it("counts only what stands in the entry", () => {
    expect(check("almost three hours late")).toEqual(["almost three hours late"]);
    expect(check("ALMOST THREE HOURS LATE")).toEqual(["almost three hours late"]);
    // It changed a word on the way, so the sentence it is from has to do.
    expect(check("ferry was three hours too late")).toEqual(["The ferry was almost three hours late because of the fog."]);
    expect(check("It sank.")).toEqual([]);
    expect(check("…")).toEqual([]);
    expect(checkTells({ answers: [{ entry: 2, words: "late", when: "today" }, { entry: 0, words: "late", when: "today" }] }, [ferry], "How late?")).toEqual([]);
  });

  it("says an entry only once", () => {
    const twice = { answers: [{ entry: 1, words: "three hours late", when: "today" as const }, { entry: 1, words: "the fog", when: "today" as const }] };
    expect(checkTells(twice, [ferry], "Why was the ferry late?")).toHaveLength(1);
  });

  it("keeps a goal whose day is over, and nothing else that was to be", () => {
    const punt = { id: "1", date: "2026-10-01", text: "The goal is to varnish the punt by November 20." };
    const still = (question: string, some: { from?: string; to?: string; areGoals?: true } = {}, today = "2026-12-22") =>
      checkTells({ answers: [{ entry: 1, words: "varnish the punt", when: "later" }] }, [punt], question, { today, ahead: { from: today, to: null, ...some } }).length;
    expect(still("What are our goals?", { areGoals: true })).toBe(1);
    expect(still("What are our goals for 2026?", { from: "2026-01-01", to: "2026-12-31" })).toBe(1);
    expect(still("When do we varnish the punt?")).toBe(0);
    expect(still("When do we varnish the punt?", {}, "2026-11-20")).toBe(1);
  });

  it("keeps the sign of a sum, and wants a number for a price", () => {
    const rug = told("Picked up the rug for the hall. It was $85.50 at the flea market!");
    expect(check("85.50 at the flea market", "How much was the rug?", rug)).toEqual(["$85.50 at the flea market!"]);
    const free = told("The lamp was free, somebody had put it on the curb.");
    expect(check("The lamp was free", "What did the lamp cost?", free)).toEqual(["The lamp was free"]);
    const lamp = told("Got a green lamp and a stool from Bettina.");
    expect(check("a green lamp", "How much did the lamp cost?", lamp)).toEqual([]);
    expect(check("a green lamp", "Who gave me the lamp?", lamp)).toEqual(["a green lamp"]);
  });

  it("wants to hear of an age for how old something is", () => {
    const fridge = told("The refrigerator gave up in the heat. Everything in the freezer was mush by noon.");
    expect(check("The refrigerator gave up in the heat", "How old is our fridge?", fridge)).toEqual([]);
    expect(check("The refrigerator gave up in the heat", "What happened to our fridge?", fridge)).toEqual(["The refrigerator gave up in the heat"]);
    for (const text of ["The refrigerator is from 2009", "The fridge is older than Tessa", "Got the fridge second-hand", "The fridge turned twenty", "Our fridge is brand new"])
      expect(check(text, "How old is our fridge?", told(`${text}.`)), text).toEqual([text]);
  });

  it("wants somebody to say something for what they said", () => {
    const shoulder = told("Paddled all morning, and my shoulder is killing me now.");
    expect(check("my shoulder is killing me now", "What did the doctor say about my shoulder?", shoulder)).toEqual([]);
    expect(check("my shoulder is killing me now", "What do I say about my shoulder?", shoulder)).toEqual(["my shoulder is killing me now"]);
    for (const text of ["The doctor looked at my shoulder and it is only strained", "They said at the clinic that the shoulder is strained", "Dr. Moll thinks the shoulder will be fine"])
      expect(check(text, "What did the doctor say about my shoulder?", told(text)), text).toEqual([text]);
  });

  it("takes no other occasion for the one that is asked about", () => {
    const squid = told("Casimir came over and we had squid with the new pan.");
    expect(check("we had squid", "What did we eat at Casimir's graduation?", squid)).toEqual([]);
    expect(check("we had squid", "What did we eat when Casimir came over?", squid)).toEqual(["we had squid"]);
    const party = told("Casimir graduated! We had squid.");
    expect(check("We had squid", "What did we eat at Casimir's graduation?", party)).toEqual(["We had squid"]);
    expect(check("We had squid", "What did we eat at the party after Casimir graduated?", party)).toEqual(["We had squid"]);
  });

  it("shows the sentence where that is short, and more where the words say no more than the question", () => {
    expect(quoteOf(ferry.text, "three hours late", "How late was the ferry?")).toBe("The ferry was almost three hours late because of the fog.");
    // "A new shelf for the kiln" is no answer. What comes after it is.
    const kiln = told("I asked Bettina about the shelf for the kiln. It is $140 and takes two weeks.");
    expect(quoteOf(kiln.text, "the shelf for the kiln", "What does the shelf for the kiln cost?")).toBe(kiln.text);
    expect(quoteOf("Would I go again? No.", "go again", "Would I go again?")).toBe("Would I go again?");
    // Nor is it one that they call it something else.
    expect(quoteOf("The new refrigerator! It whistles at night.", "The new refrigerator", "What is the new fridge like?")).toBe("The new refrigerator! It whistles at night.");
  });

  it("shows only so much of a sentence that does not end", () => {
    const endless = `${"we rowed on and on ".repeat(30)}and the oar broke near the second lock ${"and we rowed on ".repeat(30)}`;
    expect(quoteOf(endless, "the oar broke near the second lock", "What happened to the oar?")).toBe("the oar broke near the second lock");
    const around = quoteOf(endless, "the oar", "What about the oar?");
    expect(around.length).toBeLessThanOrEqual(302);
    expect(around).toMatch(/^….*the oar broke.*…$/);
    expect(quoteOf(`${"we rowed on ".repeat(20)}(the oar broke) ${"and on ".repeat(20)}`, "the oar broke)", "What happened to the oar?")).toBe("the oar broke");
  });

  it("asks again the other way round when it finds nothing, and no third time", async () => {
    const asked: AssistantRequest[] = [];
    const replies: unknown[] = [{ answers: [] }, { answers: [{ entry: 1, words: "the fog", when: "today" }] }];
    const model: Assistant = { provider: "test", model: "stand-in", extract: async (request) => ({ value: replies[asked.push(request) - 1] ?? { answers: [] }, model: null, usage: null }) };
    const two = [told("The rowing club has a new shed.", "2026-07-01", "shed"), { ...ferry, id: "ferry" }];
    expect(await whichTell(model, "Why was the ferry late?", two)).toEqual([{ id: "ferry", words: "the fog", when: "today" }]);
    expect(asked.map(({ text }) => /1\. \w+, ([\d-]+)/.exec(text)?.[1])).toEqual(["2026-07-01", "2026-07-18"]);
    expect(await whichTell(model, "Why was the ferry late?", two)).toEqual([]);
    expect(asked).toHaveLength(4);
    expect(await whichTell(model, "Why was the ferry late?", [])).toEqual([]);
    expect(asked).toHaveLength(4);
  });
});

describe("when it was", () => {
  const isDay = (question: string, text: string, words: string, when: "today" | "before" | "later" = "today", { date, ...more }: Partial<Asked> & { date?: string } = {}) => wasThatDay({ id: "1", words, when }, told(text, date), question, read(more));

  it("knows who asks for a day", () => {
    for (const question of ["When did the kiln crack?", "so when was that?", "What day did we row out?", "How long ago was the fish fry?", "When was the last time I rowed?", "The first time I rowed?"]) expect(asksWhen(question), question).toBe(true);
    for (const question of ["When is the exam?", "How much was the glaze?", "What did we do when the ferry was late?", "How long did it take?"]) expect(asksWhen(question), question).toBe(false);
  });

  it("goes by the day of the entry only when it was then", () => {
    const text = "The kiln cracked this afternoon. We booked the ferry for July. My uncle used to have a kiln.";
    expect(isDay("When did the kiln crack?", text, "The kiln cracked this afternoon")).toBe(true);
    expect(isDay("When did the kiln crack?", text, "The kiln cracked this afternoon", "before")).toBe(false);
    expect(isDay("How did the kiln crack?", text, "The kiln cracked this afternoon")).toBe(false);
    expect(isDay("When did the kiln crack?", text, "The kiln cracked this afternoon", "today", { date: "unknown" })).toBe(false);
    // Whatever a model says, these words are about another day.
    expect(isDay("When did my uncle have a kiln?", text, "My uncle used to have a kiln")).toBe(false);
    // Nor does it matter where it began to copy, only which half of the sentence they ask about.
    const teapot = "Found the teapot I made back when I first rented the kiln. My shoulder hurts since we paddled down the river. Spent the day mending the shed.";
    expect(isDay("When did I first rent the kiln?", teapot, "I first rented the kiln")).toBe(false);
    expect(isDay("When did I first rent the kiln?", teapot, "the teapot I made back when I first rented the kiln")).toBe(false);
    expect(isDay("When did we paddle down the river?", teapot, "we paddled down the river")).toBe(false);
    expect(isDay("When did I find the teapot?", teapot, "Found the teapot I made back when I first rented the kiln")).toBe(true);
    expect(isDay("When did my shoulder hurt?", teapot, "My shoulder hurts since we paddled down the river")).toBe(true);
    expect(isDay("When did I mend the shed?", teapot, "mending the shed")).toBe(true);
  });

  it("gives a day for what you ate, read or played only where the words say that you did", () => {
    const text = "Looked up a recipe for squid. Brought Rebecca back to the library. We ate squid on the pier. Read some Rebecca in the tub.";
    const [ate, read] = [{ did: "ate" }, { did: "read" }] as const;
    expect(isDay("When did I last eat squid?", text, "Looked up a recipe for squid", "today", ate)).toBe(false);
    expect(isDay("When did I last eat squid?", text, "ate squid on the pier", "today", ate)).toBe(true);
    expect(isDay("When did I last read Rebecca?", text, "Brought Rebecca back to the library", "today", read)).toBe(false);
    expect(isDay("When did I last read Rebecca?", text, "Read some Rebecca in the tub", "today", read)).toBe(true);
    // Where the log has it as something eaten or read there, it need not say so.
    expect(isDay("When did I last eat squid?", "Squid on the pier!", "Squid on the pier", "today", { ...ate, names: [{ name: "squid", kind: "dish" }] })).toBe(true);
    // Whom you saw and where you went is on the entry, or a word to look for like any other.
    expect(isDay("When did I last go to the pier?", text, "squid on the pier", "today", { did: "went" })).toBe(true);
  });

  it("gives a day for what somebody gave you only where the words say so", () => {
    const text = "Sent Renske a picture of the teapot. Renske gave me a teapot! Found a teapot from Renske on the porch.";
    expect(isDay("When did Renske give me the teapot?", text, "a picture of the teapot")).toBe(false);
    expect(isDay("What year did Renske get us that teapot?", text, "a picture of the teapot")).toBe(false);
    expect(isDay("When did Renske give me the teapot?", text, "Renske gave me a teapot")).toBe(true);
    expect(isDay("What day did Renske bring me that teapot?", text, "a teapot from Renske")).toBe(true);
    expect(isDay("When did Renske lend me the teapot?", "Renske lent me a teapot.", "lent me a teapot")).toBe(true);
    expect(isDay("When did Renske make us the teapot?", "Renske made us a teapot.", "made us a teapot")).toBe(true);
    expect(isDay("When did Renske send us the teapot?", "Renske sent us a teapot.", "sent us a teapot")).toBe(true);
    // This is about something else that was done with it.
    expect(isDay("When did I send Renske the picture of the teapot?", text, "a picture of the teapot")).toBe(true);
  });

  it("gives no day for somebody nobody goes by, unless the very sentence is about them", () => {
    const text = "Uncle Bob's boat came up again. The Quillfeather opened its doors tonight. It rained.";
    expect(isDay("When did I last see Uncle Bob?", text, "Uncle Bob's boat came up again", "today", { unknown: ["uncle bob"] })).toBe(false);
    expect(isDay("When did the Quillfeather open?", text, "The Quillfeather opened its doors tonight", "today", { unknown: ["quillfeather"] })).toBe(true);
    expect(isDay("When did it rain at the Quillfeather?", text, "It rained", "today", { unknown: ["quillfeather"] })).toBe(false);
  });
});

describe("the made-up questions", () => {
  /** Copies out what is right, as far as it is shown the entry that has it. */
  const perfect = (question: (typeof TRIAL_IN_WORDS)[number]): Assistant => ({
    provider: "test",
    model: "perfect",
    async extract({ text }) {
      const right = TOLD.find(({ date }) => date === question.from);
      const at = [...text.matchAll(/^(\d+)\. \w+, (\d{4}-\d\d-\d\d)(?: \(speaks of [^)]*\))?: /gm)].find(([, , date]) => date === question.from)?.[1];
      const sentence = right?.text.split(/(?<=[.!?])\s/).find((one) => !question.says || one.includes(question.says));
      return { value: { answers: at && sentence ? [{ entry: Number(at), words: sentence, when: question.isDay === false ? "before" : "today" }] : [] }, model: null, usage: null };
    },
  });

  it("are all answered when a model says what is right", async () => {
    for (const each of TRIAL_IN_WORDS) expect([each.question, wrongInWords(await readInWords(perfect(each), each.question), each)]).toEqual([each.question, []]);
  });
});

describe("answers in the words of entries", () => {
  let ctx: TestContext;
  let cookie: string;
  let reading: Partial<AskedReading> = {};
  /** What a model picks, by the beginning of an entry. */
  let picks: { of: RegExp; words: string; when?: "today" | "before" | "later" }[] = [];
  let problem: Error | null = null;
  /** What a question is after in a tag, where it is about one. */
  let ofTag: { asks: string; about: number; known: { detail: string; said: string }[]; wanted: string | null } | null = null;
  const asked: AssistantRequest[] = [];
  const model: Assistant = {
    provider: "test",
    model: "stand-in",
    async extract(request) {
      asked.push(request);
      if (request.shape === "question") return { value: { ...BLANK, ...reading }, model: null, usage: null };
      if (request.shape === "tagQuestion" && ofTag) return { value: ofTag, model: null, usage: null };
      if (request.shape !== "tells") throw new AssistantProblem("Not now.", { away: true });
      if (problem) throw problem;
      const lines = [...request.text.matchAll(/^(\d+)\. (?:\w+, )?\S+(?: \(speaks of [^)]*\))?: (.*)$/gm)];
      return { value: { answers: picks.flatMap(({ of, words, when = "today" }) => lines.filter(([, , text = ""]) => of.test(text)).map(([, number]) => ({ entry: Number(number), words, when }))) }, model: null, usage: null };
    },
  };
  const ids: Record<"priya" | "omar" | "harbor", string> = { priya: randomUUID(), omar: randomUUID(), harbor: randomUUID() };
  const saved = new Map<string, string>();
  async function save(date: string, title: string, body: string, more: Partial<EntrySave> = {}) {
    const id = randomUUID();
    const res = await ctx.app.request(`/api/entries/${id}`, { method: "PUT", headers: { "content-type": "application/json", cookie }, body: JSON.stringify({ date, title, body, links: [], ...more }) });
    if (res.status !== 201) throw new Error(`${res.status} ${await res.text()}`);
    saved.set(title, id);
  }
  async function ask(question: string, some: Partial<AskedReading>, today = "2026-12-22"): Promise<AnswerDTO> {
    reading = some;
    const res = await ctx.post("/api/log/ask", { question, today }, { cookie });
    if (res.status !== 200) throw new Error(`${res.status} ${await res.text()}`);
    return (await res.json()) as AnswerDTO;
  }
  const titles = (answer: AnswerDTO) => answer.entries.map((entry) => entry.title);
  const shapes = () => asked.map(({ shape }) => shape);

  beforeAll(async () => {
    ctx = await createTestContext({}, { assistant: model });
    await createUser(ctx.db, { email: "me@example.com", name: "Me" });
    cookie = await ctx.login("me@example.com");
    const inPerson = { medium: "in_person" } as const;
    await save("2026-07-18", "Off to the island", "The ferry was almost three hours late because of the fog.", { newThings: [{ id: ids.priya, kind: "person", name: "Priya" }], links: [{ thingId: ids.priya, role: "with", detail: inPerson }] });
    await save("2026-05-20", "Plans for July", "Booked the ferry, with room for the bikes.", { links: [{ thingId: ids.priya, role: "mentioned" }] });
    await save("2026-08-02", "Fish fry", "The slaw had raisins in it.", { newThings: [{ id: ids.harbor, kind: "place", name: "Fenwick Harbor" }, { id: ids.omar, kind: "person", name: "Omar" }], links: [{ thingId: ids.harbor, role: "at" }, { thingId: ids.omar, role: "with", detail: inPerson }] });
    await save("2026-09-14", "Swam before work", "Eleven degrees. Never again.");
    await save("2026-11-02", "Talked about swimming", "Omar wants us to swim in the canal every week.", { links: [{ thingId: ids.omar, role: "with", detail: inPerson }] });
    await save("unknown", "The old ferry", "It had a red funnel and smelled of diesel. Uncle Bob used to work on it.");
    await ctx.settled();
  });
  afterAll(() => ctx?.cleanup());
  beforeEach(() => {
    asked.length = 0;
    picks = [];
    problem = null;
    ofTag = null;
  });

  it("says it in the entry's own words", async () => {
    picks = [{ of: /fog/, words: "almost three hours late" }];
    const late = await ask("How late was the ferry?", { want: "last", words: ["ferry"] });
    expect(late).toMatchObject({ inShort: { type: "found" }, asked: { want: "list", names: [] }, total: 1, things: [], said: [{ entryId: saved.get("Off to the island"), words: "The ferry was almost three hours late because of the fog.", date: "2026-07-18" }] });
    expect(titles(late)).toEqual(["Off to the island"]);
    expect(shapes()).toEqual(["question", "tells"]);
    // The entries that say one of its words, each with its day, and none of the others.
    const { text } = asked[1] as AssistantRequest;
    expect(text).toMatch(/^<question>\nHow late was the ferry\?\n<\/question>\n<entries>\n/);
    expect(text).toContain("Saturday, 2026-07-18: Off to the island The ferry was");
    expect(text).toContain(" unknown: The old ferry");
    expect(text).not.toMatch(/slaw|swim/i);
  });

  it("gives the day where they ask for it, and only when it was that day", async () => {
    picks = [{ of: /^Swam/, words: "Swam before work" }];
    const swam = await ask("When did I last swim?", { want: "last", words: ["swim"] });
    // The rules alone would have said the day they only talked about it.
    expect(swam).toMatchObject({ inShort: { type: "when", date: "2026-09-14" }, asked: { want: "last" }, said: [{ date: "2026-09-14" }] });
    picks = [{ of: /every week/, words: "Omar wants us to swim in the canal every week", when: "later" }];
    expect(await ask("When did I last swim in the canal?", { want: "last", words: ["swim", "canal"] })).toMatchObject({ inShort: { type: "found" }, asked: { want: "list" }, said: [{ date: "2026-11-02" }] });
    picks = [{ of: /old ferry/i, words: "It had a red funnel" }];
    expect((await ask("When did we take the ferry with the red funnel?", { want: "last", words: ["ferry", "funnel"] })).inShort).toEqual({ type: "found" });
  });

  it("puts the latest day first, or the first one", async () => {
    picks = [{ of: /ferry/i, words: "ferry" }];
    const last = await ask("When did we last take the ferry?", { want: "last", words: ["ferry"] });
    expect(titles(last)).toEqual(["Off to the island", "Plans for July", "The old ferry"]);
    expect(last.inShort).toEqual({ type: "when", date: "2026-07-18" });
    const first = await ask("When did we first take the ferry?", { want: "first", words: ["ferry"] });
    expect(titles(first)).toEqual(["Plans for July", "Off to the island", "The old ferry"]);
    expect(first).toMatchObject({ inShort: { type: "when", date: "2026-05-20" }, asked: { want: "first" } });
  });

  it("gives no day when a later entry may tell of it as well", async () => {
    await save("2026-10-03", "Pier", "We ate squid on the pier.");
    await save("2026-10-24", "Renske's birthday", "Squid at Renske's, three ways.");
    const squid = { want: "last", did: "ate", words: ["squid"] } as const;
    picks = [{ of: /squid/i, words: "squid" }];
    const last = await ask("When did I last eat squid?", { ...squid, words: [...squid.words] });
    expect(last).toMatchObject({ inShort: { type: "found" }, asked: { want: "list" }, said: [{ date: "2026-10-24" }, { date: "2026-10-03" }] });
    // For the first time it is the later one that does not matter.
    expect(await ask("When did I first eat squid?", { ...squid, want: "first", words: [...squid.words] })).toMatchObject({ inShort: { type: "when", date: "2026-10-03" }, said: [{ date: "2026-10-03" }, { date: "2026-10-24" }] });
    // What was only spoken of that day is no matter either.
    picks = [{ of: /^Pier|ate squid/, words: "ate squid on the pier" }, { of: /three ways/, words: "Squid at Renske's", when: "later" }];
    expect((await ask("When did I last eat squid?", { ...squid, words: [...squid.words] })).inShort).toEqual({ type: "when", date: "2026-10-03" });
  });

  it("gives no day for somebody who was not there", async () => {
    // Priya only comes up in the entry about the plans.
    const priya = { want: "last", did: "saw", names: [{ name: "Priya", kind: "person" }], words: ["ferry"] } as const;
    picks = [{ of: /^Plans/, words: "Booked the ferry" }];
    expect(await ask("When did I last see Priya about the ferry?", { ...priya, names: [...priya.names], words: [...priya.words] })).toMatchObject({ inShort: { type: "found" }, asked: { names: [{ name: "priya", things: [{ id: ids.priya }] }], words: ["ferry"] } });
    picks = [{ of: /^Off/, words: "The ferry was almost three hours late" }];
    expect((await ask("When did I last see Priya on the ferry?", { ...priya, names: [...priya.names], words: [...priya.words] })).inShort).toEqual({ type: "when", date: "2026-07-18" });
  });

  it("claims nothing when none of them tells of it", async () => {
    const painted = await ask("When did we last paint the ferry?", { want: "last", words: ["ferry"] });
    expect(painted).toMatchObject({ inShort: { type: "found" }, asked: { want: "list" }, said: [], things: [] });
    expect(titles(painted)).toContain("Off to the island");
    // It is asked a second time before that is said.
    expect(shapes()).toEqual(["question", "tells", "tells"]);
    // Nothing found is still that.
    expect(await ask("When did I last sharpen the skates?", { want: "last", words: ["sharpen", "skates"] })).toMatchObject({ inShort: { type: "nothing" }, entries: [] });
    // And that nobody goes by a name is said as before.
    const bob = await ask("When did I last see Uncle Bob?", { want: "last", did: "saw", names: [{ name: "Uncle Bob", kind: "person" }] });
    expect(bob).toMatchObject({ inShort: { type: "found" }, asked: { names: [{ name: "uncle bob", things: [] }] } });
    expect(titles(bob)).toEqual(["The old ferry"]);
    expect(bob.said).toBeUndefined();
  });

  it("asks about nothing else when the log knows the answer by itself", async () => {
    expect((await ask("When did I last see Omar?", { want: "last", did: "saw", names: [{ name: "Omar", kind: "person" }] })).inShort).toEqual({ type: "when", date: "2026-11-02" });
    expect(titles(await ask("What did we do in August?", { from: "2026-08-01", to: "2026-08-31" }))).toEqual(["Fish fry"]);
    expect(shapes()).toEqual(["question", "question"]);
  });

  it("reads all there is of a few days, whether or not it has the words", async () => {
    picks = [{ of: /slaw/, words: "The slaw had raisins in it." }];
    const wrong = await ask("What was wrong with the food on Sunday?", { from: "2026-08-02", to: "2026-08-02" }, "2026-08-04");
    expect(wrong).toMatchObject({ asked: { from: "2026-08-02", to: "2026-08-02" }, said: [{ words: "The slaw had raisins in it." }] });
    expect((asked.at(-1) as AssistantRequest).text).not.toContain("ferry");
    // There is nothing on those days, so the answer is from others, and says that it did not go by them.
    picks = [{ of: /fog/, words: "almost three hours late" }];
    expect(await ask("How late was the ferry last week?", { words: ["ferry"], from: "2026-12-14", to: "2026-12-20" })).toMatchObject({ asked: { from: null, to: null }, said: [{ date: "2026-07-18" }] });
  });

  it("keeps what a tag says when no entry has the missing detail in its words", async () => {
    await save("2026-06-12", "Dead Reckoners, so loud", "Third row, right by the drums.", { tags: ["concert"], tagValues: [{ tag: "concert", detail: "Who played", words: "Dead Reckoners" }] });
    ofTag = { asks: "the seats", about: 1, known: [{ detail: "Who played", said: "Dead Reckoners" }], wanted: "Seats" };
    const seats = await ask("Where did we sit at Dead Reckoners?", { show: "places", words: ["Dead", "Reckoners"] });
    expect(seats).toMatchObject({ fromTag: { tag: "concert", after: "what", wanted: "Seats", total: 1 } });
    expect(seats.said).toBeUndefined();
    picks = [{ of: /^Dead/, words: "Third row, right by the drums" }];
    const row = await ask("Where did we sit at Dead Reckoners?", { show: "places", words: ["Dead", "Reckoners"] });
    expect(row).toMatchObject({ said: [{ words: "Third row, right by the drums." }] });
    expect(row.fromTag).toBeUndefined();
  });

  it("stays with what was found when no model can be asked, and logs nothing of the question", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    problem = new AssistantProblem("The server could not reach the assistant.", { detail: "ECONNREFUSED", away: true });
    const swam = await ask("When did I last swim?", { want: "last", words: ["swim"] });
    expect(swam).toMatchObject({ inShort: { type: "when", date: "2026-11-02" }, total: 2 });
    expect(swam.said).toBeUndefined();
    expect(JSON.stringify(log.mock.calls)).toContain("ECONNREFUSED");
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/swim|canal/i);
    log.mockRestore();
  });

  it("sends nothing that was deleted meanwhile", async () => {
    await save("2026-10-10", "Sold the kayak", "Got $300 for it.");
    picks = [{ of: /kayak/, words: "Got $300 for it." }];
    expect((await ask("How much did I get for the kayak?", { words: ["kayak"] })).said).toMatchObject([{ words: "Got $300 for it." }]);
    const res = await ctx.app.request(`/api/entries/${saved.get("Sold the kayak")}`, { method: "DELETE", headers: { cookie } });
    expect(res.status).toBeLessThan(300);
    asked.length = 0;
    expect((await ask("How much did I get for the kayak?", { words: ["kayak"] })).inShort).toEqual({ type: "nothing" });
    expect(asked.map(({ text }) => text).join()).not.toContain("$300");
  });

  describe("about what is still ahead", () => {
    const nextYear = { from: "2027-01-01", to: "2027-12-31" };

    beforeAll(async () => {
      await save("2026-12-14", "The allotment", "Leeks went in late. We want two beehives next year, and garlic along the fence.");
      await save("2026-12-19", "Slept in", "Pancakes. The new oven comes on the 29th, between eight and noon.");
      await save("2026-12-20", "Kiln", "The new kiln comes on Thursday.");
      await save("2026-12-11", "Rink", "The new rink opens on December 26.");
      await save("2026-12-22", "Puppets", "Puppets at noon!");
      await save("2026-04-05", "Pancakes", "Pancakes and candles with Omar.");
      await createUser(ctx.db, { email: "you@example.com", name: "You" });
      const yours = await ctx.login("you@example.com");
      const res = await ctx.app.request(`/api/entries/${randomUUID()}`, { method: "PUT", headers: { "content-type": "application/json", cookie: yours }, body: JSON.stringify({ date: "2026-12-20", title: "Quiz", body: "The quiz is on Thursday.", links: [] }) });
      expect(res.status).toBe(201);
      await ctx.settled();
    });

    it("goes by the days that an entry names, whatever it calls them", async () => {
      // A model takes the last Thursday there was.
      const thursday = await ask("What do we have planned for Thursday?", { from: "2026-12-17", to: "2026-12-17" });
      expect(thursday).toMatchObject({ inShort: { type: "found" }, asked: { want: "list", from: "2026-12-24", to: "2026-12-24", words: [] }, total: 1, said: [{ entryId: saved.get("Kiln"), words: "The new kiln comes on Thursday.", date: "2026-12-20" }] });
      for (const question of ["What am I doing on Tuesday?", "What's on the 29th?", "What's happening next week?"]) expect([question, (await ask(question, {})).said]).toMatchObject([question, [{ words: "The new oven comes on the 29th, between eight and noon." }]]);
      // Nobody has to pick from these.
      expect(shapes()).toEqual(["question", "question", "question", "question"]);
      expect(titles(await ask("What did we do on Thursday?", { from: "2026-12-17", to: "2026-12-17" }))).toEqual([]);
    });

    it("says what comes first first", async () => {
      const coming = await ask("What's coming up?", {});
      expect(titles(coming)).toEqual(["Kiln", "Rink", "Slept in", "The allotment"]);
      expect(coming).toMatchObject({ asked: { from: null, to: null, words: [] }, total: 4 });
      expect(coming.said).toHaveLength(4);
      // Also when a model has to say which of them are meant.
      picks = [{ of: /new/, words: "The new", when: "later" }];
      expect(titles(await ask("What new things are we getting?", { words: ["new"] }))).toEqual(["Kiln", "Rink", "Slept in"]);
      // A week later, most of them are over.
      expect(titles(await ask("What's coming up?", {}, "2026-12-30"))).toEqual(["The allotment"]);
    });

    it("says so when nobody spoke of that day, and has what there is of today", async () => {
      expect(await ask("What are we doing on Sunday?", { from: "2026-12-20", to: "2026-12-20" })).toMatchObject({ inShort: { type: "nothing" }, asked: { from: "2026-12-27", to: "2026-12-27" }, entries: [], total: 0 });
      expect(titles(await ask("What am I doing today?", { from: "2026-12-22", to: "2026-12-22" }))).toEqual(["Puppets"]);
      expect(shapes()).toEqual(["question", "question"]);
    });

    it("has a model read what speaks of a longer time, and tells it which days those are", async () => {
      picks = [{ of: /beehives/, words: "garlic along the fence", when: "later" }];
      const plant = await ask("What do we want to plant next year?", { words: ["plant"] });
      expect(plant).toMatchObject({ inShort: { type: "found" }, asked: { want: "list", ...nextYear, words: ["plant"] }, total: 1, said: [{ words: "We want two beehives next year, and garlic along the fence.", date: "2026-12-14" }] });
      const { text } = asked.at(-1) as AssistantRequest;
      expect(text).toContain("<today>\nTuesday, 2026-12-22\n</today>\n<question>\nWhat do we want to plant next year?\n</question>\n<about>\n2027\n</about>\n");
      expect(text).toContain("Monday, 2026-12-14 (speaks of 2027): The allotment Leeks went in late.");
      expect(text).not.toMatch(/kiln|quiz/i);
      // Hardly anybody writes that these are goals.
      expect((await ask("What are our goals?", {})).said).toMatchObject([{ words: "We want two beehives next year, and garlic along the fence." }]);
      // But whoever asks about something that has no day yet is not shown all there is.
      expect(await ask("When are we planting the garlic?", { words: ["planting", "garlic"] })).toMatchObject({ said: [{ date: "2026-12-14" }] });
      expect((asked.at(-1) as AssistantRequest).text).not.toMatch(/kiln|oven/i);
      // Nor what was on that holiday before.
      await ask("Who is bringing the garlic for Easter?", { words: ["bringing", "garlic"] });
      expect((asked.at(-1) as AssistantRequest).text).toMatch(/garlic along the fence/);
      expect((asked.at(-1) as AssistantRequest).text).not.toMatch(/pancakes/i);
    });

    it("claims nothing about those days when none of them tells of it", async () => {
      // It has a word of the question, so it is there to look at.
      expect(await ask("Who builds the beehives next year?", { words: ["builds", "beehives"] })).toMatchObject({ inShort: { type: "found" }, total: 1, said: [] });
      expect(await ask("What do we want to plant next year?", { words: ["plant"] })).toMatchObject({ inShort: { type: "nothing" }, asked: { ...nextYear, words: ["plant"] }, entries: [] });
      const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
      problem = new AssistantProblem("Not now.", { away: true });
      const alone = await ask("Who builds the beehives next year?", { words: ["builds", "beehives"] });
      expect(titles(alone)).toEqual(["The allotment"]);
      expect(alone.said).toBeUndefined();
      log.mockRestore();
    });

    it("answers whoever asks for no more than what there is, in whatever words", async () => {
      for (const question of ["Am I free on Thursday?", "What does Thursday look like?", "Anything on for Thursday?"]) expect([question, await ask(question, { words: ["free", "look"] })]).toMatchObject([question, { asked: { from: "2026-12-24", words: [] }, said: [{ words: "The new kiln comes on Thursday." }] }]);
      const week = await ask("What am I doing this week?", { from: "2026-12-21", to: "2026-12-27" });
      expect(titles(week)).toEqual(["Kiln", "Rink"]);
      expect(week.asked).toEqual(expect.objectContaining({ from: "2026-12-21", to: "2026-12-27" }));
      expect(Object.keys(week.asked)).not.toContain("since");
      expect(shapes()).toEqual(["question", "question", "question", "question"]);
      // In a week that nobody spoke of before there may be something all the same.
      await save("2026-12-30", "Hedges", "Raked the hedges.");
      await ctx.settled();
      asked.length = 0;
      expect(titles(await ask("What am I doing this week?", { from: "2026-12-28", to: "2027-01-03" }, "2026-12-31"))).toEqual(["Hedges"]);
      expect(shapes()).toEqual(["question"]);
      // But who is coming is only in some of it, and so is how far it is.
      picks = [{ of: /rink/, words: "The new rink", when: "later" }];
      for (const question of ["Who is coming on Saturday?", "Is anyone coming on Saturday?", "How far are we going on Saturday?"]) {
        asked.length = 0;
        expect([question, titles(await ask(question, {}))]).toEqual([question, ["Rink"]]);
        expect([question, shapes()]).toEqual([question, ["question", "tells"]]);
      }
    });

    it("is not about everybody when it names somebody", async () => {
      const will = randomUUID();
      await save("2026-03-03", "Raking", "Raked the yard.", { newThings: [{ id: will, kind: "person", name: "Will" }], links: [{ thingId: will, role: "with", detail: { medium: "in_person" } }] });
      await ctx.settled();
      asked.length = 0;
      const names = [{ name: "Will", kind: "person" as const }];
      expect(await ask("What are we doing with Will on Thursday?", { names })).toMatchObject({ inShort: { type: "nothing" }, asked: { from: "2026-12-24", to: "2026-12-24", names: [{ name: "will", things: [{ id: will }] }] }, entries: [] });
      expect(shapes()).toEqual(["question", "tells"]);
    });

    it("takes an entry that speaks of next year over a list, and otherwise the list", async () => {
      await save("2026-12-16", "Harbor", "Oiled the oars with Celia. Next year we want to visit Winona by boat.");
      await save("2026-12-17", "Lighthouse", "The visit to the lighthouse was far too short.");
      await ctx.settled();
      const list = randomUUID();
      const put = (path: string, body: object) => ctx.app.request(path, { method: "PUT", headers: { "content-type": "application/json", cookie }, body: JSON.stringify(body) });
      expect((await put(`/api/lists/${list}`, { name: "Places to visit", suggests: { kind: "place" }, ticksOff: true })).ok).toBe(true);
      for (const line of ["Duluth", "Santa Fe"]) expect((await put(`/api/lists/${list}/items/${randomUUID()}`, { line })).ok).toBe(true);
      const where = () => ask("Which places do we want to visit next year?", { show: "places", did: "went" });
      expect(await where()).toMatchObject({ inShort: { type: "found" }, fromLists: { total: 2 } });
      expect((asked.at(-1) as AssistantRequest).text).not.toContain("far too short");
      picks = [{ of: /Winona/, words: "Winona by boat", when: "later" }];
      const byBoat = await where();
      expect(byBoat).toMatchObject({ inShort: { type: "found" }, total: 1, said: [{ words: "Next year we want to visit Winona by boat." }] });
      expect(byBoat.fromLists).toBeUndefined();
      // Whoever names the list means that, and for a weekend it is as good as anything.
      asked.length = 0;
      for (const question of ["What is on my places to visit list for next year?", "Which places do we want to visit this weekend?"]) expect([question, (await ask(question, { show: "places", did: "went" })).fromLists]).toMatchObject([question, { total: 2 }]);
      expect(shapes()).toEqual(["question", "question"]);
    });

    it("tells the next one from those that are over", async () => {
      await save("2026-06-30", "Choir practice", "The choir sings on Friday.");
      await save("2026-12-18", "Harbor", "The choir sings on January 9.");
      await ctx.settled();
      picks = [{ of: /choir sings/, words: "The choir sings", when: "later" }];
      const next = await ask("When does the choir sing next?", { want: "last", words: ["choir", "sing"] });
      expect(next).toMatchObject({ inShort: { type: "found" }, said: [{ words: "The choir sings on January 9.", date: "2026-12-18" }], total: 1 });
      const { text } = asked.at(-1) as AssistantRequest;
      expect(text).toMatch(/Friday, 2026-12-18 \(speaks of Saturday, January 9, 2027\): .*\n.*Tuesday, 2026-06-30: /);
    });

    it("takes no day that is over for the next one, and reads what has the same person on it", async () => {
      const [renske, thibault] = [randomUUID(), randomUUID()];
      const seen = (...ids: string[]) => ids.map((thingId) => ({ thingId, role: "with" as const, detail: { medium: "in_person" as const } }));
      const newThings = [{ id: renske, kind: "person" as const, name: "Renske" }, { id: thibault, kind: "person" as const, name: "Thibault" }];
      await save("2026-10-17", "Haircut", "Haircut at noon. Renske wants me back on November 14.", { newThings, links: seen(renske, thibault) });
      await save("2026-11-14", "Bangs", "Renske took off another inch. The next one is on January 16.", { links: seen(renske) });
      // Whoever only came along that day has nothing to do with haircuts.
      await save("2026-10-18", "Canoe", "Thibault and I took the canoe out.", { links: seen(thibault) });
      await save("2026-10-19", "Pumpkins", "Carved pumpkins with Thibault.", { links: seen(thibault) });
      await save("2026-12-15", "Gutters", "Thibault brings the ladder on January 20.", { links: seen(thibault) });
      await ctx.settled();
      picks = [{ of: /noon/, words: "back on November 14", when: "later" }, { of: /inch/, words: "The next one", when: "later" }];
      const next = (today: string) => ask("When is my next haircut?", { want: "last", words: ["haircut"] }, today);
      expect(await next("2026-10-20")).toMatchObject({ said: [{ words: "Renske wants me back on November 14.", date: "2026-10-17" }], total: 1 });
      expect(await next("2026-12-22")).toMatchObject({ inShort: { type: "found" }, said: [{ words: "The next one is on January 16.", date: "2026-11-14" }], total: 1 });
      expect((asked.at(-1) as AssistantRequest).text).not.toMatch(/ladder/);
      // When all of them are over, it says none, and shows what has the word.
      const after = await next("2027-02-01");
      expect(after).toMatchObject({ inShort: { type: "found" }, said: [] });
      expect(titles(after)).toEqual(["Haircut"]);
    });

    it("goes on saying what comes every year", async () => {
      await save("2026-02-10", "Boats", "Lorcan's birthday is on March 4. The regatta is on April 9, like every year. Lorcan turns 40 on May 2.");
      await ctx.settled();
      const said = async (question: string, words: string, its: string) => {
        picks = [{ of: /regatta/, words: its, when: "later" }];
        return (await ask(question, { words: [words] })).said?.map((one) => one.words);
      };
      expect(await said("When is Lorcan's birthday?", "birthday", "March 4")).toEqual([expect.stringMatching(/^Lorcan's birthday is on March 4\./)]);
      expect(await said("When is the regatta?", "regatta", "April 9")).toEqual([expect.stringMatching(/^The regatta is on April 9/)]);
      expect(await said("When is Lorcan's birthday?", "birthday", "May 2")).toEqual([expect.stringMatching(/^Lorcan turns 40 on May 2\./)]);
    });
  });
});
