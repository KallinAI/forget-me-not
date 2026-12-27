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

  it("is not said by what only sounds like such a saying", () => {
    expect(judgedIn("fell flat on my face")).toBeNull();
    expect(judgedIn("landed flat against the wall")).toBeNull();
    expect(judgedIn("not for me but for Dana")).toBeNull();
  });
});
