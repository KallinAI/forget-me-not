import { randomUUID } from "node:crypto";
import type { LogDTO } from "@forget-me-not/schema";
import { eq, inArray, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { READING_VERSION, readBetter } from "../src/assist/fill.ts";
import { AssistantProblem } from "../src/assist/provider.ts";
import { media, notes } from "../src/db/schema.ts";
import { answer, at, ctx, day, form, get, labels, lined, plain, said, send, valueOf, work, write } from "./note-bench.ts";

/** What becomes of a long note on the way into the log. */

const LONG =
  "Six hours in the archive today and my eyes are done. Found the letters from the shipyard, which nobody has read since the war. Marta sorted the photos. Then dinner with Dana at Sakura House, the eel was great. We should all go to Lisbon some time. Finished Circe in the bath and started crying a little.";

/** What a model makes of it, asked in each of the ways. */
function lineUp() {
  lined.notes.set("Six hours", [form("Dinner at Sakura House with Dana", { people: ["Dana"], how: "in_person", place: at("Sakura House"), ate: plain("Eel") }), form("Finished Circe", { works: [work("Circe", "book")] })]);
  lined.named.set("Six hours", { people: ["Marta", "Dana"], places: ["Sakura House", "Lisbon"], food: ["eel"], books: ["Circe"] });
  lined.things.set("Six hours", [["Six hours in the archive today", "Long day in the archive"], ["Then dinner with Dana", "Dinner with Dana"], ["Finished Circe in the bath", "Finished Circe"]]);
  // Where nothing was is left out of the answer, and that is no yes.
  lined.when.set("in Lisbon", null);
}

describe("a long note", () => {
  it("becomes an entry for each thing it tells of, in its own words", async () => {
    lineUp();
    lined.company.set("Marta", null);
    const note = await write("2026-02-03", LONG);
    const { entries, asked, notes: written } = await day("2026-02-03");
    // A part of a few words is its own title.
    expect(entries.map(({ title }) => title)).toEqual(["Long day in the archive", "Dinner at Sakura House with Dana", "Finished Circe in the bath and started crying a little"]);
    expect(entries.map(said)).toEqual([["with Marta unknown"], ["with Dana Whitfield in_person", "at Sakura House", "ate Eel liked"], ["read Circe finished"]]);
    expect(entries.map(({ title, body }) => body ?? `${title}.`).join(" ")).toBe(LONG);
    expect(written.find(({ id }) => id === note.id)?.text).toBe(LONG);
    // Who they are comes first. The note does not say how it was with Marta, and nobody makes that up.
    expect(asked.map(({ text }) => text)).toEqual(["Who is Marta?", "How were you with Marta?", 'Is "Dana" Dana Whitfield?']);
    expect(labels(asked[1])).toContain("Only talked about");
    await answer(asked[1], valueOf(asked[1], "Only talked about"));
    expect((await day("2026-02-03")).entries.map(said)[0]).toEqual(["mentioned Marta"]);
  });

  it("stays the way it was written while the model is away, and is read once it is back", async () => {
    lineUp();
    const things = lined.things.get("Six hours") ?? [];
    lined.things.set("Six hours", new AssistantProblem("Away.", { away: true }));
    const note = await write("2026-02-04", LONG);
    expect((await day("2026-02-04")).entries).toMatchObject([{ body: LONG, links: [] }]);
    lined.things.set("Six hours", things);
    await ctx.db.update(notes).set({ readNextAt: null }).where(eq(notes.id, note.id));
    await send("POST", `/api/notes/${note.id}/read`, {});
    await ctx.settled();
    expect((await day("2026-02-04")).entries).toHaveLength(3);
  });

  it("has a book for the one the log has, where the note does not say that it is one", async () => {
    const id = randomUUID();
    await send("PUT", `/api/entries/${randomUUID()}`, { date: "2026-02-17", title: "Piranesi from the library", newThings: [{ id, kind: "work", name: "Piranesi", data: { medium: "book", creators: [] } }], links: [{ thingId: id, role: "read" }] }, 201);
    await ctx.settled();
    lined.notes.set("At the part of Piranesi", [form("Piranesi", { works: [work("Piranesi", "movie")] })]);
    await write("2026-02-18", "At the part of Piranesi where the birds come back.");
    expect((await day("2026-02-18")).entries.map(said)).toEqual([["read Piranesi"]]);
  });

  it("goes back to one entry in just your words", async () => {
    lineUp();
    const note = await write("2026-02-05", LONG);
    expect((await day("2026-02-05")).entries).toHaveLength(3);
    await send("POST", `/api/notes/${note.id}/own-words`, {});
    const { entries, asked } = await day("2026-02-05");
    expect(entries).toMatchObject([{ body: LONG, links: [] }]);
    expect(asked).toEqual([]);
  });
});

describe("two things that a long note tells of in one sentence", () => {
  const COOKING =
    "Baked two loaves before breakfast then simmered the lentils with leeks and garlic: four cups, one spoon, and far too much pepper. The bigger loaf has a crack down the side, so that one stays here with us, and the good one goes in the freezer until somebody turns up who deserves it.";
  /** What a model makes of it: two things it did in the kitchen, whatever the reading calls them. `copied` are the words it gives for the tag. */
  function inTheKitchen({ text = COOKING, titles = ["Morning in the kitchen"], second = ["then simmered the lentils", "Simmered the lentils"], copied = "Baked two loaves before breakfast then simmered the lentils" }: { text?: string; titles?: string[]; second?: [string, string]; copied?: string } = {}) {
    lined.notes.set("Baked two", titles.map((title) => form(title)));
    lined.things.set("Baked two", [["Baked two loaves before breakfast", "Baked two loaves"], second]);
    lined.tags.set(copied, ["cooking"]);
    return text;
  }

  it("are one entry when nothing tells them apart", async () => {
    await write("2026-02-10", inTheKitchen());
    // The reading knew what to call both.
    expect((await day("2026-02-10")).entries).toMatchObject([{ title: "Morning in the kitchen", body: COOKING, tags: ["cooking"] }]);
    // Otherwise it is called after both.
    await write("2026-02-11", inTheKitchen({ titles: ["The loaves", "The lentils"] }));
    expect((await day("2026-02-11")).entries).toMatchObject([{ title: "The loaves and the lentils", body: COOKING, tags: ["cooking"] }]);
  });

  it("are one also when the words for the tag are only about the first", async () => {
    // Baking is a sign of it, and so is what comes "from scratch".
    const text = COOKING.replace("the lentils", "the lentils from scratch");
    await write("2026-02-12", inTheKitchen({ text, copied: "Baked two loaves" }));
    expect((await day("2026-02-12")).entries).toMatchObject([{ body: text, tags: ["cooking"] }]);
  });

  it("stay two when they do not have the same tag", async () => {
    const text = COOKING.replace("then simmered the lentils with leeks and garlic: four cups, one spoon, and far too much pepper", "then swam to the far buoy and back, which took me most of an hour with that current");
    inTheKitchen({ second: ["then swam to the far buoy", "Swam to the far buoy"], copied: "Baked two loaves before breakfast" });
    lined.tags.set("swam to the far buoy", ["exercise"]);
    await write("2026-02-13", text);
    expect((await day("2026-02-13")).entries.map(({ title, tags }) => [title, tags])).toEqual([["Baked two loaves before breakfast", ["cooking"]], ["Swam to the far buoy", ["exercise"]]]);
  });

  it("stay two when somebody was there for one of them", async () => {
    lined.named.set("Baked two", { people: ["Dana"] });
    await write("2026-02-14", inTheKitchen({ text: COOKING.replace("with leeks and garlic", "with Dana") }));
    expect((await day("2026-02-14")).entries.map((entry) => [entry.tags, said(entry)])).toEqual([[["cooking"], []], [["cooking"], ["with Dana Whitfield in_person"]]]);
  });

  it("stay two when each has a sentence of its own, and both have the tag", async () => {
    const text = COOKING.replace("before breakfast then simmered", "before breakfast. Then I simmered");
    await write("2026-02-15", inTheKitchen({ text, second: ["Then I simmered the lentils", "Simmered the lentils"], copied: "Baked two loaves before breakfast. Then I simmered the lentils" }));
    expect((await day("2026-02-15")).entries.map(({ title, tags }) => [title, tags])).toEqual([["Baked two loaves before breakfast", ["cooking"]], ["Simmered the lentils", ["cooking"]]]);
  });

  it("are one again where an older version had cut them in two", async () => {
    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    // It had no tag that both of them share.
    lined.when.set("The writer cooked", null);
    lined.tags.clear();
    const cut = await write(yesterday, inTheKitchen({ copied: "of no part of it" }));
    // Here somebody was there for the second half.
    lined.named.set("Baked two", { people: ["Dana"] });
    const apart = await write(yesterday, inTheKitchen({ text: COOKING.replace("with leeks and garlic", "with Dana"), copied: "of no part of it" }));
    expect((await day(yesterday)).entries.map((entry) => [entry.title, said(entry)])).toEqual([
      ["Baked two loaves before breakfast", []],
      ["Simmered the lentils", []],
      ["Baked two loaves before breakfast", []],
      ["Simmered the lentils", ["with Dana Whitfield in_person"]],
    ]);
    expect(await readBetter(ctx.db)).toBe(0);
    await ctx.db.update(notes).set({ readVersion: 14, updatedAt: sql`${notes.updatedAt}` }).where(inArray(notes.id, [cut.id, apart.id]));
    lined.when.delete("The writer cooked");
    inTheKitchen();
    expect(await readBetter(ctx.db)).toBe(1);
    await ctx.settled();
    expect((await day(yesterday)).entries).toContainEqual(expect.objectContaining({ title: "Morning in the kitchen", body: COOKING, tags: ["cooking"] }));
    expect((await day(yesterday)).entries).toHaveLength(3);
    expect(await readBetter(ctx.db)).toBe(0);
  });
});

it("a note that tells of more than ten things is told in its order, and the last of them is the newest", async () => {
  const things = ["Oiled the lock", "Skates sharpened", "Teapot glued", "Tarp folded", "Compost turned", "Drum tuned", "Shelf sanded", "Oar varnished", "Scarf mended", "Kite patched", "Beehive opened"];
  const text = `${things.join(". ")}.`;
  lined.notes.set(text, things.map((thing) => form(thing)));
  await write("2026-02-16", text);
  expect((await day("2026-02-16")).entries.map(({ title }) => title)).toEqual(things);
  const { entries } = await get<LogDTO>("/api/log?from=2026-02-16&to=2026-02-16");
  expect(entries.map(({ title }) => title)).toEqual(things.toReversed());
});

it("notes from before are read again, however they came in", async () => {
  const today = new Date().toISOString().slice(0, 10);
  lineUp();
  const long = await write(today, LONG);
  const short = await write(today, "Did the laundry and called it a day.");
  const spoken = await write(today, null, { attachments: [{ clientId: randomUUID(), kind: "audio", mimeType: "audio/mp4", byteSize: 3, sha256: "a".repeat(64), durationMs: 1000 }] });
  await ctx.db.update(media).set({ transcriptState: "done", transcript: LONG }).where(eq(media.noteId, spoken.id));
  await ctx.db.update(notes).set({ readState: "done", readVersion: READING_VERSION, updatedAt: sql`${notes.updatedAt}` }).where(eq(notes.id, spoken.id));
  expect(await readBetter(ctx.db)).toBe(0);
  // The last before every sort of note was read better.
  await ctx.db.update(notes).set({ readVersion: 11, updatedAt: sql`${notes.updatedAt}` }).where(inArray(notes.id, [long.id, short.id, spoken.id]));
  expect(await readBetter(ctx.db)).toBe(3);
  await ctx.settled();
  const states = await ctx.db.select({ id: notes.id, version: notes.readVersion, state: notes.readState }).from(notes);
  expect(states.filter(({ state }) => state === "done").filter(({ id }) => [long.id, short.id].includes(id)).map(({ version }) => version)).toEqual([READING_VERSION, READING_VERSION]);
  // The phone has not sent its recording yet, and that comes first.
  expect(states.find(({ id }) => id === spoken.id)?.state).toBe("waiting");
  expect(await readBetter(ctx.db)).toBe(0);
});
