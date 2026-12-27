import { describe, expect, it } from "vitest";
import { isNewIn, isOnlyBefore, isPutRight, writtenSince } from "../src/assist/writtenSince.ts";

/** What you wrote in an entry since it was read the last time. Nothing here needs a database or a model. */

const SEEN = "Shelled peas with Wendeline. Add twine to the shed list.\nEarly night.";

describe("what is new in an entry", () => {
  it.each([
    ["as it was", SEEN, ""],
    ["put another way round, with other capitals and commas", "early night!\nAdd twine to the shed list. Shelled peas, with Wendeline.", ""],
    ["with a sentence more", `${SEEN} Casimir called.`, "Casimir called."],
    ["with one less", "Shelled peas with Wendeline.", ""],
    // All of the sentence is new, since what it says may be about the rest of it.
    ["with some words more", "Shelled peas with Wendeline and Lorcan. Early night.", "Shelled peas with Wendeline and Lorcan."],
    ["written anew", "Rain all day.", "Rain all day."],
  ])("%s", (_, text, since) => {
    expect(writtenSince(text, SEEN)).toBe(since);
    expect(isNewIn(SEEN)(since || "Early night")).toBe(since !== "");
  });

  it("is all of it when it was never read", () => {
    expect(writtenSince(SEEN, undefined)).toBe(SEEN);
    expect(isNewIn(undefined)("Early night.")).toBe(true);
    expect(isOnlyBefore(SEEN, undefined)("Wendeline")).toBe(false);
    expect(isPutRight("Celia came", undefined)(["Celai"], "Celia")).toBe(false);
  });

  it("does not have what only the rest names", () => {
    const isOld = isOnlyBefore("Shelled peas with Wendeline. Lorcan brought the bowl back.", "Shelled peas with Wendeline.");
    expect(["Wendeline", "wendeline", "Wendeline Moll"].map(isOld)).toEqual([true, true, true]);
    // Named again, or in no words of theirs at all, like a town that goes by another name.
    expect(["Lorcan", "the bowl", "New York", "Lorcan and Wendeline"].map(isOld)).toEqual([false, false, false, false]);
  });
});

describe("a name that was put right", () => {
  const names = ["Celai"];
  it.each([
    ["Supper with Celai", "Supper with Celia", names, "Celia", true],
    ["Supper with Celai", "Supper with Celia and her sister", names, "Celia", true],
    // Somebody known by a longer name, and a name of several words.
    ["Supper with Jhon", "Supper with John", ["Jhon Abbott"], "John", true],
    ["Supper with Celai Abbott", "Supper with Celia Abbott", ["Celai Abbott"], "Celia Abbott", true],
    ["Pea soup at the Wexcomeb Inn", "Pea soup at the Wexcombe Inn", ["Wexcomeb Inn"], "Wexcombe Inn", true],
    // Both are in it, before or since.
    ["Supper with Celai", "Supper with Celai and Celia", names, "Celia", false],
    ["Supper with Celai and Celia", "Supper with Celia", names, "Celia", false],
    // Somebody else altogether.
    ["Supper with Celai", "Supper with Lorcan", names, "Lorcan", false],
    ["Supper with Ben", "Supper with Bea", ["Ben"], "Bea", false],
    // They go by both, so they are who it was all along.
    ["Supper with Celai", "Supper with Celia", ["Celia Abbott", "Celai"], "Celia", false],
    // They were never in the words, so no slip in those brought them.
    ["Supper by the lake", "Supper with Celia", names, "Celia", false],
  ])("%s → %s", (seen, text, before, now, right) => {
    expect(isPutRight(text, seen)(before, now)).toBe(right);
  });
});
