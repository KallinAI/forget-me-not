import { describe, expect, it } from "vitest";
import { type EntryAsOpened, entryAsOpened, type EntrySave, entrySave } from "../src/days.ts";
import { type ThingChange, thingChange, type ThingSays } from "../src/lists.ts";
import { onTopOf, thingOnTopOf } from "../src/onTop.ts";

/** What you change about an entry goes on top of what became of it while you had it open. */

const id = (name: string) => `00000000-0000-4000-8000-${[...name].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 1e12, 7).toString().padStart(12, "0")}`;
const [DANA, THEO, JOES] = ["dana", "theo", "joes"].map(id) as [string, string, string];
const person = (thingId: string, medium: "in_person" | "call" | "unknown" = "in_person") => ({ role: "with" as const, thingId, detail: { medium } });
const photo = (name: string) => ({ id: id(name), kind: "photo" as const, takenAt: "2026-03-01T18:00:00.000Z", latitude: null, longitude: null });

const LUNCH = { date: "2026-03-01", title: "Lunch", body: "Soup and a walk.", tags: ["walk"], tagValues: [], links: [person(DANA)], noteIds: [id("note")], mediaIds: [], photos: [photo("a"), photo("b")], events: [] } satisfies EntrySave;
/** What an entry says after you changed it from `opened` to `yours`, while it became `now`. */
function after(yours: Partial<EntrySave>, now: Partial<EntrySave> = {}, opened: Partial<EntrySave> = {}): EntryAsOpened {
  const was = { ...LUNCH, ...opened };
  const { opened: _, status: __, newThings: ___, photoPeople: ____, ...says } = { opened: null, ...onTopOf(entryAsOpened.parse({ ...was, ...now }), entrySave.parse({ ...was, ...yours, opened: was })) };
  return says;
}

describe("an entry you change", () => {
  it("is what you say when nothing else became of it", () => {
    const yours = { date: "2026-03", title: "Lunch with Dana", body: "Soup.", tags: ["food"], links: [person(DANA, "call"), { role: "at" as const, thingId: JOES, detail: {} }], photos: [photo("b"), photo("c")] };
    expect(after(yours)).toEqual({ ...LUNCH, ...yours });
    expect(after({ title: null, body: "Soup.", links: [], tags: [], photos: [], noteIds: [] })).toEqual({ ...LUNCH, title: null, body: "Soup.", links: [], tags: [], photos: [], noteIds: [] });
  });

  it("replaces everything when the app does not say what it was", () => {
    const { opened: _, ...yours } = entrySave.parse({ ...LUNCH, tags: [] });
    expect(onTopOf(entryAsOpened.parse({ ...LUNCH, body: "Something else" }), yours)).toEqual(yours);
  });

  it("keeps who and what came in meanwhile, next to what you changed", () => {
    const now = { tags: ["walk", "winter"], links: [person(DANA), person(THEO)], photos: [photo("a"), photo("b"), photo("z")] };
    expect(after({ title: "Soup day" }, now)).toEqual({ ...LUNCH, ...now, title: "Soup day" });
    // What you took off is off, and what somebody else took off is not back.
    expect(after({ tags: ["food"], links: [] }, { ...now, photos: [photo("b")] })).toEqual({ ...LUNCH, tags: ["food", "winter"], links: [person(THEO)], photos: [photo("b")] });
    expect(after({ photos: [photo("a")] }, { tags: [] })).toEqual({ ...LUNCH, tags: [], photos: [photo("a")] });
  });

  it("takes your word for how somebody was there", () => {
    const mentioned = { role: "mentioned" as const, thingId: THEO, detail: {} };
    expect(after({ links: [person(DANA), person(THEO)] }, { links: [person(DANA), mentioned] }).links).toEqual([person(DANA), person(THEO)]);
    expect(after({ links: [person(DANA), mentioned] }, { links: [person(DANA), person(THEO, "call")] }).links).toEqual([person(DANA), mentioned]);
    // Somebody you did not touch is there the way they are by now.
    expect(after({ title: "Soup" }, { links: [person(DANA), person(THEO)] }, { links: [person(DANA), mentioned] }).links).toEqual([person(DANA), person(THEO)]);
  });

  it("changes only what you changed about somebody or something", () => {
    const film = (detail: object) => ({ role: "watched" as const, thingId: JOES, detail });
    expect(after({ links: [film({ progress: "finished" })] }, { links: [film({ reaction: "loved" })] }, { links: [film({})] }).links).toEqual([film({ reaction: "loved", progress: "finished" })]);
    expect(after({ links: [film({})] }, { links: [film({ reaction: "loved", season: 2 })] }, { links: [film({ reaction: "loved" })] }).links).toEqual([film({ season: 2 })]);
  });

  it("keeps the details of a tag together", () => {
    const [scarf, mug, record] = ["Scarf", "Mug", "Record"].map((words, set) => ({ tag: "gift", detail: "What it is", words, set })) as [object, object, object];
    const says = (tagValues: object[]) => ({ tags: ["gift"], tagValues: tagValues as NonNullable<EntrySave["tagValues"]> });
    expect(after({ body: "Soup" }, says([scarf, mug]), says([scarf])).tagValues).toEqual([scarf, mug]);
    expect(after(says([scarf, record]), says([scarf, mug]), says([scarf])).tagValues).toEqual([scarf, record]);
    expect(after({ tagValues: undefined }, says([scarf])).tagValues).toBeUndefined();
  });
});

describe("the words of an entry you change", () => {
  const { date: _, ...lunch } = LUNCH;
  const words = (...args: Parameters<typeof after>) => (({ title, body }) => ({ title, body }))(after(...args));

  it("get the title that was made for them meanwhile, unless you gave them one", () => {
    const opened = { title: null, body: "Soup and a walk.\nThen home." };
    expect(words({ body: "Soup and a walk.\nThen home, and a nap." }, { title: "A slow day" }, opened)).toEqual({ title: "A slow day", body: "Soup and a walk.\nThen home, and a nap." });
    expect(words({ title: "Soup" }, { title: "A slow day" }, opened)).toEqual({ title: "Soup", body: opened.body });
    expect(words({ tags: [] }, { title: "A slow day" }, opened)).toEqual({ title: "A slow day", body: opened.body });
  });

  it("are not lost when a few of them have become the title", () => {
    const opened = { title: null, body: "Walk with Dana" };
    const now = { title: "Walk with Dana", body: null };
    expect(words({ title: "Sunday" }, now, opened)).toEqual({ title: "Sunday", body: "Walk with Dana" });
    expect(words({ body: "Walk with Dana, a heron" }, now, opened)).toEqual({ title: null, body: "Walk with Dana, a heron" });
  });

  it("keep what else was written there meanwhile", () => {
    expect(words({ body: "Soup and a long walk." }, { body: `${lunch.body}\n\nCalled Theo later.` })).toEqual({ title: "Lunch", body: "Soup and a long walk.\n\nCalled Theo later." });
    // Both wrote on the same line. Better twice than lost.
    expect(words({ body: "Soup and a long walk." }, { body: "Soup and a short walk." })).toEqual({ title: "Lunch", body: "Soup and a long walk.\n\nSoup and a short walk." });
    // The words of a recording that came in.
    expect(words({ body: "Soup." }, { body: "We had soup." }, { title: null, body: null })).toEqual({ title: null, body: "Soup.\n\nWe had soup." });
  });
});

describe("what is known about somebody, when you change it", () => {
  const THEA: ThingSays = { name: "Thea", aliases: ["Dot"], data: { relationship: "neighbor", notes: "Has a kiln", public: false }, tags: ["street"] };
  const changed = (yours: Partial<ThingChange>, now: Partial<ThingSays> = {}) => thingOnTopOf({ ...THEA, ...now }, thingChange.parse({ ...THEA, ...yours, opened: THEA }));

  it("is what you say when nothing else came to be known", () => {
    const yours = { name: "Theodora", aliases: ["Thea"], data: { notes: "Has two kilns", birthday: "05-02", public: false }, tags: ["pottery"] };
    expect(changed(yours)).toEqual(yours);
    expect(changed({})).toEqual(THEA);
  });

  it("keeps what came to be known meanwhile", () => {
    const now = { name: "Thea Abbott", aliases: ["Dot", "Teddy"], data: { relationship: "landlord", notes: "Has a kiln", birthday: "05-02" }, tags: ["street", "pottery"] };
    expect(changed({ data: { ...THEA.data, notes: "Has two kilns" } }, now)).toEqual({ ...now, data: { ...now.data, notes: "Has two kilns" } });
    expect(changed({ name: "Theodora", aliases: [], tags: ["street", "choir"] }, now)).toEqual({ ...now, name: "Theodora", aliases: ["Teddy"], tags: ["street", "choir", "pottery"] });
  });

  it("takes out only what still stands there", () => {
    expect(changed({ data: { public: false } }, { data: { relationship: "landlord", notes: "Has a kiln" } }).data).toEqual({ relationship: "landlord" });
  });

  it("is replaced by an app that does not say what it was", () => {
    const { opened: _, ...yours } = thingChange.parse({ name: "Thea", data: {} });
    expect(thingOnTopOf(THEA, yours)).toEqual({ name: "Thea", aliases: [], data: {}, tags: [] });
  });
});
