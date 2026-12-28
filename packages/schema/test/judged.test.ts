import { describe, expect, it } from "vitest";
import { judgedIn } from "../src/judged.ts";

/** What people say about how something was, and what that comes to. */
describe("how something was", () => {
  it("is known from a word of praise, or of the other sort", () => {
    expect(judgedIn("loved it")).toBe("loved");
    expect(judgedIn("really good")).toBe("liked");
    expect(judgedIn("nothing special")).toBe("fine");
    expect(judgedIn("kind of bland")).toBe("disliked");
    expect(judgedIn("on the way home")).toBeNull();
  });

  it("is known from the word bad, but not where that is said of something else", () => {
    for (const words of ["bad", "really bad", "it was bad", "pretty bad, sadly", "tasted bad", "was so bad"]) expect([words, judgedIn(words)]).toEqual([words, "disliked"]);
    for (const words of ["not bad", "not too bad", "not bad at all", "not half bad", "wasn't bad", "wasnt that bad", "not a bad book"]) expect([words, judgedIn(words)]).toEqual([words, "liked"]);
    for (const words of ["too bad they close at noon", "my bad", "we felt bad for the goose", "wanted it so bad", "the milk went bad", "a bad back", "a bad dream"]) expect([words, judgedIn(words)]).toEqual([words, null]);
    expect(judgedIn("wasn't as bad as we feared")).toBeNull();
    expect(judgedIn("bad, but funny")).toBe("unclear");
  });

  it("is up to you when it is turned around", () => {
    for (const words of ["not good", "wasn't great", "it could have been good", "solid, but slow"]) expect(judgedIn(words), words).toBe("unclear");
  });

  it("is known from a whole saying, whatever is turned around in it", () => {
    expect(judgedIn("nothing has ever tasted that good")).toBe("loved");
    expect(judgedIn("never had better")).toBe("loved");
    expect(judgedIn("could not have been better")).toBe("loved");
    expect(judgedIn("better than they sound")).toBe("liked");
    expect(judgedIn("better than expected")).toBe("liked");
    expect(judgedIn("regretted it by two")).toBe("disliked");
    expect(judgedIn("regreted it by 2")).toBe("disliked");
    expect(judgedIn("I can't stand a single person in it")).toBe("disliked");
    expect(judgedIn("cant stand it")).toBe("disliked");
    expect(judgedIn("the jokes fell a little flat")).toBe("disliked");
    expect(judgedIn("The songs land flat.")).toBe("disliked");
    expect(judgedIn("not really my thing, but the songs are good")).toBe("disliked");
    expect(judgedIn("it didn't do much for me")).toBe("disliked");
    expect(judgedIn("a waste of an evening")).toBe("disliked");
    expect(judgedIn("that hit the spot")).toBe("liked");
    expect(judgedIn("couldn't put it down")).toBe("loved");
  });

  it("is known from a favorite of yours", () => {
    for (const words of [
      "one of my favorite games ever",
      "our all-time favorite",
      "an all time favorite",
      "Still my favourite soup.",
      "a new favorite!",
      "an old favorite of mine",
      "our favorite place in town",
      "my favorite, by far",
      "might be my new favorite",
      "one of my favorite board games, and Dana hates it",
      "my favorite Tim Burton movie, but it was too late for it",
      "not just my favorite, everybody's",
      "one of my favorites this year",
      "my favorite thing on the menu",
    ])
      expect(judgedIn(words), words).toBe("loved");
  });

  it("is not known from the favorite of somebody else, or from what was the best of it", () => {
    for (const words of [
      "Dana's favorite",
      "Dana’s all time favorite",
      "one of my dad's favorites",
      "his favorite movie",
      "a favorite of Dana's",
      "a favorite with the kids",
      "not my favorite",
      "not really one of my favorites",
      "wasnt my favorite",
      "used to be my favorite",
      "no longer my favorite game",
      "my least favorite",
      "my favorite part was the end",
      "my favorite character in it",
      "my favorite thing about it",
      "my favorite was the last one",
      "my favorite movie ever is another one",
      "with my favorite cousin",
      "at my favorite diner",
      "at one of my favorite places",
      "in my favorite movie theater",
      "by my favorite author",
      "better than my favorite",
    ])
      expect(judgedIn(words), words).toBeNull();
  });

  it("is only known from a favorite among what it is itself", () => {
    expect(judgedIn("one of my favorite books", "work")).toBe("loved");
    expect(judgedIn("one of my favorite books", "place")).toBeNull();
    expect(judgedIn("my favorite diner", "dish")).toBeNull();
    expect(judgedIn("my favorite movie theater", "work")).toBeNull();
    expect(judgedIn("my favorite movie theater", "place")).toBe("loved");
    for (const among of ["work", "dish", "place"] as const) expect(judgedIn("my favorite", among)).toBe("loved");
  });

  it("is not said by what only sounds like such a saying", () => {
    expect(judgedIn("fell flat on my face")).toBeNull();
    expect(judgedIn("landed flat against the wall")).toBeNull();
    expect(judgedIn("not for me but for Dana")).toBeNull();
  });
});
