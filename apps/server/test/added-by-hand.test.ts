import { randomBytes, randomUUID } from "node:crypto";
import { type AskedDTO, type BirthdayDTO, type DaySummaryDTO, type EntryDTO, entrySave, type EntrySave, type ListPageDTO, type LogDTO, type NoteUploadResult, type ThingDTO } from "@forget-me-not/schema";
import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { asJustWritten } from "../src/assist/logTrial.ts";
import { goOver } from "../src/assist/night.ts";
import { readBetter } from "../src/assist/fill.ts";
import { readAdded } from "../src/byHand.ts";
import { entries, notes } from "../src/db/schema.ts";
import { saveEntry } from "../src/entries.ts";
import { collectLog } from "../src/export/log.ts";
import { readGoodreads } from "../src/import/goodreads.ts";
import { importRecordsOf } from "../src/import/load.ts";
import { transcribeNext } from "../src/transcribe.ts";
import { BASE_URL } from "./helpers.ts";
import { answer, assistant, at, change, changed, cookie, ctx, day, entryNow, form, get, heard, holdModel, known, lined, listsNow, names, ownerId, plain, read, said, save, send, sureOf, valueOf, work, write } from "./note-bench.ts";

/**
 * What you add to an entry that came of a note is read like a note. What you
 * left on it stays the way it is, what you took off stays off, and the note
 * still says what it always did.
 */

const ABBOTT = randomUUID();
const BOAT = "Mended the rowboat with Ronan";
const MORE = "Odette brought ginger beer, and we played Qwirkle on the jetty.";
/** The rowboat, the way a model would read it with what was added. */
const lineUpBoat = () => lined.notes.set(BOAT, [form("Mending the rowboat", { people: ["Ronan", "Odette"], how: "in_person", drank: plain("ginger beer"), works: [work("Qwirkle", "game")] })]);

/** Writes a note, and gives back the entry it is. */
async function told(date: string, text: string | null, more?: object): Promise<EntryDTO> {
  const { id } = await write(date, text, more);
  const entry = (await day(date)).entries.find(({ sources }) => sources.notes.some((note) => note.id === id));
  if (!entry) throw new Error("the note is no entry");
  return entry;
}
const withPeople = (text: string, ...people: string[]) => lined.notes.set(text, [form(text, { people, how: "in_person" })]);
/** Changes an entry the way that was saved before any of this was kept. */
async function changeAsBefore(entry: EntryDTO, some: Partial<EntrySave>): Promise<void> {
  const { opened: _, ...asIs } = changed(entry, some);
  await saveEntry(ctx.db, ownerId, entry.id, entrySave.parse(asIs));
}
/** Makes another entry part of one, as the app does it: with its words, and everything it has and was made of. That one goes once this is saved. */
async function makePartOf(entry: EntryDTO, other: EntryDTO, { body = [entry.body, other.title, other.body].filter(Boolean).join("\n\n"), ...some }: Partial<EntrySave> = {}): Promise<EntryDTO> {
  const its = (one: EntryDTO) => one.sources.notes.map(({ id }) => id);
  const saved = await change(entry, { body, links: [...(linksOf(entry) ?? []), ...(linksOf(other) ?? [])], tags: [...new Set([...entry.tags, ...other.tags])], noteIds: [...its(entry), ...its(other)], ...some });
  const { status } = await ctx.app.request(`/api/entries/${other.id}`, { method: "DELETE", headers: { cookie, origin: BASE_URL } });
  expect([200, 404]).toContain(status);
  await ctx.settled();
  return entryNow(saved.id);
}
const linksOf = (entry: EntryDTO, ...without: string[]): EntrySave["links"] => entry.links.filter(({ thing }) => !without.includes(thing.name)).map(({ role, detail, thing }) => ({ role, detail, thingId: thing.id }));
const noteOf = (entry: EntryDTO | undefined) => entry?.sources.notes[0];
const rowOf = async (entry: EntryDTO) => (await ctx.db.select().from(notes).where(eq(notes.id, noteOf(entry)?.id ?? "")))[0];
const justWords = async (entry: EntryDTO) => {
  await send("POST", `/api/notes/${noteOf(entry)?.id}/own-words`);
  return entryNow(entry.id);
};
const readAgain = async (entry: EntryDTO) => {
  await send("POST", `/api/notes/${noteOf(entry)?.id}/read`);
  await ctx.settled();
  return entryNow(entry.id);
};
const putBack = async (entry: EntryDTO) => {
  await send("PATCH", `/api/notes/${noteOf(entry)?.id}`, { status: "inbox" });
  await ctx.settled();
  return entryNow(entry.id);
};

// Who "Ronan" is was asked and said long ago.
beforeAll(() => sureOf("Ronan"));

describe("words you add to an entry that came of a note", () => {
  it("are read, and everything else stays the way it is", async () => {
    withPeople(BOAT, "Ronan");
    const entry = await told("2026-04-01", BOAT);
    expect(said(entry)).toEqual(["with Ronan in_person"]);

    lineUpBoat();
    const more = await change(entry, { body: MORE });
    expect(read.at(-1)).toBe(`${BOAT}\n${MORE}`);
    expect(more).toMatchObject({ id: entry.id, date: "2026-04-01", title: BOAT, body: MORE, filledIn: true, sources: { notes: [{ id: noteOf(entry)?.id, text: BOAT, changedTo: `${BOAT}\n\n${MORE}`, reading: "done" }] } });
    expect(noteOf(more)).not.toHaveProperty("byHand");
    expect(said(more)).toEqual(["with Ronan in_person", "with Odette in_person", "drank Ginger beer", "played Qwirkle"]);
    // It is one entry of one note, as before.
    const view = await day("2026-04-01");
    expect(view.entries.map(({ id }) => id)).toEqual([entry.id]);
    expect(view.notes).toMatchObject([{ text: BOAT, status: "used", usedIn: [{ title: BOAT }] }]);

    // Only what was added goes, and it can be filled in again.
    const own = await justWords(more);
    expect(own).toMatchObject({ title: BOAT, body: MORE, filledIn: false, sources: { notes: [{ reading: "off", text: BOAT }] } });
    expect(said(own)).toEqual(["with Ronan in_person"]);
    expect(said(await readAgain(own))).toEqual(said(more));
  });

  it("are the only ones that put anything on it", async () => {
    withPeople("Raked leaves with Casimir", "Casimir");
    const entry = await told("2026-04-02", "Raked leaves with Casimir");
    expect(said(entry)).toEqual(["with Casimir in_person"]);
    // Nothing new in it, so there is nothing to read.
    const off = await change(entry, { links: [], tags: ["garden"] });
    expect(off).toMatchObject({ links: [], tags: ["garden"], filledIn: false, sources: { notes: [{ reading: "done" }] } });
    expect(read).toHaveLength(1);
    expect(await names()).not.toContain("Casimir");

    withPeople("Raked leaves with Casimir", "Casimir", "Nadine");
    lined.tags.set("Raked leaves", ["home"]);
    const more = await change(off, { body: "Nadine came with a wheelbarrow." });
    expect(said(more)).toEqual(["with Nadine in_person"]);
    expect(more.tags).toEqual(["garden"]);
    expect((await told("2026-05-17", "Raked leaves once more")).tags).toEqual(["home"]);
    expect(await names()).not.toContain("Casimir");
  });

  it("are the only ones that do so when you changed it before any of that was kept", async () => {
    lined.notes.set("Rehung the gate", [form("The gate", { people: ["Lorcan"], how: "in_person", ate: plain("barley soup") })]);
    const entry = await told("2026-04-03", "Rehung the gate with Lorcan, then barley soup");
    expect(said(entry)).toEqual(["with Lorcan in_person", "ate Barley soup"]);
    // That said nowhere what you took off.
    await changeAsBefore(entry, { links: linksOf(entry, "Lorcan") });
    expect((await rowOf(entry))?.given).toBeNull();

    lined.notes.set("Rehung the gate", [form("The gate", { people: ["Lorcan", "Greta"], how: "in_person", ate: plain("barley soup") })]);
    const more = await change(await entryNow(entry.id), { body: "Greta held the spirit level." });
    expect(said(more)).toEqual(["ate Barley soup", "with Greta in_person"]);
    // What you say of somebody again is new, though they were in it before.
    const again = await change(more, { body: "Greta held the spirit level. Lorcan paid for the hinges." });
    expect(said(again)).toEqual(["ate Barley soup", "with Greta in_person", "with Lorcan in_person"]);
  });

  it("are read at the next start when they were there before any of that was kept, once", async () => {
    await readAdded(ctx.db);
    await ctx.settled();
    withPeople("Tarred the hull", "Ronan");
    const entry = await told("2026-04-14", "Tarred the hull with Ronan");
    const quiet = await told("2026-04-14", "The tar took all day to dry");
    await changeAsBefore(entry, { body: "Greta brought rye bread.", links: [] });
    // Nothing new to read in this one.
    await changeAsBefore(quiet, { tags: ["boat"] });

    withPeople("Tarred the hull", "Ronan", "Greta");
    read.length = 0;
    expect(await readAdded(ctx.db)).toBe(1);
    await ctx.settled();
    expect(read).toEqual(["Tarred the hull with Ronan\nGreta brought rye bread."]);
    const more = await entryNow(entry.id);
    expect(more).toMatchObject({ title: "Tarred the hull with Ronan", body: "Greta brought rye bread.", filledIn: true });
    expect(said(more)).toEqual(["with Greta in_person"]);
    expect(await entryNow(quiet.id)).toMatchObject({ title: "The tar took all day to dry", tags: ["boat"], sources: { notes: [{ reading: "done" }] } });
    expect((await rowOf(quiet))?.given).toBeNull();
    expect(await readAdded(ctx.db)).toBe(0);
  });

  it("are read with a title you wrote, and not with one the assistant made", async () => {
    const text = "Walked out to the end of the jetty before anybody was up and sat there until the mist was gone.";
    lined.notes.set("Walked out to the end", [form("The jetty in the mist")]);
    const entry = await told("2026-04-04", text);
    expect(entry).toMatchObject({ title: "The jetty in the mist", body: text });
    const more = await change(entry, { body: `${text} Cold hands.` });
    expect(read.at(-1)).toBe(`${text} Cold hands.`);
    expect(more).toMatchObject({ title: "The jetty in the mist", body: `${text} Cold hands.`, sources: { notes: [{ text, changedTo: `${text} Cold hands.` }] } });

    withPeople("With Wendeline", "Wendeline");
    const titled = await change(more, { title: "With Wendeline on the jetty" });
    expect(read.at(-1)).toBe(`With Wendeline on the jetty\n${text} Cold hands.`);
    expect(titled.title).toBe("With Wendeline on the jetty");
    expect(said(titled)).toEqual(["with Wendeline in_person"]);
  });

  it("are read under a photo that had none", async () => {
    const entry = await told("2026-04-05", null, { attachments: [{ clientId: randomUUID(), kind: "photo", mimeType: "image/jpeg", byteSize: 10 }] });
    expect(entry).toMatchObject({ title: null, body: null });
    withPeople("The new oars", "Odette");
    const more = await change(entry, { title: "The new oars, tried out with Odette" });
    expect(more).toMatchObject({ title: "The new oars, tried out with Odette", body: null, filledIn: true, sources: { notes: [{ text: null, reading: "done", media: [{ kind: "photo" }] }] } });
    expect(said(more)).toEqual(["with Odette in_person"]);
  });

  it("are read together with the note when that was still waiting", async () => {
    withPeople("Oiled the oarlocks", "Ronan");
    const open = holdModel();
    const { note } = await send<NoteUploadResult>("PUT", `/api/notes/${randomUUID()}`, { capturedAt: "2026-04-06T18:00:00Z", timezone: "UTC", text: "Oiled the oarlocks with Ronan" }, 201);
    const [entry] = (await day("2026-04-06")).entries;
    if (!entry) throw new Error("no entry");
    // A tag is enough to make it yours. It is filled in all the same.
    await send("PUT", `/api/entries/${entry.id}`, changed(entry, { tags: ["boat"] }), 200);
    open();
    await ctx.settled();
    const its = await entryNow(entry.id);
    expect(its).toMatchObject({ title: "Oiled the oarlocks with Ronan", tags: ["boat"], filledIn: true, sources: { notes: [{ id: note.id, reading: "done" }] } });
    expect(said(its)).toEqual(["with Ronan in_person"]);
  });

  it("are read on the date you give the entry", async () => {
    withPeople(BOAT, "Ronan");
    const entry = await told("2026-04-07", BOAT);
    lineUpBoat();
    const moved = await change(entry, { date: "2026-04-08", body: MORE });
    expect(moved.date).toBe("2026-04-08");
    expect(said(moved)).toHaveLength(4);
    expect(await day("2026-04-07")).toMatchObject({ entries: [], notes: [] });
    expect(await day("2026-04-08")).toMatchObject({ entries: [{ id: entry.id }], notes: [{ text: BOAT }] });

    // Without a day it is read all the same, and comes back like that when it was deleted.
    withPeople(BOAT, "Ronan", "Bettina");
    const month = await change(moved, { date: "2026-03", body: `${MORE} Bettina rowed.` });
    expect(month).toMatchObject({ date: "2026-03", sources: { notes: [{ reading: "done" }] } });
    expect(said(month).toSorted()).toEqual([...said(moved), "with Bettina in_person"].toSorted());
    await send("DELETE", `/api/entries/${entry.id}`);
    const back = await putBack(month);
    expect(back).toMatchObject({ id: entry.id, date: "2026-03", title: BOAT, body: `${MORE} Bettina rowed.` });
    expect(said(back).toSorted()).toEqual(said(month).toSorted());
  });

  it("put on a list only what they ask for", async () => {
    const list = randomUUID();
    const on = async () => (await get<ListPageDTO>(`/api/lists/${list}`)).items.map(({ line }) => line);
    await send("PUT", `/api/lists/${list}`, { name: "Hardware store", ticksOff: true });
    lined.lists.set("twine", [{ name: "twine", kind: "other", list: "Hardware store" }]);
    const text = "Sanded the hull. Add twine to the hardware store list";
    const entry = await told("2026-04-09", text);
    const [item] = (await get<ListPageDTO>(`/api/lists/${list}`)).items;
    expect(await on()).toEqual(["Twine"]);
    // You got it from somebody, so it is off the list.
    await send("DELETE", `/api/lists/${list}/items/${item?.id}`);

    lined.lists.set("varnish", [{ name: "varnish", kind: "other", list: "Hardware store" }]);
    const more = await change(entry, { body: "Add varnish to the hardware store list too." });
    expect(await on()).toEqual(["Varnish"]);
    expect(more).toMatchObject({ title: text, body: "Add varnish to the hardware store list too.", sources: { notes: [{ reading: "done" }] } });
    // And nothing twice, whatever else you write.
    await change(more, { body: "Add varnish to the hardware store list too. It rained." });
    expect(await on()).toEqual(["Varnish"]);
    for (const { id } of await listsNow()) await send("DELETE", `/api/lists/${id}`);
  });

  it("are read when the words of a recording come later", async () => {
    const [clientId, bytes] = [randomUUID(), randomBytes(64)];
    const entry = await told("2026-04-10", null, { attachments: [{ clientId, kind: "audio", mimeType: "audio/mp4", byteSize: bytes.length }] });
    // You gave it a title before anybody had listened to it.
    const titled = await change(entry, { title: "The regatta", tags: ["boat"] });
    expect(titled).toMatchObject({ title: "The regatta", body: null });
    await ctx.app.request(`/api/media/${clientId}`, { method: "PUT", headers: { origin: BASE_URL, cookie }, body: bytes });
    withPeople("The regatta", "Ivo");
    expect(await transcribeNext(ctx.db, ctx.env.UPLOADS_DIR, { model: "test", transcribe: async () => "Ivo came in third" })).toBe("done");
    await ctx.settled();
    const its = await entryNow(entry.id);
    expect(its).toMatchObject({ title: "The regatta", body: "Ivo came in third", tags: ["boat"], filledIn: true, sources: { notes: [{ reading: "done", media: [{ transcript: "Ivo came in third" }] }] } });
    expect(said(its)).toEqual(["with Ivo in_person"]);
  });
});

describe("words you add to an entry that came in from elsewhere", () => {
  const COLUMNS = "Book Id,Title,Author,My Rating,Date Read,Exclusive Shelf,My Review";
  const bring = (...rows: string[]) => importRecordsOf(ctx.db, ownerId, readGoodreads([COLUMNS, ...rows].join("\n")));
  const called = async (title: string) => {
    const { entries } = await get<LogDTO>(`/api/log?q=${encodeURIComponent(title)}`);
    const [its] = entries.filter((entry) => entry.title === `Read ${title}`);
    if (!its) throw new Error("it did not come in");
    return its;
  };

  it("are read, and nothing it said before is", async () => {
    await bring('901,Piranesi,Susanna Clarke,5,,read,"Odile kept the lamp on for me."', "902,Station Eleven,Emily St. John Mandel,4,2021/03/04,read,");
    const [book, dated] = [await called("Piranesi"), await called("Station Eleven")];
    expect(book).toMatchObject({ date: "unknown", filledIn: false, sources: { notes: [] } });
    read.length = 0;
    // Nothing new in it, so there is nothing to read.
    const tagged = await change(book, { tags: ["owned"] });
    expect(tagged).toMatchObject({ tags: ["owned"], filledIn: false, sources: { notes: [] } });
    expect(read).toEqual([]);

    withPeople("Read Piranesi", "Odile", "Nadine");
    const more = await change(tagged, { body: `${book.body} Nadine lent it to me.` });
    expect(read).toHaveLength(1);
    expect(read[0]).toContain("Nadine lent it to me.");
    expect(more).toMatchObject({ date: "unknown", title: "Read Piranesi", tags: ["owned"], filledIn: true, sources: { notes: [{ byHand: true, reading: "done" }] } });
    expect(said(more)).toEqual(["read Piranesi finished loved", "with Nadine in_person"]);
    expect(await names()).not.toContain("Odile");

    // One with a day is on that day, and only what was added goes again.
    withPeople("Read Station Eleven", "Bettina");
    const on = await change(dated, { body: `${dated.body} Bettina read it at the same time.` });
    expect((await day("2021-03-04")).entries.map(({ id }) => id)).toEqual([on.id]);
    expect(said(on)).toEqual(["read Station Eleven finished liked", "with Bettina in_person"]);
    const own = await justWords(on);
    expect(own).toMatchObject({ title: "Read Station Eleven", body: `${dated.body} Bettina read it at the same time.`, filledIn: false });
    expect(said(own)).toEqual(["read Station Eleven finished liked"]);
  });

  it("leave it what it was there, also for the next version of the reading", async () => {
    const CORALINE = ['903,Coraline,Neil Gaiman,3,,read,"Ivo found it creepy."'];
    await bring(...CORALINE);
    const book = await called("Coraline");
    withPeople("Read Coraline", "Ivo", "Greta");
    const more = await change(book, { body: `${book.body} Greta gave me hers.` });
    expect(said(more)).toEqual(["read Coraline finished liked", "with Greta in_person"]);
    const [row] = await ctx.db.select({ source: entries.source, sourceId: entries.sourceId }).from(entries).where(eq(entries.id, book.id));
    expect(row).toEqual({ source: "goodreads", sourceId: "read:903" });
    // What came in is still known by that.
    expect(await bring(...CORALINE)).toMatchObject({ ok: true, inserted: { entries: 0 }, conflicts: [] });

    await ctx.db.update(notes).set({ readVersion: 1 }).where(eq(notes.clientId, book.id));
    await readBetter(ctx.db);
    await ctx.settled();
    expect(await entryNow(book.id)).toEqual(more);
    expect((await rowOf(more))?.readVersion).toBe(1);
  });
});

describe("a name you put right in the words of an entry", () => {
  const people = async () => (await get<ThingDTO[]>("/api/things?kind=person")).map(({ name }) => name);

  it("takes the place of the slip", async () => {
    withPeople("Shelled peas with Celai", "Celai");
    const entry = await told("2026-04-11", "Shelled peas with Celai");
    expect((await day("2026-04-11")).asked).toMatchObject([{ text: "Who is Celai?" }]);
    withPeople("Shelled peas with Celia", "Celia");
    const right = await change(entry, { title: "Shelled peas with Celia" });
    expect(said(right)).toEqual(["with Celia in_person"]);
    expect((await day("2026-04-11")).asked).toMatchObject([{ text: "Who is Celia?" }]);
    expect(await people()).not.toContain("Celai");
    // Nobody but the one who is meant now, whatever else you write.
    expect(said(await change(right, { body: "Two buckets full." }))).toEqual(["with Celia in_person"]);
  });

  it("is whoever goes by it in the log, with what you said of the slip", async () => {
    lined.notes.set("Rang Islode Abbott", [form("The call", { people: ["Islode Abbott"], how: "in_person" })]);
    const entry = await told("2026-04-12", "Rang Islode Abbott about the mast");
    // A whole name is not asked about. How it was is put right first, and then the name.
    const call = await change(entry, { links: linksOf(entry)?.map((link) => ({ ...link, detail: { medium: "call" as const } })) ?? [] });
    expect(said(call)).toEqual(["with Islode Abbott call"]);
    await save({ date: "2019-07-01", title: "The regatta before", links: [{ role: "with", thingId: ABBOTT, detail: { medium: "in_person" } }], newThings: [{ id: ABBOTT, kind: "person", name: "Isolde Abbott" }] });
    lined.notes.set("Rang Isolde Abbott", [form("The call", { people: ["Isolde Abbott"], how: "in_person" })]);
    const right = await change(call, { title: "Rang Isolde Abbott about the mast" });
    expect(right.links).toMatchObject([{ role: "with", detail: { medium: "call" }, thing: { id: ABBOTT, name: "Isolde Abbott" } }]);
    expect(await people()).not.toContain("Islode Abbott");
  });

  it("takes what was had there along", async () => {
    lined.notes.set("Pea soup at the Wexcomeb Inn", [form("Soup", { place: at("Wexcomeb Inn"), ate: plain("pea soup") })]);
    const entry = await told("2026-04-13", "Pea soup at the Wexcomeb Inn");
    expect(said(entry)).toEqual(["at Wexcomeb Inn", "ate Pea soup"]);
    lined.notes.set("Pea soup at the Wexcombe Inn", [form("Soup", { place: at("Wexcombe Inn"), ate: plain("pea soup") })]);
    const right = await change(entry, { title: "Pea soup at the Wexcombe Inn" });
    expect(said(right)).toEqual(["at Wexcombe Inn", "ate Pea soup"]);
    const all = await get<ThingDTO[]>("/api/things");
    expect(all.filter(({ name }) => /Wexcom|Pea soup/.test(name)).map(({ name }) => name).sort()).toEqual(["Pea soup", "Wexcombe Inn"]);
  });
});

describe("words you take out of an entry that came of a note", () => {
  it("go to the model no more, and stay in the note", async () => {
    const text = "Caulked the seams with Ronan. Thibault owes me forty dollars.";
    withPeople("Caulked the seams", "Ronan");
    const entry = await told("2026-04-15", text);
    heard.length = 0;
    const more = await change(entry, { title: "Caulked the seams with Ronan.", body: "Two tins of putty." });
    expect(heard.length).toBeGreaterThan(0);
    expect(heard.filter((given) => /Thibault|forty/.test(given))).toEqual([]);
    expect(noteOf(more)).toMatchObject({ text, changedTo: "Caulked the seams with Ronan.\n\nTwo tins of putty." });
    // Neither when it is read again, nor when it was deleted and is put back.
    await readAgain(more);
    await send("DELETE", `/api/entries/${entry.id}`);
    expect(await putBack(more)).toMatchObject({ title: "Caulked the seams with Ronan.", body: "Two tins of putty." });
    expect(heard.filter((given) => /Thibault|forty/.test(given))).toEqual([]);
  });

  it("are not read by a model that was asked before you did", async () => {
    withPeople("Scraped the keel", "Ronan");
    const open = holdModel();
    await send("PUT", `/api/notes/${randomUUID()}`, { capturedAt: "2026-04-16T18:00:00Z", timezone: "UTC", text: "Scraped the keel with Ronan. Thibault still owes me." }, 201);
    await expect.poll(() => heard.length).toBeGreaterThan(0);
    const [entry] = (await day("2026-04-16")).entries;
    if (!entry) throw new Error("no entry");
    await send("PUT", `/api/entries/${entry.id}`, changed(entry, { title: "Scraped the keel with Ronan." }), 200);
    heard.length = 0;
    open();
    await ctx.settled();
    expect(heard.filter((given) => given.includes("Thibault"))).toEqual([]);
    expect(await entryNow(entry.id)).toMatchObject({ title: "Scraped the keel with Ronan.", filledIn: true, sources: { notes: [{ reading: "done" }] } });
  });
});

describe("a guess on an entry you add to", () => {
  const SAM = "Sam lent me a plane";
  const sams = (question: AskedDTO | undefined) => question?.choices.map(({ label }) => label).filter((label) => /Sam (?:Okafor|Reyes)/.test(label));
  beforeEach(() => withPeople(SAM, "Sam"));

  it("is still one, and still asked about", async () => {
    const entry = await told("2026-04-20", SAM);
    const [guessed] = said(entry);
    const [question] = (await day("2026-04-20")).asked;
    expect(sams(question)).toHaveLength(2);

    const more = await change(entry, { body: "Planted the quince." });
    expect(said(more)).toEqual([guessed]);
    const [still, ...others] = (await day("2026-04-20")).asked;
    expect(others).toEqual([]);
    expect(still).toMatchObject({ kind: "which", text: question?.text });
    // Also when the model reads past them this time.
    lined.notes.set(SAM, [form("A plane")]);
    const again = await change(more, { body: "Planted the quince. It is taller than me." });
    expect(said(again)).toEqual([guessed]);
    expect((await day("2026-04-20")).asked).toMatchObject([{ text: question?.text }]);

    // So your answer still counts.
    const other = guessed?.includes("Okafor") ? "Sam Reyes" : "Sam Okafor";
    await answer((await day("2026-04-20")).asked[0], valueOf((await day("2026-04-20")).asked[0], other));
    expect(said(await entryNow(entry.id))).toEqual([`with ${other} in_person`]);
    expect((await day("2026-04-20")).asked).toEqual([]);
  });

  it("is settled when you say that the entry is right, and stays whatever you add", async () => {
    withPeople("Fitted the thwart", "Lars");
    const entry = await told("2026-04-21", "Fitted the thwart with Lars");
    expect((await day("2026-04-21")).asked).toMatchObject([{ text: "Who is Lars?" }]);
    await send("POST", `/api/entries/${entry.id}/right`);
    expect((await day("2026-04-21")).asked).toEqual([]);
    lined.notes.set("Fitted the thwart", [form("The thwart", { ate: plain("rye bread") })]);
    const more = await change(await entryNow(entry.id), { body: "Rye bread for lunch." });
    expect(said(more)).toEqual(["with Lars in_person", "ate Rye bread"]);
    // The same for an entry whose additions you said that of.
    await send("POST", `/api/entries/${entry.id}/right`);
    lined.notes.set("Fitted the thwart", [form("The thwart")]);
    expect(said(await change(await entryNow(entry.id), { body: "Rye bread for lunch. Early night." }))).toEqual(said(more));
  });
});

describe("an entry you changed that came of a note", () => {
  const night = (date: string) => goOver(ctx.db, assistant, ownerId, date);

  it("is not joined with another without asking, and comes apart the way you left it", async () => {
    const date = "2026-04-25";
    withPeople(BOAT, "Ronan");
    const entry = await told(date, BOAT);
    lineUpBoat();
    const more = await change(entry, { body: MORE });
    lined.notes.set("The boat leaks", [form("The boat leaks", { people: ["Ronan"], how: "in_person" })]);
    await write(date, "The boat leaks again, says Ronan");
    lined.together.set("The boat leaks", BOAT);
    expect(await night(date)).toMatchObject({ joined: 0, asked: 1 });
    expect((await day(date)).entries).toHaveLength(2);
    const [same] = (await day(date)).asked.filter(({ kind }) => kind === "same");
    await answer(same, "yes");
    const [joined, ...others] = (await day(date)).entries;
    expect(others).toEqual([]);
    expect(joined).toMatchObject({ title: BOAT, body: `${MORE}\n\nThe boat leaks again, says Ronan` });

    await send("POST", `/api/entries/${joined?.id}/apart`);
    await ctx.settled();
    const apart = (await day(date)).entries;
    expect(apart).toMatchObject([{ title: BOAT, body: MORE }, { title: "The boat leaks again, says Ronan", body: null }]);
    expect(said(apart[0])).toEqual(said(more));
  });

  it("comes back the way you left it when it was deleted", async () => {
    withPeople(BOAT, "Ronan");
    const entry = await told("2026-04-26", BOAT);
    lineUpBoat();
    const more = await change(entry, { body: MORE, tags: ["boat"] });
    await send("DELETE", `/api/entries/${entry.id}`);
    expect(await day("2026-04-26")).toMatchObject({ entries: [], notes: [{ status: "dismissed", text: BOAT, changedTo: `${BOAT}\n\n${MORE}` }] });
    const back = await putBack(more);
    expect(back).toMatchObject({ id: entry.id, title: BOAT, body: MORE, tags: ["boat"], filledIn: true });
    expect(said(back)).toEqual(said(more));

    // Deleted here, and saved on another device that still had it open.
    await send("DELETE", `/api/entries/${entry.id}`);
    lined.notes.set(BOAT, [form("Boat", { people: ["Ronan", "Odette", "Orla"], how: "in_person" })]);
    const again = await save(changed(back, { body: `${MORE} Orla sang.` }), entry.id);
    expect(again).toMatchObject({ body: `${MORE} Orla sang.`, tags: ["boat"], sources: { notes: [{ text: BOAT, changedTo: `${BOAT}\n\n${MORE} Orla sang.` }] } });
    expect(said(again)).toEqual([...said(more), "with Orla in_person"]);
    expect((await day("2026-04-26")).entries).toHaveLength(1);
  });

  it("stays without its note, which is an entry by itself again", async () => {
    withPeople(BOAT, "Ronan");
    const entry = await told("2026-04-27", BOAT);
    lineUpBoat();
    const more = await change(entry, { body: MORE });
    const alone = await change(more, { noteIds: [] });
    expect(alone).toMatchObject({ title: BOAT, body: MORE, sources: { notes: [{ byHand: true }] } });
    expect(said(alone)).toEqual(said(more));
    const { entries, notes: its } = await day("2026-04-27");
    expect(entries).toHaveLength(2);
    expect(entries.find(({ id }) => id !== entry.id)).toMatchObject({ title: BOAT, body: null, sources: { notes: [{ text: BOAT }] } });
    expect(its.filter(({ byHand }) => !byHand)).toMatchObject([{ text: BOAT, status: "used" }]);
    expect(noteOf(entries.find(({ id }) => id !== entry.id))).not.toHaveProperty("changedTo");
  });

  it("stays when its note goes into another entry, until you delete it", async () => {
    withPeople(BOAT, "Ronan");
    withPeople("Bought a bilge pump", "Ronan");
    const entry = await told("2026-04-28", BOAT);
    lineUpBoat();
    const more = await change(entry, { body: MORE });
    const pump = await told("2026-04-28", "Bought a bilge pump with Ronan");
    const both = await change(pump, { body: `${BOAT}. ${MORE}`, noteIds: [noteOf(pump)?.id ?? "", noteOf(more)?.id ?? ""] });
    expect(both.sources.notes).toHaveLength(2);
    expect(await entryNow(entry.id)).toMatchObject({ title: BOAT, body: MORE });
    await send("DELETE", `/api/entries/${entry.id}`);
    expect((await day("2026-04-28")).entries).toMatchObject([{ id: pump.id, body: `${BOAT}. ${MORE}` }]);
  });

  it("changes nothing when an app that does not say what it opened sends it twice", async () => {
    withPeople(BOAT, "Ronan");
    const entry = await told("2026-04-29", BOAT);
    lineUpBoat();
    const { opened: _, ...old } = changed(entry, { body: MORE });
    await send("PUT", `/api/entries/${entry.id}`, old, 200);
    await ctx.settled();
    const more = await entryNow(entry.id);
    expect(said(more)).toHaveLength(4);
    await send("PUT", `/api/entries/${entry.id}`, old, 200);
    await ctx.settled();
    expect(await entryNow(entry.id)).toEqual(more);
  });

  it("counts only by its words where a copy of the log is tried, like one written by hand", async () => {
    lineUpBoat();
    const dana = { role: "with", thingId: known["Dana Whitfield"] ?? "", detail: { medium: "in_person" } } as const;
    const note = await told("2026-05-02", BOAT);
    // Ronan comes off, and Dana is put there. Neither is anywhere in the words.
    const ours = await change(note, { body: MORE, tags: ["outdoors"], links: [...(linksOf(note, "Ronan") ?? []), dana] });
    const other = await save({ date: "2026-05-03", title: BOAT, body: MORE, tags: ["outdoors"], links: [dana] });
    expect(said(ours)).toEqual(expect.arrayContaining(["with Dana Whitfield in_person", "with Odette in_person"]));
    expect(said(ours).join()).not.toContain("Ronan");
    expect(said(other)).toEqual(expect.arrayContaining(["with Dana Whitfield in_person", "with Ronan in_person"]));

    await ctx.db.transaction((tx) => asJustWritten(tx, ownerId, [ours, other].map((entry) => noteOf(entry)?.id ?? "")));
    await ctx.settled();
    for (const { id } of [ours, other]) {
      const entry = await entryNow(id);
      expect(entry).toMatchObject({ title: BOAT, body: MORE, tags: [], filledIn: true });
      expect(said(entry)).toEqual(["with Ronan in_person", "with Odette in_person", "drank Ginger beer", "played Qwirkle"]);
    }
  });

  it("is a note and an entry in an export, for the search and in the list of days", async () => {
    withPeople("Bailed out the dinghy", "Ronan");
    const entry = await told("2026-04-30", "Bailed out the dinghy with Ronan");
    withPeople("Bailed out the dinghy", "Ronan", "Fenwick");
    const more = await change(entry, { body: "Fenwick lost his spectacles overboard." });
    const { records } = await collectLog(ctx.db, ownerId, ctx.env.UPLOADS_DIR);
    expect(records.filter((record) => JSON.stringify(record).includes("dinghy"))).toMatchObject([
      { type: "note", id: noteOf(entry)?.id, text: "Bailed out the dinghy with Ronan" },
      { type: "entry", id: entry.id, title: "Bailed out the dinghy with Ronan", body: "Fenwick lost his spectacles overboard." },
    ]);
    expect((await get<LogDTO>("/api/log?q=spectacles")).entries.map(({ id }) => id)).toEqual([entry.id]);
    expect((await get<DaySummaryDTO[]>("/api/days")).find(({ date }) => date === "2026-04-30")).toMatchObject({ notes: 1, entries: 1 });
    // "Who is Fenwick?" comes with the words he is in.
    const [question] = (await day("2026-04-30")).asked;
    expect(question).toMatchObject({ text: "Who is Fenwick?" });
    expect((await get<{ questions: { words: string }[] }>("/api/questions")).questions.map(({ words }) => words)).toContain(`${more.title}\n\n${more.body}`);
  });

});

describe("words you add to one of several entries that came of a note", () => {
  const TWO = "Patched the canoe with Ronan. Badminton with Tessa afterwards.";
  // Each of them is short enough to be its own title.
  const [CANOE, BADMINTON] = ["Patched the canoe with Ronan", "Badminton with Tessa afterwards"];
  beforeAll(async () => {
    for (const name of ["Tessa", "Priya", "Anselm"]) await sureOf(name);
  });
  beforeEach(() => {
    lined.notes.set(TWO, [form("The canoe", { people: ["Ronan"], how: "in_person" }), form("Badminton", { people: ["Tessa"], how: "in_person" })]);
    withPeople(CANOE, "Ronan", "Priya");
  });

  /** Writes that note, and gives back both entries it is. */
  async function both(date: string, more?: object): Promise<[canoe: EntryDTO, badminton: EntryDTO]> {
    await write(date, TWO, more);
    const [one, other] = (await day(date)).entries;
    if (!one || !other) throw new Error("the note is not two entries");
    expect([one, other]).toMatchObject([{ title: CANOE, body: null }, { title: BADMINTON, body: null }]);
    return [one, other];
  }

  it("are read, and nothing else that came of it changes", async () => {
    const [canoe, badminton] = await both("2026-05-05");
    read.length = 0;
    // Nothing new in it, so there is nothing to read, and the note is all there is behind it.
    const tagged = await change(canoe, { tags: ["boat"] });
    expect(tagged).toMatchObject({ tags: ["boat"], filledIn: false, sources: { notes: [{ text: TWO, otherEntries: 1 }] } });
    expect(read).toEqual([]);

    const more = await change(tagged, { body: "Priya held the lamp." });
    expect(read).toEqual([`${CANOE}\nPriya held the lamp.`]);
    expect(more).toMatchObject({ id: canoe.id, title: CANOE, body: "Priya held the lamp.", tags: ["boat"], filledIn: true, sources: { notes: [{ byHand: true, reading: "done" }, { text: TWO, reading: "done", otherEntries: 1 }] } });
    expect(said(more)).toEqual(["with Ronan in_person", "with Priya in_person"]);
    expect(await entryNow(badminton.id)).toEqual(badminton);
    // The note is still one, and both are where they were.
    const view = await day("2026-05-05");
    expect(view.entries.map(({ id }) => id)).toEqual([canoe.id, badminton.id]);
    expect(view.notes.filter(({ byHand }) => !byHand)).toMatchObject([{ text: TWO, status: "used", usedIn: [{ id: canoe.id }, { id: badminton.id }] }]);

    // Only what was added goes, and it can be filled in again.
    const own = await justWords(more);
    expect(own).toMatchObject({ title: CANOE, body: "Priya held the lamp.", tags: ["boat"], filledIn: false, sources: { notes: [{ byHand: true, reading: "off" }, { text: TWO, reading: "done" }] } });
    expect(said(own)).toEqual(["with Ronan in_person"]);
    expect(said(await readAgain(own))).toEqual(said(more));
    expect(await entryNow(badminton.id)).toEqual(badminton);
  });

  it("are the only ones that put anything on it", async () => {
    const [canoe] = await both("2026-05-06");
    const off = await change(canoe, { links: [] });
    expect(off).toMatchObject({ links: [], filledIn: false });
    lined.tags.set(CANOE, ["home"]);
    const more = await change(off, { body: "Priya held the lamp." });
    expect(said(more)).toEqual(["with Priya in_person"]);
    expect(more.tags).toEqual([]);
    expect((await told("2026-05-17", CANOE)).tags).toEqual(["home"]);
    // Taken off with the same save that adds to it, somebody stays off as well.
    lined.notes.set(CANOE, [form("The canoe", { people: ["Ronan", "Priya", "Anselm"], how: "in_person" })]);
    const [other] = await both("2026-05-07");
    const gone = await change(other, { body: "Anselm rowed.", links: [] });
    expect(said(gone)).toEqual(["with Anselm in_person"]);
  });

  it("are read once more when you add to them again, whichever of the two it is", async () => {
    const [canoe, badminton] = await both("2026-05-08");
    await change(canoe, { body: "Priya held the lamp." });
    withPeople(BADMINTON, "Tessa", "Anselm");
    const second = await change(badminton, { body: "Anselm was the referee." });
    expect(said(second)).toEqual(["with Tessa in_person", "with Anselm in_person"]);
    lined.notes.set(CANOE, [form("The canoe", { people: ["Ronan", "Priya"], how: "in_person", drank: plain("cider") })]);
    const first = await change(await entryNow(canoe.id), { body: "Priya held the lamp. Cider on the jetty." });
    expect(said(first)).toEqual(["with Ronan in_person", "with Priya in_person", "drank Cider"]);
    expect(await entryNow(badminton.id)).toEqual(second);
    expect((await day("2026-05-08")).entries).toHaveLength(2);
  });

  it("come back with it when it was deleted", async () => {
    const [canoe, badminton] = await both("2026-05-09");
    const more = await change(canoe, { body: "Priya held the lamp." });
    await send("DELETE", `/api/entries/${canoe.id}`);
    const view = await day("2026-05-09");
    // The note is only that one now.
    expect(view.entries).toMatchObject([{ id: badminton.id, title: BADMINTON, links: badminton.links, filledIn: true }]);
    expect(noteOf(view.entries[0])).not.toHaveProperty("otherEntries");
    expect(view.notes.filter(({ status }) => status === "dismissed")).toMatchObject([{ byHand: true, text: `${CANOE}\n\nPriya held the lamp.` }]);
    const back = await putBack(more);
    expect(back).toMatchObject({ id: canoe.id, title: CANOE, body: more.body, sources: { notes: [{ byHand: true }, { text: TWO, otherEntries: 1 }] } });
    expect(said(back)).toEqual(said(more));
    expect(await entryNow(badminton.id)).toEqual(badminton);
  });

  it("leave the note to its other entry", async () => {
    const [canoe, badminton] = await both("2026-05-10");
    const more = await change(canoe, { body: "Priya held the lamp." });
    // It is not read again as a whole, since one of its entries says more by now.
    expect(await send("POST", `/api/notes/${noteOf(badminton)?.id}/read`, undefined, 409)).toMatchObject({ error: expect.stringContaining("another entry that came of this note") });
    // "Just my words" next to the other one is about that one alone.
    await send("POST", `/api/notes/${noteOf(badminton)?.id}/own-words`);
    expect(await entryNow(badminton.id)).toMatchObject({ links: [], filledIn: false });
    const still = await entryNow(canoe.id);
    expect([still.body, said(still), still.filledIn]).toEqual([more.body, said(more), true]);
  });

  it("are not written over when the note is taken out of it and read again", async () => {
    const date = "2026-06-03";
    const [canoe, badminton] = await both(date);
    withPeople(BADMINTON, "Tessa", "Anselm");
    const more = await change(badminton, { body: "Anselm was the referee." });
    const [keeper, note] = more.sources.notes;
    const without = await change(more, { noteIds: [keeper?.id ?? ""] });
    expect(without).toMatchObject({ title: BADMINTON, body: "Anselm was the referee.", sources: { notes: [{ byHand: true }] } });
    await send("POST", `/api/notes/${note?.id}/read`);
    await ctx.settled();
    expect(await entryNow(badminton.id)).toEqual(without);
    // All of it is told anew, in entries of its own.
    const its = (await day(date)).entries.filter(({ id }) => id !== badminton.id);
    expect(its.map(({ id, title }) => [id === canoe.id, title])).toEqual([[true, CANOE], [false, BADMINTON]]);
    expect(its.map(said)).toEqual([["with Ronan in_person"], ["with Tessa in_person"]]);
  });

  it("remember a tag that you put on it or take off, for that one alone", async () => {
    const [canoe, badminton] = await both("2026-05-11");
    lined.tags.set("Priya held the lamp in our shed", ["home"]);
    const more = await change(canoe, { body: "Priya held the lamp in our shed." });
    expect(more.tags).toEqual(["home"]);
    await send("POST", `/api/entries/${canoe.id}/tags/off`, { tag: "home" });
    await send("POST", "/api/tags/boat/entries", { entries: [canoe.id], on: true });
    const tagged = await entryNow(canoe.id);
    // What else was filled in still is the assistant's.
    expect(tagged).toMatchObject({ tags: ["boat"], filledIn: true });
    const rows = await ctx.db.select({ on: notes.tagsOn, off: notes.tagsOff, given: notes.given }).from(notes).where(eq(notes.day, "2026-05-11"));
    expect(rows.map(({ on, off, given }) => [given !== null, on, off]).toSorted()).toEqual([[false, [], []], [true, ["boat"], ["home"]]]);
    expect((await readAgain(tagged)).tags).toEqual(["boat"]);
    expect(await entryNow(badminton.id)).toEqual(badminton);
  });

  it("leave a guess that is on both of them one question, and one answer", async () => {
    const date = "2026-05-20";
    const text = "Rowed out with Sam. Paella with Sam afterwards.";
    lined.notes.set(text, [form("Rowing", { people: ["Sam"], how: "in_person" }), form("Paella", { people: ["Sam"], how: "in_person" })]);
    withPeople("Rowed out with Sam", "Sam", "Priya");
    await write(date, text);
    const [rowed, paella] = (await day(date)).entries;
    if (!rowed || !paella) throw new Error("the note is not two entries");
    const [question, ...others] = (await day(date)).asked;
    expect([question?.kind, others]).toEqual(["which", []]);

    const more = await change(rowed, { body: "Priya steered." });
    expect(said(more)).toEqual([...said(rowed), "with Priya in_person"]);
    const still = (await day(date)).asked;
    expect(still).toMatchObject([{ kind: "which", text: question?.text }]);
    const other = said(rowed).join().includes("Okafor") ? "Sam Reyes" : "Sam Okafor";
    await answer(still[0], valueOf(still[0], other));
    expect(said(await entryNow(rowed.id)).toSorted()).toEqual(["with Priya in_person", `with ${other} in_person`]);
    expect(said(await entryNow(paella.id))).toEqual([`with ${other} in_person`]);
    expect((await day(date)).asked).toEqual([]);
  });

  it("say nothing once more of a birthday that the note told of", async () => {
    const date = "2026-05-21";
    const born = async () => (await get<BirthdayDTO[]>("/api/birthdays")).flatMap(({ name, birthday }) => (name === "Tessa" ? [birthday] : []));
    await write(date, `${TWO} Tessa's birthday is March 14.`);
    const [, badminton] = (await day(date)).entries;
    if (!badminton) throw new Error("the note is not two entries");
    expect(await born()).toEqual(["03-14"]);

    withPeople(BADMINTON, "Tessa", "Anselm");
    const more = await change(badminton, { body: "Anselm was the referee." });
    expect(said(more)).toEqual(["with Tessa in_person", "with Anselm in_person"]);
    expect(await born()).toEqual(["03-14"]);
    const [its, ...others] = (await day(date)).notes.flatMap(({ birthdays }) => birthdays);
    expect(others).toEqual([]);
    // Taken off, it stays off whatever else you write.
    await send("DELETE", `/api/birthdays/${its?.id}`);
    await change(more, { body: "Anselm was the referee, and a fair one." });
    expect(await born()).toEqual([]);
    expect((await day(date)).asked).toEqual([]);
  });

  it("put on a list only what they ask for", async () => {
    const date = "2026-05-22";
    const list = randomUUID();
    const on = async () => (await get<ListPageDTO>(`/api/lists/${list}`)).items.map(({ line }) => line);
    await send("PUT", `/api/lists/${list}`, { name: "Boat yard", ticksOff: true });
    lined.lists.set("varnish", [{ name: "varnish", kind: "other", list: "Boat yard" }]);
    await write(date, `${TWO} Add varnish to the boat yard list.`);
    const [canoe, badminton] = (await day(date)).entries;
    if (!canoe || !badminton) throw new Error("the note is not two entries");
    expect(await on()).toEqual(["Varnish"]);
    const more = await change(badminton, { body: "Anselm was the referee." });
    expect(await on()).toEqual(["Varnish"]);
    // You have some by now.
    await send("DELETE", `/api/lists/${list}/items/${(await get<ListPageDTO>(`/api/lists/${list}`)).items[0]?.id}`);
    lined.lists.set("twine", [{ name: "twine", kind: "other", list: "Boat yard" }]);
    await change(more, { body: "Anselm was the referee. Add twine to the boat yard list." });
    expect(await on()).toEqual(["Twine"]);
    for (const { id } of await listsNow()) await send("DELETE", `/api/lists/${id}`);
  });

  it("are not read again for a better version, and neither is the rest", async () => {
    const date = "2026-05-23";
    const [canoe, badminton] = await both(date);
    const more = await change(canoe, { body: "Priya held the lamp." });
    withPeople(CANOE, "Ronan", "Priya", "Celia");
    lined.notes.set(TWO, [form("The canoe", { people: ["Ronan", "Celia"], how: "in_person" }), form("Badminton", { people: ["Tessa", "Celia"], how: "in_person" })]);
    await ctx.db.update(notes).set({ readVersion: 1 }).where(eq(notes.day, date));
    read.length = 0;
    await readBetter(ctx.db);
    await ctx.settled();
    expect(read.filter((text) => text.includes("canoe"))).toEqual([]);
    expect((await day(date)).entries).toEqual([more, badminton]);
  });

  it("count only by its words where a copy of the log is tried", async () => {
    const [canoe, badminton] = await both("2026-05-24");
    const more = await change(canoe, { body: "Priya held the lamp.", tags: ["outdoors"], links: [] });
    const [keeper, note] = more.sources.notes;
    await ctx.db.transaction((tx) => asJustWritten(tx, ownerId, [keeper?.id ?? "", note?.id ?? ""]));
    await ctx.settled();
    // It is read with all of its words, and the note is two entries of its own again.
    const its = (await day("2026-05-24")).entries;
    expect(its.map((entry) => [entry.id === canoe.id, entry.title, entry.body, entry.tags, said(entry)]).toSorted()).toEqual(
      [
        [true, CANOE, "Priya held the lamp.", [], ["with Ronan in_person", "with Priya in_person"]],
        [false, CANOE, null, [], ["with Ronan in_person"]],
        [false, BADMINTON, null, [], ["with Tessa in_person"]],
      ].toSorted(),
    );
    expect(its.map(({ id }) => id)).toContain(badminton.id);
  });
});

describe("words you add to an entry that was put together from several notes", () => {
  const [PUNT, SEAT] = ["Caulked the punt with Ronan", "The seat of the punt is in again, with a brass bell on it"];
  beforeAll(() => sureOf("Marisol"));
  beforeEach(() => {
    withPeople(PUNT, "Ronan");
    lined.together.set(SEAT, PUNT);
  });

  /** Writes both, and gives back the entry that the night makes of them. */
  async function joined(date: string): Promise<EntryDTO> {
    await write(date, PUNT);
    await write(date, SEAT);
    expect(await goOver(ctx.db, assistant, ownerId, date)).toMatchObject({ joined: 1 });
    const [entry, another] = (await day(date)).entries;
    if (!entry || another) throw new Error("they are not one");
    expect(entry).toMatchObject({ title: PUNT, body: SEAT, sources: { notes: [{ text: PUNT }, { text: SEAT }] } });
    return entry;
  }

  it("are read, and it stays one entry", async () => {
    const entry = await joined("2026-05-12");
    withPeople(PUNT, "Ronan", "Marisol");
    read.length = 0;
    const more = await change(entry, { body: `${SEAT}. Marisol polished it.` });
    expect(read).toEqual([`${PUNT}\n${SEAT}. Marisol polished it.`]);
    expect(more).toMatchObject({ id: entry.id, title: PUNT, body: `${SEAT}. Marisol polished it.`, filledIn: true, sources: { notes: [{ byHand: true }, { text: PUNT }, { text: SEAT }] } });
    expect(said(more)).toEqual(["with Ronan in_person", "with Marisol in_person"]);
    expect((await day("2026-05-12")).entries).toHaveLength(1);
    // There is no taking it apart any more, and the next night leaves it as it is.
    await send("POST", `/api/entries/${entry.id}/apart`, undefined, 404);
    expect(await goOver(ctx.db, assistant, ownerId, "2026-05-12")).toMatchObject({ joined: 0, asked: 0 });
    expect(await entryNow(entry.id)).toEqual(more);

    const own = await justWords(more);
    expect(own).toMatchObject({ title: PUNT, body: `${SEAT}. Marisol polished it.`, filledIn: false });
    expect(said(own)).toEqual(["with Ronan in_person"]);
    expect((await day("2026-05-12")).entries).toHaveLength(1);
    expect(said(await readAgain(own))).toEqual(said(more));
  });

  it("come back with it when it was deleted, and the notes do not stand there beside it", async () => {
    const entry = await joined("2026-05-13");
    withPeople(PUNT, "Ronan", "Marisol");
    const more = await change(entry, { body: `${SEAT}. Marisol polished it.` });
    await send("DELETE", `/api/entries/${entry.id}`);
    const gone = await day("2026-05-13");
    expect(gone.entries).toEqual([]);
    expect(gone.notes).toMatchObject([{ byHand: true, status: "dismissed", text: `${PUNT}\n\n${SEAT}. Marisol polished it.` }]);
    const back = await putBack(more);
    expect(back).toMatchObject({ id: entry.id, title: PUNT, body: `${SEAT}. Marisol polished it.`, sources: { notes: [{ byHand: true }, { text: PUNT, status: "used" }, { text: SEAT, status: "used" }] } });
    expect(said(back)).toEqual(said(more));
    expect((await day("2026-05-13")).entries).toHaveLength(1);
  });

  it("are left alone by a note that is taken out of it", async () => {
    const entry = await joined("2026-05-14");
    withPeople(PUNT, "Ronan", "Marisol");
    const more = await change(entry, { body: `${SEAT}. Marisol polished it.` });
    const seat = more.sources.notes.find(({ text }) => text === SEAT);
    const without = await change(more, { noteIds: more.sources.notes.map(({ id }) => id).filter((id) => id !== seat?.id) });
    expect(without).toMatchObject({ title: PUNT, body: more.body, sources: { notes: [{ byHand: true }, { text: PUNT }] } });
    expect(said(without)).toEqual(said(more));
    const { entries: its } = await day("2026-05-14");
    expect(its.map(({ id, title }) => [id === entry.id, title])).toEqual([[true, PUNT], [false, SEAT]]);
  });

  it("are read as well when you take a note out of it with the same save", async () => {
    for (const [date, out] of [["2026-06-04", PUNT], ["2026-06-05", SEAT]] as const) {
      const entry = await joined(date);
      withPeople(PUNT, "Ronan", "Marisol");
      const noteIds = entry.sources.notes.flatMap(({ id, text }) => (text === out ? [] : [id]));
      const more = await change(entry, { body: `${SEAT}. Marisol polished it.`, noteIds });
      expect(more).toMatchObject({ title: PUNT, body: `${SEAT}. Marisol polished it.`, filledIn: true });
      expect(said(more)).toEqual(["with Ronan in_person", "with Marisol in_person"]);
      const its = (await day(date)).entries;
      expect(its.map(({ title }) => title).toSorted()).toEqual([PUNT, out].toSorted());
    }
  });

  it("are read at the next start when they were there before any of that was kept, once", async () => {
    await readAdded(ctx.db);
    await ctx.settled();
    const entry = await joined("2026-05-15");
    withPeople(PUNT, "Ronan", "Marisol");
    await changeAsBefore(entry, { body: `${SEAT}. Marisol polished it.` });
    read.length = 0;
    expect(await readAdded(ctx.db)).toBe(1);
    await ctx.settled();
    expect(read).toEqual([`${PUNT}\n${SEAT}. Marisol polished it.`]);
    const more = await entryNow(entry.id);
    expect(more).toMatchObject({ title: PUNT, body: `${SEAT}. Marisol polished it.`, filledIn: true });
    expect(said(more)).toEqual(["with Ronan in_person", "with Marisol in_person"]);
    expect(await readAdded(ctx.db)).toBe(0);
  });

  it("are not read after you wanted just your words of all of them", async () => {
    const date = "2026-05-16";
    for (const text of [PUNT, SEAT]) await send("POST", `/api/notes/${noteOf(await told(date, text))?.id}/own-words`);
    const [punt, seat] = (await day(date)).entries;
    if (!punt || !seat) throw new Error("they are not two entries");
    withPeople(PUNT, "Ronan", "Marisol");
    read.length = 0;
    const both = await makePartOf(punt, seat);
    expect(both).toMatchObject({ title: PUNT, body: SEAT, links: [], filledIn: false, sources: { notes: [{ text: PUNT }, { text: SEAT }] } });
    expect(await change(both, { body: `${SEAT}. Marisol polished it.` })).toMatchObject({ body: `${SEAT}. Marisol polished it.`, links: [], filledIn: false });
    expect(read).toEqual([]);
  });

  it("are read as well when another entry becomes part of it with the same save", async () => {
    const date = "2026-05-25";
    const [punt, seat] = [await told(date, PUNT), await told(date, SEAT)];
    withPeople(PUNT, "Ronan", "Marisol");
    read.length = 0;
    const one = await makePartOf(punt, seat, { body: `${SEAT}. Marisol polished it.` });
    expect(read).toEqual([`${PUNT}\n${SEAT}. Marisol polished it.`]);
    expect(one).toMatchObject({ id: punt.id, title: PUNT, filledIn: true, sources: { notes: [{ byHand: true }, { text: PUNT }, { text: SEAT }] } });
    expect(said(one)).toEqual(["with Ronan in_person", "with Marisol in_person"]);
    expect((await day(date)).entries.map(({ id }) => id)).toEqual([punt.id]);
  });

  it("are all that counts when you had changed one of them before", async () => {
    const date = "2026-05-26";
    const [punt, seat] = [await change(await told(date, PUNT), { links: [] }), await told(date, SEAT)];
    withPeople(PUNT, "Ronan", "Marisol");
    read.length = 0;
    // What the other one says is nothing new.
    const one = await makePartOf(punt, seat);
    expect(read).toEqual([]);
    expect(one).toMatchObject({ title: PUNT, body: SEAT, links: [], filledIn: false, sources: { notes: [{ text: PUNT, changedTo: `${PUNT}\n\n${SEAT}` }, { text: SEAT }] } });
    const more = await change(one, { body: `${SEAT}. Marisol polished it.` });
    expect(read).toHaveLength(1);
    expect(said(more)).toEqual(["with Marisol in_person"]);
    expect((await day(date)).entries).toHaveLength(1);
  });

  it("are read with one that you wrote by hand, whichever became part of which", async () => {
    const OARS = "Two coats of varnish on the oars, with Bettina";
    for (const [date, isFirst] of [["2026-05-27", true], ["2026-05-28", false]] as const) {
      withPeople(OARS, "Bettina");
      const punt = await told(date, PUNT);
      const oars = await save({ date, title: OARS });
      expect(oars).toMatchObject({ filledIn: true, sources: { notes: [{ byHand: true }] } });
      const [into, other] = isFirst ? [punt, oars] : [oars, punt];
      withPeople(into.title ?? "", "Bettina", "Ronan", "Marisol");
      read.length = 0;
      const one = await makePartOf(into, other);
      expect(read).toEqual([]);
      expect(one).toMatchObject({ id: into.id, title: into.title, body: other.title });
      const more = await change(one, { body: `${other.title}. Marisol polished the seat.` });
      expect(read).toEqual([`${into.title}\n${other.title}. Marisol polished the seat.`]);
      expect(said(more).toSorted()).toEqual(["with Bettina in_person", "with Marisol in_person", "with Ronan in_person"]);
      const { entries: its, notes: all } = await day(date);
      expect(its.map(({ id }) => id)).toEqual([into.id]);
      expect(all.filter(({ byHand, status }) => !byHand && status !== "dismissed")).toMatchObject([{ text: PUNT, status: "used" }]);
      // Deleted and put back, it is the one it was.
      await send("DELETE", `/api/entries/${more.id}`);
      expect((await day(date)).entries).toEqual([]);
      const back = await putBack(more);
      expect(back).toMatchObject({ id: into.id, title: more.title, body: more.body });
      expect(said(back).toSorted()).toEqual(said(more).toSorted());
      expect((await day(date)).entries).toHaveLength(1);
    }
  });

  it("are all that is read in a new one that a note becomes part of", async () => {
    const date = "2026-05-29";
    const seat = await told(date, SEAT);
    const noteIds = [noteOf(seat)?.id ?? ""];
    withPeople("The punt is done", "Marisol", "Ronan");
    read.length = 0;
    // Nothing in it that the note does not say.
    const same = await save({ date, body: SEAT, tags: ["boat"], noteIds });
    expect(read).toEqual([]);
    expect(same).toMatchObject({ title: null, body: SEAT, tags: ["boat"], filledIn: false, sources: { notes: [{ text: SEAT }] } });
    await send("DELETE", `/api/entries/${same.id}`);
    read.length = 0;

    const own = await save({ date, title: "The punt is done, says Marisol", body: SEAT, noteIds });
    expect(read).toEqual([`The punt is done, says Marisol\n${SEAT}`]);
    expect(own).toMatchObject({ filledIn: true, sources: { notes: [{ byHand: true }, { text: SEAT }] } });
    expect(said(own)).toEqual(["with Marisol in_person"]);
    // The one it was so far would say it twice.
    expect((await day(date)).entries.map(({ id }) => id)).toEqual([own.id]);
  });

  it("change nothing when an app that does not say what it opened sends them twice", async () => {
    const entry = await joined("2026-05-30");
    withPeople(PUNT, "Ronan", "Marisol");
    const { opened: _, ...old } = changed(entry, { body: `${SEAT}. Marisol polished it.` });
    await send("PUT", `/api/entries/${entry.id}`, old, 200);
    await ctx.settled();
    const more = await entryNow(entry.id);
    expect(said(more)).toEqual(["with Ronan in_person", "with Marisol in_person"]);
    read.length = 0;
    await send("PUT", `/api/entries/${entry.id}`, old, 200);
    await ctx.settled();
    expect(read).toEqual([]);
    expect(await entryNow(entry.id)).toEqual(more);
  });

  it("are in an export, for the search and in the list of days as one entry and both notes", async () => {
    const date = "2026-05-31";
    const entry = await joined(date);
    withPeople(PUNT, "Ronan", "Marisol");
    const more = await change(entry, { body: `${SEAT}. Marisol buffed it.` });
    const [, ...both] = more.sources.notes;
    const { records } = await collectLog(ctx.db, ownerId, ctx.env.UPLOADS_DIR);
    const ofThatDay = records.filter((record) => "id" in record && [entry.id, ...more.sources.notes.map(({ id }) => id)].includes(record.id));
    expect(ofThatDay).toMatchObject([
      { type: "note", id: both[0]?.id, text: PUNT },
      { type: "note", id: both[1]?.id, text: SEAT },
      { type: "entry", id: entry.id, title: PUNT, body: more.body },
    ]);
    expect((await get<LogDTO>("/api/log?q=buffed")).entries.map(({ id }) => id)).toEqual([entry.id]);
    expect((await get<DaySummaryDTO[]>("/api/days")).find((one) => one.date === date)).toMatchObject({ notes: 2, entries: 1 });
  });

  it("leave a note by itself that says more than it, once it is deleted", async () => {
    const date = "2026-06-01";
    const entry = await joined(date);
    withPeople(PUNT, "Ronan", "Marisol");
    // What the second one said is cut.
    const more = await change(entry, { body: "Marisol polished the bell." });
    await send("DELETE", `/api/entries/${entry.id}`);
    expect((await day(date)).notes.map(({ text, status }) => [text, status])).toEqual([[`${PUNT}\n\nMarisol polished the bell.`, "dismissed"], [SEAT, "dismissed"]]);
    // Each can come back.
    const [, , seat] = more.sources.notes;
    await send("PATCH", `/api/notes/${seat?.id}`, { status: "inbox" });
    await ctx.settled();
    expect((await day(date)).entries).toMatchObject([{ title: SEAT, sources: { notes: [{ text: SEAT }] } }]);
    expect(await putBack(more)).toMatchObject({ id: entry.id, title: PUNT, body: "Marisol polished the bell." });
    expect((await day(date)).entries).toHaveLength(2);
  });

  it("count only by its words where a copy of the log is tried, and its notes by theirs", async () => {
    const date = "2026-06-02";
    const entry = await joined(date);
    withPeople(PUNT, "Ronan", "Marisol");
    const more = await change(entry, { body: `${SEAT}. Marisol polished it.`, links: [] });
    expect(said(more)).toEqual(["with Marisol in_person"]);
    await ctx.db.transaction((tx) => asJustWritten(tx, ownerId, more.sources.notes.map(({ id }) => id)));
    await ctx.settled();
    const its = (await day(date)).entries;
    expect(its.map((one) => [one.title, one.body, one.sources.notes.length])).toEqual(expect.arrayContaining([[PUNT, `${SEAT}. Marisol polished it.`, 1], [PUNT, null, 1], [SEAT, null, 1]]));
    expect(its).toHaveLength(3);
    expect(said(await entryNow(entry.id))).toEqual(["with Ronan in_person", "with Marisol in_person"]);
  });
});
