import { randomUUID } from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { READING_VERSION, readBetter } from "../src/assist/fill.ts";
import { AssistantProblem } from "../src/assist/provider.ts";
import { media, notes } from "../src/db/schema.ts";
import { answer, at, ctx, day, form, labels, lined, plain, said, send, valueOf, work, write } from "./note-bench.ts";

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
  await ctx.db.update(notes).set({ readVersion: 13, updatedAt: sql`${notes.updatedAt}` }).where(inArray(notes.id, [long.id, short.id, spoken.id]));
  expect(await readBetter(ctx.db)).toBe(3);
  await ctx.settled();
  const states = await ctx.db.select({ id: notes.id, version: notes.readVersion, state: notes.readState }).from(notes);
  expect(states.filter(({ state }) => state === "done").filter(({ id }) => [long.id, short.id].includes(id)).map(({ version }) => version)).toEqual([READING_VERSION, READING_VERSION]);
  // The phone has not sent its recording yet, and that comes first.
  expect(states.find(({ id }) => id === spoken.id)?.state).toBe("waiting");
  expect(await readBetter(ctx.db)).toBe(0);
});
