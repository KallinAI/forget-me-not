import { describe, expect, it } from "vitest";
import { daysSaid, isAhead, saysWhen, withoutDays } from "../src/assist/askedDays.ts";
import { LIBRARY_QUESTIONS, UNSEEN_WITH_LIBRARY } from "../src/assist/libraryTrial.ts";
import { TRIAL_QUESTIONS, TRIAL_TODAY, UNSEEN_ABOUT_LISTS, UNSEEN_QUESTIONS } from "../src/assist/questionTrial.ts";

/** A Sunday. */
const TODAY = "2026-12-27";
const days = (question: string, today = TODAY): string | null => {
  const said = daysSaid(question, today);
  return said && (said.from === said.to ? said.from : `${said.from ?? ""} to ${said.to ?? ""}`);
};
const all = (told: Record<string, string | null>, today = TODAY) => expect(Object.fromEntries(Object.keys(told).map((question) => [question, days(question, today)]))).toEqual(told);

describe("the days a question names", () => {
  it("knows a date in all the ways people write it", () => {
    all({
      "What did we do on Dec 23?": "2026-12-23",
      "what did we do on december 23rd": "2026-12-23",
      "What did we eat 12/23?": "2026-12-23",
      "Where was I on 12/23/25?": "2025-12-23",
      "Where was I on 2025-12-23?": "2025-12-23",
      "Who did I see on Sunday, Dec 20th?": "2026-12-20",
      "What did Priya say on the 23rd of December about the rent?": "2026-12-23",
      "What did we do on May 12?": "2026-05-12",
      "Where did we go in Mar 2024?": "2024-03-01 to 2024-03-31",
    });
  });

  it("takes the last one there was, unless the question names the year", () => {
    all({
      "What did we do on Dec 30?": "2025-12-30",
      "What did we do on Dec 23 last year?": "2025-12-23",
      "What did we do last year on Dec 23?": "2025-12-23",
      "What did we do on Dec 23 in 2019?": "2019-12-23",
      "What did we do on Mar 5 this year?": "2026-03-05",
    });
  });

  it("knows a day of the month by itself", () => {
    all({
      "What did I do on the 23rd?": "2026-12-23",
      "Was there anything on the 19th?": "2026-12-19",
      "what did i do on the 23rd with Priya": "2026-12-23",
      // December has not come to it yet, and November has none.
      "What did I do on the 31st?": "2026-10-31",
      "What did we do on the 5th of last month?": "2026-11-05",
      "What did we do from the 20th to the 23rd?": "2026-12-20 to 2026-12-23",
    });
    // Neither of these is a day of the month.
    all({ "What did we see on the 2nd floor?": null, "Where did we eat on the 3rd day?": null, "Who was the 1st to row?": null });
  });

  it("knows more than one day", () => {
    all({
      "What did we do between Dec 20 and Dec 23?": "2026-12-20 to 2026-12-23",
      "What did we do Dec 20-23?": "2026-12-20 to 2026-12-23",
      "Where did we go from Dec 28 to Jan 4?": "2025-12-28 to 2026-01-04",
      "What did Priya say on Dec 23 and 24?": "2026-12-23 to 2026-12-24",
      "What did we do the week of Dec 9?": "2026-12-07 to 2026-12-13",
      "What did we do the weekend of the 12th?": "2026-12-12 to 2026-12-13",
      "What did we do around Dec 15?": "2026-12-12 to 2026-12-18",
    });
  });

  it("knows which end is open", () => {
    all({
      "Who have I seen since Dec 5?": "2026-12-05 to ",
      "Who did I see after the 20th?": "2026-12-21 to ",
      "Who did I see before 12/20?": " to 2026-12-19",
      "What did I read until May 2025?": " to 2025-05-31",
      "How often did I row since two weeks ago?": "2026-12-10 to ",
    });
  });

  it("counts back", () => {
    all({
      "What did I do three days ago?": "2026-12-24",
      "What did I do a couple of days ago?": "2026-12-24 to 2026-12-26",
      "What did we do two weeks ago?": "2026-12-10 to 2026-12-16",
      "What did we do a month ago?": "2026-11-12 to 2026-12-12",
      "Where did I live 3 years ago?": "2023-01-01 to 2023-12-31",
      "What did I do a year ago today?": "2025-12-27",
      "What have I done the last few days?": "2026-12-23 to 2026-12-27",
      "Who did I see in the last two weeks?": "2026-12-13 to 2026-12-27",
      "How often did I row in the past 30 days?": "2026-11-27 to 2026-12-27",
      "How much did I row over the past year?": "2025-12-27 to 2026-12-27",
      "What did I eat this morning?": "2026-12-27",
      "What did we watch last night?": "2026-12-26",
      "What did I do the day before yesterday?": "2026-12-25",
    });
    // The last day of a month that has fewer.
    all({ "What have I read in the last month?": "2026-02-28 to 2026-03-31" }, "2026-03-31");
  });

  it("leaves to the model what is in its list of dates, and what no rule can tell", () => {
    all({
      "What did I do last week?": null,
      "What did I do on Friday?": null,
      "What did I do in March?": null,
      "What did we do on Christmas?": null,
      "How was the 4th of July?": null,
      "What did we do between Thanksgiving and Dec 5?": null,
      "How long ago did we row?": null,
      "What did I do on my last night in Duluth?": null,
      "What did we do in the last week of June?": null,
    });
  });

  it("takes nothing for a date that is none", () => {
    all({
      "Did we march 5 miles?": null,
      "Which films did I give 4/5?": null,
      "When were we at the 9/11 memorial?": null,
      "Does the ferry run 24/7?": null,
      "What did I do on Dec 45?": null,
    });
  });

  it("knows nothing of what is still ahead", () => {
    all({ "What are we doing on the 31st?": null, "What's happening on Dec 31?": null, "Will the ferry run on Jan 2?": null });
    const ahead = ["What do I have to do on Wednesday?", "What are we doing next weekend?", "Is Priya coming on Friday?", "When am I seeing Priya next?", "What's on tomorrow?", "What do we have planned for Thursday?", "Am I free on Saturday?", "What does next week look like?", "Is Priya home on Sunday?", "Anything going on this weekend?", "When is the quiz?", "What's the plan for Friday?", "Who is coming for Easter?", "who's bringing the kite on friday", "Which of us are going on Friday?"];
    expect(ahead.filter((question) => !isAhead(question))).toEqual([]);
    // Some of these say "am" and "are" as well, and mean what was until now.
    const past = ["What did I do on Monday?", "What were we doing on Friday?", "How much am I running this month?", "What am I reading these days?", "What have we been doing since Monday?", "Who is Priya?", "Who is Will?", "How often have I seen Will?", "What did Will say on Friday?", "Who was coming on Friday?", "What was planned for Thursday?"];
    expect(past.filter((question) => isAhead(question))).toEqual([]);
    // What there is in the log is asked for in the same words.
    const inTheLog = ["What do I have from March 3?", "How many entries do I have in November?", "Do I have photos of last Friday?", "What do I have for 2025?"];
    expect(inTheLog.filter((question) => isAhead(question))).toEqual([]);
  });

  it("leaves the days out of what a question looks for", () => {
    expect(withoutDays("What did Priya say on the 23rd of December about the rent?")).toBe("What did Priya say on   about the rent?");
    expect(withoutDays("What did we do on Friday?")).toBe("What did we do on Friday?");
    expect(["on Wed", "in Sept", "the 23rd", "two weeks ago", "on the 23rd", "last Tues"].map((text) => saysWhen(text))).toEqual([true, true, false, true, true, true]);
    expect(["The cat sat on it", "We sat in the sun", "It may rain"].map((text) => saysWhen(text))).toEqual([false, false, false]);
  });

  it("agrees with what is right for the made-up questions, wherever it says anything", () => {
    const told = [...TRIAL_QUESTIONS, ...UNSEEN_QUESTIONS, ...UNSEEN_ABOUT_LISTS, ...LIBRARY_QUESTIONS, ...UNSEEN_WITH_LIBRARY].flatMap(({ question, span }) => {
      const said = daysSaid(question, TRIAL_TODAY);
      return said ? [[question, said, { from: span?.[0] ?? null, to: span?.[1] ?? null }] as const] : [];
    });
    expect(told.length).toBeGreaterThan(2);
    for (const [question, said, right] of told) expect([question, said]).toEqual([question, right]);
  });
});
