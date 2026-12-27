import { randomUUID } from "node:crypto";
import { type DaySummaryDTO, type EntryDTO, entrySave, type EntrySave, localDay, type LogDTO, type QuestionQueueDTO, type TagPageDTO, type ThingDTO } from "@forget-me-not/schema";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { daysToGoOver } from "../src/assist/night.ts";
import { AssistantProblem } from "../src/assist/provider.ts";
import { readByHand } from "../src/byHand.ts";
import { notes } from "../src/db/schema.ts";
import { saveEntry } from "../src/entries.ts";
import { collectLog } from "../src/export/log.ts";
import { mergePeople } from "../src/people.ts";
import { answer, at, change, changed, ctx, day, details, elsewhen, entryNow, form, get, holdModel, known, labels, lined, listsNow, names, other, ownerId, plain, read, said, save, send, shapes, valueOf, work } from "./note-bench.ts";

/**
 * Entries that you write by hand are filled in like notes. What you put on them
 * yourself stays the way you put it, whatever the assistant makes of the words.
 */

const with_ = (name: string, detail: object = { medium: "in_person" }) => ({ role: "with" as const, thingId: known[name] ?? name, detail });
const PHOTO = { id: "7b1c2f7e-5a5e-4d5c-9b1e-2f3a4b5c6d7e", kind: "photo" as const, takenAt: "2026-03-01T20:00:00.000Z", latitude: null, longitude: null };

const notesOf = (entryId: string) => ctx.db.select().from(notes).where(eq(notes.clientId, entryId));

const KITES = "Tessa brought the red one that her uncle Anselm built, and gave me a spool of line for it. Plum cake out of the tin, and Boggle until the wind came back.";
/** The kite festival, the way a model would read it. */
function lineUpKites() {
  lined.notes.set("Kites at last", [
    form("The kite festival", { people: ["Tessa"], how: "in_person", ate: plain("plum cake"), works: [work("Boggle", "game")] }),
  ]);
  lined.named.set("Kites at last", { people: ["Tessa", "Anselm"] });
  // He only comes up.
  elsewhen.add("Anselm");
  lined.tags.set("Kites at last", ["gift"]);
  lined.details.set("Kites at last", { "What it is": ["a spool of line"], From: ["Tessa"], To: ["me"] });
}

describe("an entry you write by hand", () => {
  it("is filled in like a note, and keeps what you put there", async () => {
    lineUpKites();
    const hill = randomUUID();
    const id = randomUUID();
    const mine: EntrySave = {
      date: "2026-03-01",
      title: "Kites at last",
      body: KITES,
      tags: ["outdoors"],
      newThings: [{ id: hill, kind: "place", name: "Wexcombe Hill" }],
      links: [{ role: "at", thingId: hill, detail: { reaction: "loved" } }, with_("Dana Whitfield")],
      photos: [PHOTO],
      timezone: "America/Denver",
    };
    const open = holdModel();
    const saved = await send<EntryDTO>("PUT", `/api/entries/${id}`, mine, 201);
    // At first it is what you wrote, and says that there is more to come.
    expect(saved).toMatchObject({ id, title: "Kites at last", body: KITES, tags: ["outdoors"], filledIn: false, sources: { notes: [{ byHand: true, reading: "waiting", timezone: "America/Denver", day: "2026-03-01" }] } });
    expect(said(saved)).toEqual(["at Wexcombe Hill loved", "with Dana Whitfield in_person"]);

    open();
    await ctx.settled();
    const entry = await entryNow(id);
    expect(entry).toMatchObject({ id, title: "Kites at last", body: KITES, tags: ["gift", "outdoors"], filledIn: true, sources: { notes: [{ reading: "done" }], photos: [{ id: PHOTO.id }] } });
    expect(said(entry)).toEqual(["at Wexcombe Hill loved", "with Dana Whitfield in_person", "with Tessa in_person", "ate Plum cake", "played Boggle", "mentioned Anselm"]);
    expect(details(entry)).toEqual(["What it is: spool of line", "From: [Tessa]", "To: me"]);
    // It is still one entry, and the plum cake is what there was on the hill.
    expect((await day("2026-03-01")).entries.map(({ id: its }) => its)).toEqual([id]);
    const cake = (await get<ThingDTO[]>("/api/things")).find(({ name }) => name === "Plum cake");
    expect(cake?.place?.name).toBe("Wexcombe Hill");

    // The answer got lost, and the app sends it once more: that undoes nothing.
    await send("PUT", `/api/entries/${id}`, mine, 200);
    await ctx.settled();
    expect(await entryNow(id)).toEqual(entry);
    expect(await notesOf(id)).toHaveLength(1);
    await send("GET", `/api/entries/${id}`, undefined, 404, other);
  });

  it("loses only what was added when you want just your words, and can be filled in again", async () => {
    lineUpKites();
    const entry = await save({ date: "2026-03-02", title: "Kites at last", body: KITES, tags: ["outdoors"], links: [with_("Dana Whitfield")], photos: [{ ...PHOTO, id: randomUUID() }] });
    const [note] = entry.sources.notes;
    await send("POST", `/api/notes/${note?.id}/own-words`);
    const own = await entryNow(entry.id);
    expect(own).toMatchObject({ title: "Kites at last", body: KITES, tags: ["outdoors"], tagValues: [], filledIn: false, sources: { notes: [{ reading: "off" }], photos: [{}] } });
    expect(said(own)).toEqual(["with Dana Whitfield in_person"]);

    await send("POST", `/api/notes/${note?.id}/read`);
    await ctx.settled();
    expect(said(await entryNow(entry.id))).toEqual(said(entry));
    expect(await entryNow(entry.id)).toMatchObject({ tags: entry.tags, tagValues: entry.tagValues.map(({ words }) => ({ words })) });
  });

  it("is read again when it says something new, and what you took off stays off", async () => {
    lineUpKites();
    const first = await save({ date: "2026-03-03", title: "Kites at last", body: KITES, links: [with_("Dana Whitfield")] });
    expect(said(first)).toContain("with Tessa in_person");
    expect(first.tags).toEqual(["gift"]);

    // Without a new word in it, it is yours the way you leave it.
    const off = await change(first, { links: first.links.filter(({ thing }) => thing.name !== "Tessa").map(({ role, detail, thing }) => ({ role, detail, thingId: thing.id })), tags: [], tagValues: [] });
    expect(off).toMatchObject({ tags: [], filledIn: false, sources: { notes: [{ reading: "done" }] } });
    expect(said(off)).toEqual(["with Dana Whitfield in_person", "ate Plum cake", "played Boggle", "mentioned Anselm"]);

    lined.notes.set("Kites at last", [form("The kite festival", { people: ["Tessa", "Ronan"], how: "in_person", ate: plain("plum cake") })]);
    const more = await change(off, { body: `${KITES} Then Ronan came by with soup.` });
    expect(more).toMatchObject({ body: `${KITES} Then Ronan came by with soup.`, tags: [], filledIn: true, sources: { notes: [{ reading: "done", text: `Kites at last\n\n${KITES} Then Ronan came by with soup.` }] } });
    // Ronan is new. Tessa is not back, and Boggle is still there, though this time the model overlooked it.
    expect(said(more)).toEqual(["with Dana Whitfield in_person", "ate Plum cake", "played Boggle", "mentioned Anselm", "with Ronan in_person"]);

    // You can still put her there yourself.
    const tessa = first.links.find(({ thing }) => thing.name === "Tessa")?.thing.id ?? "";
    const back = await change(more, { newThings: [{ id: tessa, kind: "person", name: "Tessa" }], links: [...more.links.map(({ role, detail, thing }) => ({ role, detail, thingId: thing.id })), { role: "with", thingId: tessa, detail: { medium: "in_person" } }] });
    expect(said(back)).toContain("with Tessa in_person");
    const [note] = await notesOf(first.id);
    expect(note?.given?.off).toEqual([]);
  });

  it("keeps what came in while you had it open", async () => {
    lineUpKites();
    const open = holdModel();
    const id = randomUUID();
    const saved = await send<EntryDTO>("PUT", `/api/entries/${id}`, { date: "2026-03-04", title: "Kites at last", body: KITES, links: [with_("Dana Whitfield")] }, 201);
    open();
    await ctx.settled();
    // You opened it before anything was filled in, and only add a tag.
    await send("PUT", `/api/entries/${id}`, changed(saved, { tags: ["windy"] }), 200);
    await ctx.settled();
    const entry = await entryNow(id);
    expect(entry.tags).toEqual(["gift", "windy"]);
    expect(said(entry)).toEqual(["with Dana Whitfield in_person", "with Tessa in_person", "ate Plum cake", "played Boggle", "mentioned Anselm"]);
    expect(entry.tagValues).toHaveLength(3);
  });

  it("is filled in all the same when you change it while it is being read", async () => {
    lineUpKites();
    const open = holdModel();
    const id = randomUUID();
    const saved = await send<EntryDTO>("PUT", `/api/entries/${id}`, { date: "2026-03-05", title: "Kites at last", body: KITES }, 201);
    await expect.poll(() => shapes.length).toBeGreaterThan(0);
    await send("PUT", `/api/entries/${id}`, changed(saved, { links: [with_("Sam Reyes")], body: `${KITES} Home by six.` }), 200);
    open();
    await ctx.settled();
    const entry = await entryNow(id);
    expect(entry).toMatchObject({ body: `${KITES} Home by six.`, filledIn: true, sources: { notes: [{ reading: "done" }] } });
    expect(said(entry)).toEqual(["with Sam Reyes in_person", "with Tessa in_person", "ate Plum cake", "played Boggle", "mentioned Anselm"]);
  });

  it("gets a title when it has none, and keeps that one", async () => {
    const body = "Tarred the roof of the shed all day, from the ladder and then from the plank. Dana held the ladder and told me what I was doing wrong.";
    lined.notes.set("Tarred the roof", [form("Tarring the shed roof", { people: ["Dana"], how: "in_person" })]);
    const entry = await save({ date: "2026-03-06", body });
    expect(entry).toMatchObject({ title: "Tarring the shed roof", body, filledIn: true, sources: { notes: [{ text: body }] } });
    // The title is none of your words, so it is not read as if you had said it.
    lined.notes.set("Tarred the roof", [form("Another title", { people: ["Dana"], how: "in_person" })]);
    const more = await change(entry, { body: `${body} My knees hurt.` });
    expect(more).toMatchObject({ title: "Tarring the shed roof", sources: { notes: [{ text: `${body} My knees hurt.` }] } });
    expect((await change(more, { title: "The shed" })).title).toBe("The shed");

    // A short one stays where you typed it, with no title made out of it.
    lined.notes.set("Pruned the pear", [form("Pruned the pear tree")]);
    expect(await save({ date: "2026-03-06", body: "Pruned the pear tree" })).toMatchObject({ title: null, body: "Pruned the pear tree", filledIn: false });
    lined.notes.set("Pruned the plum", [form("Pruned the plum tree")]);
    expect(await save({ date: "2026-03-06", title: "Pruned the plum tree" })).toMatchObject({ title: "Pruned the plum tree", body: null, filledIn: false });
  });

  it("means whoever and wherever you put there", async () => {
    lined.notes.set("Rowed out with Sam", [form("Rowed out with Sam", { people: ["Sam"], how: "in_person", ate: plain("herring") })]);
    const entry = await save({ date: "2026-03-07", title: "Rowed out with Sam, herring for lunch", links: [with_("Sam Reyes"), { role: "at", thingId: known["Joe's Diner"] ?? "" }] });
    // There are two Sams in the log, and you said which.
    expect(said(entry)).toEqual(["with Sam Reyes in_person", "at Joe's Diner", "ate Herring"]);
    expect((await day("2026-03-07")).asked).toEqual([]);

    // Where nobody says, it is asked like in a note.
    const open = await save({ date: "2026-03-08", title: "Rowed out with Sam again, herring for lunch" });
    const [question] = (await day("2026-03-08")).asked;
    expect(question).toMatchObject({ kind: "which", entryId: open.id });
    expect(labels(question)).toEqual(expect.arrayContaining([expect.stringContaining("Sam Reyes"), expect.stringContaining("Sam Okafor")]));
    await answer(question, valueOf(question, "Sam Okafor") || valueOf(question, "Yes"));
    expect((await day("2026-03-08")).asked).toEqual([]);
  });

  it("only asks which one a name means, never what you left out", async () => {
    lined.notes.set("Dinner at", [form("Dinner", { place: at("Joe's"), ate: plain("pancakes") })]);
    await save({ date: "2026-03-09", title: "Dinner at Joe's, pancakes" });
    expect((await day("2026-03-09")).asked).toEqual([]);
  });

  it("leaves the details of a tag to you once you filled them in", async () => {
    lined.notes.set("Birthday tea", [form("Birthday tea", { people: ["Dana"], how: "in_person" })]);
    lined.tags.set("Birthday tea", ["gift"]);
    lined.details.set("Birthday tea", { "What it is": ["a hat"], From: ["Dana"], To: ["me"] });
    const mine = await save({ date: "2026-03-10", title: "Birthday tea, and a hat", tags: ["gift"], links: [with_("Dana Whitfield")], tagValues: [{ tag: "gift", detail: "What it is", words: "straw hat" }] });
    expect(details(mine)).toEqual(["What it is: straw hat"]);
    expect(mine.filledIn).toBe(false);
    // The tag alone is an invitation to say more about it.
    lined.notes.set("Late lunch", [form("Late lunch", { people: ["Dana"], how: "in_person" })]);
    lined.details.set("Late lunch", { "What it is": ["a hat"], From: ["Dana"], To: ["me"] });
    const its = await save({ date: "2026-03-11", title: "Late lunch, and a hat from Dana", tags: ["gift"], links: [with_("Dana Whitfield")] });
    expect(details(its)).toEqual(["What it is: hat", "From: [Dana Whitfield]", "To: me"]);
    expect(its.filledIn).toBe(true);
    // What you clear stays clear.
    const cleared = await change(its, { tagValues: [], body: "It rained." });
    expect(cleared).toMatchObject({ tags: ["gift"], tagValues: [], sources: { notes: [{ reading: "done" }] } });
    expect((await get<TagPageDTO>("/api/tags/gift")).items.map(({ id }) => id)).toContain(its.id);
  });

  it("stays as it is without words", async () => {
    const wordless = await save({ date: "2026-03-12", links: [with_("Dana Whitfield")] });
    expect(wordless).toMatchObject({ filledIn: false, sources: { notes: [] } });
    expect(read).toEqual([]);
  });

  it("is filled in whatever its date, and is on no day by that", async () => {
    lineUpKites();
    const now = localDay(new Date(), "America/Denver");
    for (const date of ["2026-03", "2024", "unknown"]) {
      const entry = await save({ date, title: "Kites at last", body: KITES, links: [with_("Dana Whitfield")], timezone: "America/Denver" });
      // Its note only says when you wrote it.
      expect(entry).toMatchObject({ date, title: "Kites at last", body: KITES, tags: ["gift"], filledIn: true, sources: { notes: [{ byHand: true, reading: "done", day: now }] } });
      expect(said(entry)).toEqual(["with Dana Whitfield in_person", "with Tessa in_person", "ate Plum cake", "played Boggle", "mentioned Anselm"]);
    }
    expect((await day(now)).entries).toEqual([]);
    expect((await get<DaySummaryDTO[]>("/api/days")).map(({ date }) => date)).not.toContain(now);
    expect((await get<LogDTO>("/api/log?q=kites")).texts).toEqual([]);

    // The same when one loses its whole date later on: nothing speaks of the day it was on.
    const entry = await save({ date: "2026-03-13", title: "Kites at last", body: KITES });
    lined.notes.set("Kites at last", [form("The kite festival", { people: ["Tessa", "Greta"], how: "in_person" })]);
    const moved = await change(entry, { date: "2026", body: `${KITES} Greta ran with it.` });
    expect(moved).toMatchObject({ date: "2026", sources: { notes: [{ reading: "done" }] } });
    expect(said(moved).toSorted()).toEqual([...said(entry), "with Greta in_person"].toSorted());
    expect((await get<DaySummaryDTO[]>("/api/days")).map(({ date }) => date)).not.toContain("2026-03-13");
    expect((await get<LogDTO>("/api/log?q=kites")).texts).toEqual([]);
  });

  it("asks right away what is open about one that is on no day, and settles it by none", async () => {
    const now = localDay(new Date(), "UTC");
    const asked = async () => (await get<QuestionQueueDTO>("/api/questions")).questions;
    // Today you were with one of the two.
    await save({ date: now, title: "Swept the jetty", links: [with_("Sam Okafor")], timezone: "UTC" });
    lined.notes.set("Rowed out with Sam", [form("Rowed out with Sam", { people: ["Sam"], how: "in_person" })]);
    const entry = await save({ date: "2017", title: "Rowed out with Sam to the island", timezone: "UTC" });
    expect((await day(now)).asked).toEqual([]);
    const [question, ...others] = (await asked()).filter(({ entryId }) => entryId === entry.id);
    expect(others).toEqual([]);
    expect(labels(question)).toEqual(expect.arrayContaining([expect.stringContaining("Sam Reyes"), expect.stringContaining("Sam Okafor")]));
    await answer(question, "Sam Reyes");
    expect(said(await entryNow(entry.id))).toEqual(["with Sam Reyes in_person"]);
    expect((await asked()).filter(({ entryId }) => entryId === entry.id)).toEqual([]);
  });

  it("leaves alone the day it was written on", async () => {
    const [today, later] = [localDay(new Date(), "UTC"), new Date(Date.now() + 36 * 3_600_000)];
    const due = async () => (await daysToGoOver(ctx.db, { quietMs: 0, ownerId, now: later })).map((one) => one.day);
    await save({ date: "2026-03-20", title: "Sharpened the skates", timezone: "UTC" });
    expect(await due()).toContain("2026-03-20");
    const before = await due();
    await save({ date: "unknown", title: "Sharpened the oars", timezone: "UTC" });
    expect(await due()).toEqual(before);
    // "Today" says nothing about anybody's birthday there.
    await save({ date: "2016-05", title: "Today is Dana Whitfield's birthday", timezone: "UTC" });
    expect((await get<ThingDTO[]>("/api/things")).find(({ name }) => name === "Dana Whitfield")?.data).not.toHaveProperty("birthday");
    expect((await day(today)).asked).toEqual([]);
  });

  it("is read as soon as there is something to read, and once more when that did not work", async () => {
    lineUpKites();
    const entry = await save({ date: "2026-03-18", links: [with_("Dana Whitfield")] });
    lined.notes.set("Kites at last", new AssistantProblem("Not a form."));
    const told = await change(entry, { title: "Kites at last", body: KITES });
    expect(told).toMatchObject({ title: "Kites at last", filledIn: false, sources: { notes: [{ byHand: true, reading: "waiting" }] } });
    const setBack = () => ctx.db.update(notes).set({ readNextAt: null });
    for (let more = 0; more < 2; more += 1) {
      await setBack();
      await ctx.settled();
    }
    const [note] = (await entryNow(entry.id)).sources.notes;
    expect(note?.reading).toBe("failed");
    // It is an entry of yours by now, and what you put there is known.
    await change(await entryNow(entry.id), { tags: ["windy"] });
    lineUpKites();
    await send("POST", `/api/notes/${note?.id}/read`);
    await ctx.settled();
    const read = await entryNow(entry.id);
    expect(read).toMatchObject({ tags: ["gift", "windy"], filledIn: true, sources: { notes: [{ reading: "done" }] } });
    expect(said(read)).toEqual(["with Dana Whitfield in_person", "with Tessa in_person", "ate Plum cake", "played Boggle", "mentioned Anselm"]);
  });

  it("is one record in an export, and no note", async () => {
    const entry = await save({ date: "2026-03-19", title: "Glued the wobbly chair" });
    expect(entry.sources.notes).toMatchObject([{ byHand: true }]);
    const { records } = await collectLog(ctx.db, ownerId, ctx.env.UPLOADS_DIR);
    expect(records.filter((record) => JSON.stringify(record).includes("wobbly chair"))).toMatchObject([{ type: "entry", id: entry.id, title: "Glued the wobbly chair" }]);
    expect(JSON.stringify(records)).not.toContain("given");
  });

  it("puts on a list what it asks for, and stays an entry", async () => {
    await send("PUT", `/api/lists/${randomUUID()}`, { name: "Hardware store", description: null, ranked: false, ticksOff: true, suggests: null });
    lined.lists.set("twine", [{ name: "twine", kind: "other", list: "Hardware store" }]);
    const entry = await save({ date: "2026-03-14", title: "Add twine to the hardware store list" });
    expect((await listsNow()).find(({ name }) => name === "Hardware store")).toMatchObject({ count: 1 });
    expect(entry).toMatchObject({ title: "Add twine to the hardware store list", filledIn: false, sources: { notes: [{ reading: "done" }] } });
  });

  it("goes with its note, and comes back as the same one", async () => {
    lineUpKites();
    const entry = await save({ date: "2026-03-15", title: "Kites at last", body: KITES, tags: ["outdoors"], links: [with_("Dana Whitfield")] });
    await send("DELETE", `/api/entries/${entry.id}`);
    const gone = await day("2026-03-15");
    expect(gone.entries).toEqual([]);
    expect(gone.notes).toMatchObject([{ status: "dismissed", byHand: true }]);
    await send("PATCH", `/api/notes/${gone.notes[0]?.id}`, { status: "inbox" });
    await ctx.settled();
    const back = await entryNow(entry.id);
    expect(back).toMatchObject({ title: "Kites at last", body: KITES, tags: ["gift", "outdoors"], filledIn: true });
    expect(said(back)).toEqual(said(entry));

    // Deleted on one device and saved on another that still had it open: it is there again, once.
    await send("DELETE", `/api/entries/${entry.id}`);
    const again = await save(changed(back, { body: `${KITES} Twice.` }), entry.id);
    expect(again).toMatchObject({ body: `${KITES} Twice.`, sources: { notes: [{ byHand: true }] } });
    expect(await notesOf(entry.id)).toHaveLength(1);
  });

  it("keeps for good what you said is right", async () => {
    lineUpKites();
    const entry = await save({ date: "2026-03-16", title: "Kites at last", body: KITES });
    await send("POST", `/api/entries/${entry.id}/right`);
    lined.notes.set("Kites at last", [form("The kite festival")]);
    lined.named.clear();
    lined.tags.clear();
    const more = await change(await entryNow(entry.id), { body: `${KITES} Sunburnt.` });
    expect(said(more)).toEqual(said(entry));
    expect(more).toMatchObject({ tags: ["gift"], filledIn: false });
  });

  it("is about the same person when two turn out to be one", async () => {
    const [tess, tessa] = [randomUUID(), randomUUID()];
    lined.notes.set("Skated with Tess", [form("Skated", { people: ["Tess"], how: "in_person" })]);
    const entry = await save({
      date: "2026-03-17",
      title: "Skated with Tess and Tessa Marsh",
      newThings: [{ id: tess, kind: "person", name: "Tess" }, { id: tessa, kind: "person", name: "Tessa Marsh" }],
      links: [with_(tess), with_(tessa)],
    });
    await ctx.db.transaction((tx) => mergePeople(tx, ownerId, tess, tessa));
    await send("POST", `/api/notes/${entry.sources.notes[0]?.id}/own-words`);
    expect(said(await entryNow(entry.id))).toEqual(["with Tessa Marsh in_person"]);
  });

  it("is read when it was there before those were read, once", async () => {
    lineUpKites();
    const [old, month] = [randomUUID(), randomUUID()];
    // One without words has nothing to say.
    await saveEntry(ctx.db, ownerId, randomUUID(), entrySave.parse({ date: "2026-02-01", links: [with_("Dana Whitfield")] }));
    for (const [id, date] of [[old, "2026-02-01"], [month, "2026-02"]] as const) {
      await saveEntry(ctx.db, ownerId, id, entrySave.parse({ date, title: "Kites at last", body: KITES, tags: ["outdoors"], links: [with_("Dana Whitfield")] }));
    }
    expect(await readByHand(ctx.db)).toBe(2);
    await ctx.settled();
    for (const id of [old, month]) {
      const entry = await entryNow(id);
      expect(entry).toMatchObject({ title: "Kites at last", body: KITES, tags: ["gift", "outdoors"], filledIn: true });
      expect(said(entry)).toEqual(["with Dana Whitfield in_person", "with Tessa in_person", "ate Plum cake", "played Boggle", "mentioned Anselm"]);
    }
    expect(await readByHand(ctx.db)).toBe(0);
    expect(await names()).toContain("Tessa");
  });
});
