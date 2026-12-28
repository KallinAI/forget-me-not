import { describe, expect, it } from "vitest";
import { saidOfDays } from "../src/assist/askedWords.ts";
import { hasBeen } from "../src/assist/hasBeen.ts";
import { type Ahead, askedAhead, isAgenda, isOverBy, speakOf } from "../src/assist/stillAhead.ts";

/** A Tuesday. */
const TODAY = "2026-12-22";
/** The days still to come that an entry of some day speaks of. */
const daysIn = (text: string, date = TODAY) => speakOf([{ id: "1", date, text }], { from: date, to: null })[0]?.days ?? null;
const all = (told: Record<string, string | null>, date = TODAY) => expect(Object.fromEntries(Object.keys(told).map((text) => [text, daysIn(text, date)]))).toEqual(told);

describe("the days still to come that an entry speaks of", () => {
  it("knows them by a name", () => {
    all({
      "The new kiln comes tomorrow.": "Wednesday, December 23, 2026",
      "row w priya tmrw!!": "Wednesday, December 23, 2026",
      "Celia sings the day after tomorrow.": "Thursday, December 24, 2026",
      "The quiz is on Friday.": "Friday, December 25, 2026",
      "dentist thurs, ferry on fri": "Thursday, December 24, 2026, Friday, December 25, 2026",
      "We're all rowing this weekend.": "December 26 to 27, 2026",
      "Omar is in Winona next week.": "December 28, 2026 to January 3, 2027",
      "Booked the cabin for next month.": "January 2027",
      "We want two beehives next year.": "2027",
      "In the new year we have to mend the jetty.": "2027",
      "The ferry runs again in the spring.": "March to May 2027",
      "The raft has to be done by the end of the month.": "December 2026",
      "Dana has the boat for the rest of the week.": "December 22 to 27, 2026",
      "We hope to have a kiln at the end of next year.": "2027",
      "Off to Duluth for Easter.": "Sunday, March 28, 2027",
      "Off to Duluth next November.": "November 2027",
      "Dana gets the raft in March, and we get it from June.": "March 2027, June 2027",
    });
  });

  it("knows them by a number", () => {
    all({
      "The regatta is on June 12.": "Saturday, June 12, 2027",
      "The glaze gets here on the 29th.": "Tuesday, December 29, 2026",
      // The 5th of this month is over.
      "The choir sings on the 5th.": "Tuesday, January 5, 2027",
      "We're in Winona from January 8 to 10.": "January 8 to 10, 2027",
      "The quiz is Friday the 8th.": "Friday, January 8, 2027",
      // The next one of these is no Saturday.
      "The regatta is on Saturday the 6th.": "Saturday, February 6, 2027",
      "The quiz is on Friday the 13th.": "Friday, August 13, 2027",
      "The library card runs out 6/30.": "Wednesday, June 30, 2027",
      "The library card runs out on June 30, 2028.": "Friday, June 30, 2028",
      "Dana signed the lease for January 5, 2027.": "Tuesday, January 5, 2027",
      "Anselm wants to sail to the island in 2028.": "2028",
      "The kiln gets here in two weeks.": "January 2 to 8, 2027",
      "We leave in three days.": "Friday, December 25, 2026",
      "Ten days from now we row.": "Friday, January 1, 2027",
    });
  });

  it("means one of two with next Friday, but on a Sunday only the first", () => {
    all({ "The quiz is next Friday.": "Friday, December 25, 2026, Friday, January 1, 2027", "The regatta is next weekend.": "December 26 to 27, 2026, January 2 to 3, 2027" });
    all({ "The quiz is next Friday.": "Friday, January 1, 2027", "The regatta is next weekend.": "January 2 to 3, 2027" }, "2026-12-27");
  });

  it("counts none of what has been, and none that nobody means", () => {
    all({
      "We rowed to the island on Friday.": null,
      "Another quiet Saturday.": null,
      "Priya mended the kite in June.": null,
      "Swimming in November, never again.": null,
      "We were all worn out at the end of the week.": null,
      "We row every single Friday, and swim each summer.": null,
      "Not seen the ferry since Easter.": null,
      "Merry Christmas!": null,
      "This may be the last swim.": null,
      "Next up: The Thursday Murder Club, then The Friday Night Knitting Club.": null,
      "Blade Runner 2049 again.": null,
      "Dumplings 10/10, tea 4/5.": null,
      "The paella was so good, I'd go back tomorrow.": null,
      "She should have seen us tonight.": null,
      "24/7, 1/2 a mile, $2030": null,
    });
    // And these are.
    all({ "The dentist is on 4/5.": "Monday, April 5, 2027", "Dentist 4/5 at 9.": "Monday, April 5, 2027", "I told Dana I'd go back tomorrow.": "Wednesday, December 23, 2026", "The Friday Night quiz is on.": "Friday, December 25, 2026", "The Friday I fly, you row.": "Friday, December 25, 2026" });
  });

  it("knows a day that is the entry's own", () => {
    // That is a Sunday.
    all({ "Pancakes, it is Sunday.": null, "Sunday! Pancakes.": null, "The choir sings on Sunday.": "Sunday, January 3, 2027" }, "2026-12-27");
    // Nobody speaks of the next Christmas two days after one.
    all({ "Priya got a kite for Christmas.": null, "The candles are for Easter.": "Sunday, March 28, 2027" }, "2026-12-27");
    all({ "Dana comes for Christmas.": "December 24 to 25, 2026" }, "2026-12-24");
  });

  it("takes this year, this week and tonight for days to come only where something is still to be", () => {
    all({ "We never rowed as much as this year.": null, "This year we want to row to the island.": "2026", "Dana swam twice this week.": null, "Rowed with Will this week.": null, "I have to mend the kite this week.": "March 9 to 15, 2026", "Puppets tonight!": null, "I need to call Dana tonight.": "Tuesday, March 10, 2026", "Celia sings later this month.": "March 2026", "Omar lands tonight.": "Tuesday, March 10, 2026", "Celia said she'd call tonight.": "Tuesday, March 10, 2026", "The new oven is coming this week.": "March 9 to 15, 2026", "Dentist appointment this week.": "March 9 to 15, 2026", "Booked the ferry this week.": null, "We booked the boat for tonight.": "Tuesday, March 10, 2026" }, "2026-03-10");
  });

  it("goes by a near date whatever the words around it say", () => {
    all({ "We got the cabin from January 8 to 10.": "January 8 to 10, 2027", "We got the boat on June 8.": null });
  });
});

describe("whether a named day has been", () => {
  /** Of each sentence, the day in brackets. */
  const wrong = (sentences: readonly string[], right: boolean) =>
    sentences.filter((sentence) => {
      const at = sentence.indexOf("[");
      return hasBeen(sentence.replace(/[[\]]/g, ""), at, sentence.slice(at + 1, sentence.indexOf("]"))) !== right;
    });

  it("goes by what stands closest before it, or after it", () => {
    const been = ["On [Sunday] we went to the lake.", "The ferry was late on [Thursday].", "Went to see the puppets on [Sunday].", "[Monday] was a long day.", "Wrote to Dana on [Friday].", "Mailed a kite to Dana on [Friday].", "The kiln quit on [Sunday] night.", "She left on [Friday].", "It snowed on [Tuesday], so we baked.", "Dana came over on [Sunday] to help with the raft.", "Dana said she'd seen it on [Friday].", "You should've seen it on [Friday].", "this [Saturday] we swam"];
    expect(wrong(been, true)).toEqual([]);
    const ahead = ["The quiz is on [Wednesday].", "Dana told me that the quiz is on [Wednesday].", "Signed up for pottery on [Thursday].", "Got a note to fetch the kite on [Tuesday].", "We're having dinner with Celia on [Friday].", "Dentist on [Thursday].", "Priya invited us over on [Sunday].", "Nadine wants to row on [Saturday].", "Celia asked if we could help her on [Saturday].", "he's moving to Duluth [in march]. I pretended to be happy.", "They want to do the left one [in March]. The doctor was kind.", "She said she leaves on [Friday].", "Dana said she'd row over on [Friday].", "So excited about [Friday]!", "The pool's closed on [Monday].", "Rent goes up [in April.] Sat in the van for a while."];
    expect(wrong(ahead, false)).toEqual([]);
  });

  it("knows what something is for", () => {
    const ahead = ["Bought ferry tickets for [Saturday].", "The kiln broke, so no pottery until [January].", "They moved the quiz to [Friday].", "Called Dana about [Easter].", "Dana told me about the puppets this [Friday]."];
    expect(wrong(ahead, false)).toEqual([]);
  });

  it("knows what looks back, whatever else it says", () => {
    const been = ["We were going to swim on [Saturday].", "Dana booked it back [in March].", "Renske wanted me back [on the 14th].", "Back [on the 14th] we had fog.", "It's the first swim [in two weeks].", "I haven't rowed [in two months].", "Another [Sunday] with pancakes.", "It's [Tuesday] and the quiz is over."];
    expect(wrong(been, true)).toEqual([]);
    expect(wrong(["We leave [in two days].", "Dana said that Omar is back [in March].", "Renske wants me back [on the 14th].", "Dana needs the big punt back [on the 14th].", "Back [on the 14th] for the other one.", "The exam is [in three weeks] and I haven't opened the book."], false)).toEqual([]);
  });
});

describe("whether the days that an entry spoke of are over", () => {
  it("goes by the last of them, as seen from the day it was written", () => {
    const over = [
      ["Renske wants me back on the 14th.", "2026-12-01"],
      ["The ferry stops running on Friday.", "2026-12-15"],
      ["First on December 3, and then again on December 17.", "2026-11-30"],
    ];
    expect(over.filter(([text = "", written = ""]) => !isOverBy(text, written, TODAY))).toEqual([]);
    const isNot = [
      // That is January.
      ["Renske wants me back on the 14th.", "2026-12-16"],
      ["The ferry stops running on Tuesday.", "2026-12-16"],
      ["First on December 3, and then again on January 7.", "2026-11-30"],
      // These speak of no day that was still to come.
      ["We rowed on the 14th.", "2026-12-16"],
      ["The barge is green.", "2026-12-01"],
      // Nobody knows when this was written.
      ["Renske wants me back on the 14th.", "unknown"],
      ["Renske wants me back on the 14th.", "2026-11"],
    ];
    expect(isNot.filter(([text = "", written = ""]) => isOverBy(text, written, TODAY))).toEqual([]);
  });
});

describe("the entries that speak of some days", () => {
  const told = [
    { id: "raft", date: "2026-12-10", text: "Renske wants all of us on her raft in January." },
    { id: "bees", date: "2026-12-14", text: "Leeks went in late. We want two beehives next year." },
    { id: "kiln", date: "2026-12-19", text: "Slept in. The new kiln comes on the 29th, between eight and noon. We had pancakes." },
    { id: "quiz", date: "2026-12-20", text: "The quiz is on Wednesday." },
    { id: "over", date: "2026-12-12", text: "The puppets are on Friday." },
    { id: "title", date: "2026-12-21", title: "Choir on Thursday", text: "Celia sings, I bring the chairs." },
    { id: "ferry", date: "2026-12-18", text: "The ferry runs again on January 2." },
    { id: "card", date: "2026-12-16", text: "The library card runs out on June 30." },
    { id: "none", date: "unknown", text: "We row on Friday." },
  ];
  const ids = (ahead: Ahead) => speakOf(told, ahead).map(({ id }) => id);

  it("come in the order in which it will be", () => {
    // What may be on any day of a year comes after what is on one of them.
    expect(ids({ from: TODAY, to: null })).toEqual(["quiz", "title", "kiln", "raft", "ferry", "card", "bees"]);
    expect(ids({ from: "2026-12-28", to: "2027-01-03" })).toEqual(["kiln", "ferry", "raft"]);
    const begun = [{ id: "month", date: "2026-12-10", text: "I have to mend the kite this month." }, { id: "week", date: "2026-12-21", text: "I have to call Dana this week." }];
    expect(speakOf(begun, { from: TODAY, to: null }).map(({ id }) => id)).toEqual(["week", "month"]);
    expect(ids({ from: "2026-12-26", to: "2026-12-26" })).toEqual([]);
    // On Thursday, what was on Wednesday is over.
    const week = { from: "2026-12-21", to: "2026-12-27" };
    expect([ids(week), ids({ ...week, since: "2026-12-24" })]).toEqual([["quiz", "title"], ["title"]]);
  });

  it("are the closest first, and of a longer time around those days last", () => {
    expect(speakOf(told, { from: "2027-01-08", to: "2027-01-08" }).map(({ id, isLoose, isJustThose }) => ({ id, isLoose, isJustThose }))).toEqual([{ id: "raft", isLoose: true, isJustThose: false }]);
    expect(speakOf(told, { from: "2027-01-01", to: "2027-12-31" }).map(({ id, isJustThose }) => [id, isJustThose])).toEqual([["raft", false], ["ferry", false], ["card", false], ["bees", true]]);
    // What an entry says of the whole month is not shown beside what it says of the day.
    const both = [{ id: "1", date: "2026-12-21", text: "In January we row. On January 8 we swim." }];
    expect(speakOf(both, { from: "2027-01-08", to: "2027-01-08" })[0]).toMatchObject({ isLoose: false, sentences: ["On January 8 we swim."] });
    // And neither is one that only speaks of the month, beside one that speaks of the day.
    const words = (date: string) => saidOfDays(speakOf(told, { from: date, to: date })).map((one) => one.words);
    expect(words("2027-01-02")).toEqual(["The ferry runs again on January 2."]);
    expect(words("2027-01-08")).toEqual(["Renske wants all of us on her raft in January."]);
  });

  it("are shown by the sentences that say it", () => {
    expect(speakOf(told, { from: "2026-12-29", to: "2026-12-29" })).toEqual([{ id: "kiln", days: "Tuesday, December 29, 2026", isJustThose: true, isLoose: false, sentences: ["The new kiln comes on the 29th, between eight and noon."], said: "on the 29th" }]);
    // A full stop is not always the end.
    expect(speakOf([{ id: "1", date: TODAY, text: "On Jan. 8 we row. It is cold." }], { from: "2027-01-08", to: "2027-01-08" })[0]?.sentences.join(" ")).toBe("On Jan. 8 we row.");
    // The title is mostly the assistant's, so the words themselves come first.
    expect(speakOf([{ id: "1", date: TODAY, title: "Quiz on Friday", text: "The quiz is on Friday at seven." }], { from: "2026-12-25", to: "2026-12-25" })[0]?.sentences).toEqual(["The quiz is on Friday at seven."]);
  });
});

describe("the days still to come that a question asks about", () => {
  const asked = (question: string, today = TODAY) => askedAhead(question, today);
  const day = (date: string) => ({ from: date, to: date });
  const OPEN = { from: TODAY, to: null };

  it("are read as in an entry", () => {
    const right: Record<string, Ahead | null> = {
      "What am I doing tomorrow?": day("2026-12-23"),
      "What do I have planned for Thursday?": day("2026-12-24"),
      "What are we doing for New Year's Eve?": day("2026-12-31"),
      "What's happening on the 29th?": day("2026-12-29"),
      "What are we doing on Saturday the 9th?": day("2027-01-09"),
      // Whoever asks what is ahead means the next one, however far off it is.
      "What are we doing on December 5?": day("2027-12-05"),
      "What are we doing for Halloween?": day("2027-10-31"),
      "Is anything planned for November?": { from: "2027-11-01", to: "2027-11-30" },
      "Are we doing anything 1/5?": day("2027-01-05"),
      "What are my plans for the weekend?": { from: "2026-12-26", to: "2026-12-27" },
      "What do we want to plant next year?": { from: "2027-01-01", to: "2027-12-31" },
      "How many beehives do we want in 2027?": { from: "2027-01-01", to: "2027-12-31" },
      "Are we going anywhere in the spring?": { from: "2027-03-01", to: "2027-05-31" },
      "What do I have to do today?": day(TODAY),
      "What am I doing today?": day(TODAY),
      "What's on tonight?": day(TODAY),
      "What are we doing between Christmas and New Year's?": { from: "2026-12-24", to: "2026-12-31" },
    };
    expect(Object.fromEntries(Object.keys(right).map((question) => [question, asked(question)]))).toEqual(right);
  });

  it("are asked for in many ways", () => {
    const week = { from: "2026-12-21", to: "2026-12-27", since: TODAY };
    const right: Record<string, Ahead | null> = {
      "Anything going on this weekend?": { from: "2026-12-26", to: "2026-12-27" },
      "anything on for tonight?": day(TODAY),
      "What are we up to on Saturday?": day("2026-12-26"),
      "Am I free on Saturday?": day("2026-12-26"),
      "Is Priya back on Friday?": day("2026-12-25"),
      "What have we got on Friday": day("2026-12-25"),
      "What happens on the 29th?": day("2026-12-29"),
      "What does next week look like?": { from: "2026-12-28", to: "2027-01-03" },
      "How does January look?": { from: "2027-01-01", to: "2027-01-31" },
      // Of this week, only what is not over.
      "What does my week look like?": week,
      "What am I doing this week?": week,
      "What do I have to do this week?": week,
      "What's happening the rest of the week?": { from: TODAY, to: "2026-12-27" },
      "What do we want to mend in 2026?": { from: "2026-01-01", to: "2026-12-31", since: TODAY },
      "How does my weekend look?": { from: "2026-12-26", to: "2026-12-27" },
      "Who is coming tonight?": day(TODAY),
      "What are we baking tonight?": day(TODAY),
      "Is anyone coming over this week?": week,
      "What's left to do this week?": week,
      "What's for dinner on Friday?": day("2026-12-25"),
      "What's Saturday like?": day("2026-12-26"),
      "How busy is Friday?": day("2026-12-25"),
      "Is the raft free on January 5, 2027?": day("2027-01-05"),
      "Is the library open on Friday?": day("2026-12-25"),
      "Do I work on Friday?": day("2026-12-25"),
      "What time does the ferry leave on the 29th?": day("2026-12-29"),
      "How long until Easter?": day("2027-03-28"),
      "Is there anything left to do this week?": week,
      "What are we doing this summer?": { from: "2027-06-01", to: "2027-08-31" },
      "Who's coming this summer?": { from: "2027-06-01", to: "2027-08-31" },
      "What are we doing this winter?": { from: "2026-12-01", to: "2027-02-28", since: TODAY },
      "When is the regatta this year?": { from: "2026-01-01", to: "2026-12-31", since: TODAY },
      "What do I need to varnish by Friday?": day("2026-12-25"),
    };
    expect(Object.fromEntries(Object.keys(right).map((question) => [question, asked(question)]))).toEqual(right);
    for (const question of ["How much am I rowing this week?", "Who am I seeing this month?", "Do I have a drill?", "Is the ferry free?", "What have I got from Priya?", "What does the raft look like?", "How often do I row on Friday?", "What do we do on Fridays?", "Who left to get the raft on Friday?", "How much do I row in January?", "What have we done this summer?", "Who has rowed the most this summer?", "What did we do this summer?", "Who are we seeing the most this year?", "How am I doing this year?"]) expect([question, asked(question)]).toEqual([question, null]);
  });

  it("are open where it names none", () => {
    for (const question of ["What's coming up?", "Do I have any plans?", "When am I seeing Priya next?", "Are we going to row again?", "When is the quiz?", "When's the next time I see Priya?", "What is my next stop?", "What should I bring next time?", "What day is the quiz?", "How many days until the quiz?"]) expect([question, asked(question)]).toEqual([question, OPEN]);
    for (const question of ["When was the quiz?", "When is the last time I rowed?", "When do I usually row?", "What day was the quiz?", "How long did we row until lunch?"]) expect([question, asked(question)]).toEqual([question, null]);
    // What they want to get done is not what comes next.
    expect(asked("What are our goals?")).toEqual({ ...OPEN, areGoals: true });
    expect(isAgenda({ ...OPEN, areGoals: true })).toBe(false);
  });

  it("are none where it asks about what has been, or about somebody called Will", () => {
    for (const question of ["What did we do on Thursday?", "What did we do the next week?", "What did I read in March?", "How often did I row this month?", "Who is Will?", "How often have I seen Will?", "What did Will say about the raft?", "When did I see Blade Runner 2049?", "What do we do every Christmas?"]) expect([question, asked(question)]).toEqual([question, null]);
    expect(asked("Will the ferry run on Friday?")).toEqual(day("2026-12-25"));
  });

  it("may have been still to come when it was written", () => {
    for (const question of ["What did we want to plant this year?", "What did we want to plant in 2026?"]) expect([question, asked(question)]).toEqual([question, { from: "2026-01-01", to: "2026-12-31" }]);
    expect(asked("What did we plan to plant last year?")).toEqual({ from: "2025-01-01", to: "2025-12-31" });
    expect(asked("How many beehives did we want in 2025?")).toEqual({ from: "2025-01-01", to: "2025-12-31" });
    expect(asked("What are our goals for 2025?")).toEqual({ from: "2025-01-01", to: "2025-12-31" });
    expect(asked("Which song from 1975 should we learn?")).toBeNull();
    expect(asked("What did we want for dinner?")).toBeNull();
    // March is close, and by June of last year nobody means the next one.
    expect(asked("What did we plan for March?")).toEqual({ from: "2027-03-01", to: "2027-03-31" });
    for (const question of ["What did we plan for June?", "What were our goals for June?"]) expect([question, asked(question)]).toEqual([question, null]);
    expect(asked("What did Priya say she'd bring on Friday?")).toEqual(day("2026-12-25"));
    expect(asked("What was I going to do this weekend?")).toEqual({ from: "2026-12-26", to: "2026-12-27" });
    // All of this week, since it may be over.
    expect(asked("What did I have to do this week?")).toEqual({ from: "2026-12-21", to: "2026-12-27" });
    expect(asked("What did we want to do last weekend?")).toEqual({ from: "2026-12-19", to: "2026-12-20" });
    // Whoever had to do something on Friday did it on the last one.
    expect(asked("What did I have to do on Friday?")).toBeNull();
  });

  it("are a calendar's page up to a month, and not for a whole year", () => {
    expect([OPEN, day(TODAY), { from: "2027-01-01", to: "2027-01-31" }].map(isAgenda)).toEqual([true, true, true]);
    expect(isAgenda({ from: "2027-01-01", to: "2027-12-31" })).toBe(false);
  });
});
