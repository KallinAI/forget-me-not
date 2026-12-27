import { describe, expect, it } from "vitest";
import { isNewsOf, isOnlyNamed, isOnTheLine } from "../src/assist/oldNoteRules.ts";
import { isOnAScreen } from "../src/assist/onlyNamed.ts";

/** Who and what a note has the name of, and no more. The words around the name say so. */

describe("news of somebody", () => {
  it("is that they had a baby or died, and nobody was there for that", () => {
    const news = [
      "Bettina had the baby last night, a girl, eight pounds.",
      "Bettina and Ivo had their first baby on Friday!",
      "Ivo and Bettina had twins, nobody saw that coming.",
      "bettina had a little boy this morning",
      "Bettina finally had her baby. Everybody is asleep now.",
      "Bettina gave birth on the ferry, of all places.",
      "Lars wrote to all of us. Bettina went into labor at noon.",
      "Bettina and her husband became parents yesterday.",
      "Bettina passed away this morning. She was ninety.",
      "Bettina died in her sleep.",
      "Bettina died on Tuesday, after the long winter.",
      // The rest of the day is about something else.
      "Bettina had the baby last night, a girl. Lunch at noon, and a new coat of varnish for the boat. Met Omar for the ferry. Went to bed late.",
    ];
    for (const text of news) expect([text, isNewsOf("Bettina", text)]).toEqual([text, true]);
    expect(isNewsOf("Ivo", "Bettina and Ivo had their first baby on Friday!")).toBe(true);
  });

  it("is something else when you were there, or when it only sounds like that", () => {
    const others = [
      "Bettina had the baby last night. We drove over to hold her before work.",
      "Bettina had the baby at noon, and I was there the whole time.",
      "Bettina had the baby last night, a girl! Rowed all morning. We went over after lunch.",
      "Bettina had the baby last night. Rowed all morning. Met him after lunch, he is tiny.",
      "Bettina died. The last level is a mean one.",
      "Bettina had the baby on her lap all through the recital.",
      "Bettina had the baby monitor next to her, so we whispered.",
      "Bettina had a baby shower to plan and left early.",
      "Bettina had a girl from the choir with her.",
      "Bettina died laughing at the puppets.",
      "Bettina died twice in the first round, I made it to the third.",
      "Bettina died, and the dragon got all of our gold.",
      "Sat with Bettina all afternoon. She passed away at four.",
      "Bettina passed away this morning. I sat with her until the end.",
      "Bettina was born in Duluth, it turns out.",
    ];
    for (const text of others) expect([text, isNewsOf("Bettina", text)]).toEqual([text, false]);
  });
});

describe("a call", () => {
  it("is one where the note says so right by the name", () => {
    const calls = [
      "On a call with Bettina until six.",
      "Three calls today, one of them a call with Bettina and the whole choir.",
      "Had two calls with Ivo, Lars and Bettina about the regatta.",
      "Quick call from Bettina about the tent.",
      "Gave Bettina a call from the pier.",
      "gave bettina a quick ring before the ferry",
      "Six calls before lunch, the longest of them with Bettina and the harbor master.",
      "Calls about the regatta all afternoon, including two with Bettina.",
      "Calls all morning, most of them with Ivo and Bettina.",
    ];
    for (const text of calls) expect([text, isOnTheLine("Bettina", text)]).toEqual([text, true]);
    const others = [
      "Called it a night after dinner with Bettina.",
      "A call with the bank, then lunch with Bettina.",
      "Bettina got a call from the clinic and left.",
      "Bettina calls the goose Harold.",
      "Gave Bettina a kite and a call button for the boat.",
      "On calls until noon, then lunch with Bettina.",
      "Two calls, and one long lunch with Bettina.",
      "Calls until noon. One with Bettina was enough.",
    ];
    for (const text of others) expect([text, isOnTheLine("Bettina", text)]).toEqual([text, false]);
  });
});

describe("a place that is only named", () => {
  it("is no visit", () => {
    const named = [
      "Got a newsletter from the Copper Spoon!",
      "Still laughing about the Copper Spoon commercial.",
      "The Copper Spoon catalog has a whole page of napkins.",
      "Deleted the Copper Spoon app, finally.",
      "A package from the Copper Spoon came at noon.",
      "Listened to a podcast about the Copper Spoon.",
      "Heard from the Copper Spoon about the lost umbrella.",
      "Bettina got hired at the Copper Spoon.",
      "Omar works at the Copper Spoon now.",
      "Used up the Copper Spoon gift card on napkins, all of it by mail.",
    ];
    for (const text of named) expect([text, isOnlyNamed("Copper Spoon", text)]).toEqual([text, true]);
    const visits = [
      "Pancakes at the Copper Spoon.",
      "The Copper Spoon was packed.",
      "Picked up a package from the Copper Spoon.",
      "The Copper Spoon catalog came, so we had pancakes at the Copper Spoon.",
      "Worked at the Copper Spoon all morning, by the window.",
      "Took the ferry from the Copper Spoon.",
    ];
    for (const text of visits) expect([text, isOnlyNamed("Copper Spoon", text)]).toEqual([text, false]);
  });

  it("is one that there is only on a screen", () => {
    for (const name of ["craigslist", "facebook marketplace", "ebay com", "thumbtack", "strava app"]) expect([name, isOnAScreen(name)]).toEqual([name, true]);
    for (const name of ["market", "marketplace hall", "copper spoon", "amazon", "target"]) expect([name, isOnAScreen(name)]).toEqual([name, false]);
  });
});
