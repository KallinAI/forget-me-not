import { randomUUID } from "node:crypto";
import { addDays, type AskedDTO, type ConnectionsDTO, type DayPhotosDTO, type EntryDTO, type EntrySave, type NoteDTO, type NoteUploadResult, type QuestionQueueDTO, type ThingDTO } from "@forget-me-not/schema";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { lookAround } from "../src/assist/around.ts";
import { daysToGoOver, daysToLookAround, goOver, startNights } from "../src/assist/night.ts";
import { lookAgain, openImmich, type OpenImmich } from "../src/connect/connections.ts";
import { FeedProblem } from "../src/connect/feed.ts";
import { type Immich, ImmichProblem } from "../src/connect/immich.ts";
import { connectorAccounts, days, notes, photoGroups, thingIds } from "../src/db/schema.ts";
import { homesOf } from "../src/spots.ts";
import { calendar, event, startFakeCalendar } from "./fake-calendar.ts";
import { type FakePhoto, type NoWords, startFakeImmich } from "./fake-immich.ts";
import { BASE_URL } from "./helpers.ts";
import { answer, assistant, at, cookie, ctx, day, form, get, known, labels, lined, other, ownerId, plain, said, send, settings, valueOf, write } from "./note-bench.ts";

/** Who and where from the photos and the calendar of a day, on the entries that the assistant made of its notes. Which ones they are about is in signals.test.ts. */

const JOES: [number, number] = [41.88, -87.63];
const PARK: [number, number] = [41.95, -87.65];
const FEED = "/pat-0123456789/basic.ics";
// Here, before the server of the bench is made and asks for them.
const immich = await startFakeImmich();
const service = await startFakeCalendar();
settings.IMMICH_URL = immich.url;
settings.CALENDAR_LOCAL_HOSTS = service.host;
afterAll(async () => {
  await immich.close();
  await service.close();
});
beforeEach(() => {
  immich.state.down = false;
  immich.state.noWords = null;
  immich.state.noWordsIn = null;
});

const connectImmich = () => send<ConnectionsDTO>("PUT", "/api/connections/immich", { key: "stand-in-key" });
const face = (name: string) => ({ id: randomUUID(), name });
const GRANDMA = face("Grandma");
const DANA = face("Dana Whitfield");

/** By the clock in Chicago, which is an hour ahead from March 8 on. */
const offsetOn = (date: string) => (date < "2026-03-08" ? -6 : -5);
const clock = (date: string, time: string) => new Date(`${date}T${time}:00-0${-offsetOn(date)}:00`).toISOString();
const taken = (date: string, time: string, spot: [number, number] | null, ...people: { id: string; name: string }[]) => immich.add(`${date}T${time}:00`, { spot, people, offset: offsetOn(date) });
/** One with these lines written in it. A phone says nothing about where it was, or what took it. */
const screenshot = (date: string, time: string, ...text: string[]) =>
  immich.add(`${date}T${time}:00`, { name: `Screenshot_${date.replaceAll("-", "")}_${time.replace(":", "")}00_Messages.jpg`, camera: null, offset: offsetOn(date), text });
const later = (date: string, count: number) => new Date(Date.parse(`${date}T12:00:00Z`) + count * 86_400_000);
/** The next day around noon, unless it says otherwise. */
const look = (date: string, now = later(date, 1)) => lookAround(ctx.db, ctx.connect, ownerId, date, now);
const say = (date: string, time: string, text: string, some: Parameters<typeof form>[1] = {}, more: object = {}) => {
  lined.notes.set(text.slice(0, 40), [form("", some)]);
  return write(date, text, { capturedAt: clock(date, time), ...more });
};
const entriesOn = async (date: string) => (await day(date)).entries;
const only = async (date: string): Promise<EntryDTO> => {
  const [entry, another] = await entriesOn(date);
  expect(another).toBeUndefined();
  if (!entry) throw new Error("There is no entry");
  return entry;
};
const askedOn = async (date: string) => (await day(date)).asked;
const photosOf = (entry: EntryDTO | undefined) => entry?.sources.photos.map(({ id }) => id);
const asSaved = (entry: EntryDTO, change: Partial<EntrySave> = {}): EntrySave => ({
  date: entry.date,
  title: entry.title,
  body: entry.body,
  tags: entry.tags,
  links: entry.links.map(({ role, detail, thing }) => ({ role, detail, thingId: thing.id })),
  noteIds: entry.sources.notes.map(({ id }) => id),
  ...change,
});
const people = async () => (await get<ThingDTO[]>("/api/things?kind=person")).map(({ name }) => name).sort();
const changedAt = async (id: string) => (await ctx.pool.query<{ at: string }>("select updated_at::text as at from entries where id = $1", [id])).rows[0]?.at;

describe("photos of a day", () => {
  beforeAll(connectImmich);

  it("say who was there and where, and are on the entry", async () => {
    const date = "2026-02-02";
    const note = await say(date, "20:40", "Dinner was great, we stayed for hours");
    expect((await askedOn(date)).map(({ text }) => text)).toEqual(["Who was the dinner with?"]);
    const its = [taken(date, "19:05", JOES, GRANDMA, DANA), taken(date, "20:10", JOES, GRANDMA)];
    taken(date, "09:00", PARK, face("Somebody Else"));

    expect(await look(date)).toEqual({ changed: 1, asked: 0, isAway: false });
    const entry = await only(date);
    expect(said(entry)).toEqual(["with Dana Whitfield photos in_person", "with Grandma photos in_person", "at Joe's Diner photos"]);
    expect(photosOf(entry)).toEqual(its.map(({ id }) => id));
    expect(entry).toMatchObject({ title: "Dinner was great, we stayed for hours", filledIn: true, links: [{ thing: { id: known["Dana Whitfield"] } }, {}, { thing: { id: known["Joe's Diner"] } }] });
    // Who it was with is answered. Somebody the log does not know is in it now, and whoever was at the park is not.
    expect(await askedOn(date)).toEqual([]);
    expect(await people()).toContain("Grandma");
    expect(await people()).not.toContain("Somebody Else");

    // The words of the note have not changed, so the day is not gone over once more because of it, and looking again changes nothing.
    const [before] = await ctx.db.select({ at: notes.updatedAt }).from(notes).where(eq(notes.id, note.id));
    const saved = await changedAt(entry.id);
    const dayChangedAt = async () => (await ctx.db.select({ at: days.updatedAt }).from(days).where(eq(days.day, date)))[0]?.at.toISOString();
    const looked = await dayChangedAt();
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
    expect(await changedAt(entry.id)).toBe(saved);
    // It is nothing you did to the day either.
    expect(await dayChangedAt()).toBe(looked);
    expect((await ctx.db.select({ at: notes.updatedAt }).from(notes).where(eq(notes.id, note.id)))[0]).toEqual(before);

    // Just your words, and whoever was only made for it is gone again.
    await send("POST", `/api/notes/${note.id}/own-words`);
    const plainly = await only(date);
    expect(plainly).toMatchObject({ links: [], filledIn: false, sources: { photos: [] } });
    expect(await people()).not.toContain("Grandma");
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
    expect((await only(date)).links).toEqual([]);
  });

  it("are looked at again, for one that arrives later or somebody who gets a name", async () => {
    const date = "2026-02-03";
    await say(date, "20:40", "Lovely dinner tonight");
    const first = taken(date, "19:05", JOES, DANA);
    await look(date);
    expect(said(await only(date))).toEqual(["with Dana Whitfield photos in_person", "at Joe's Diner photos"]);
    const second = taken(date, "19:50", JOES);
    expect(await look(date)).toMatchObject({ changed: 1 });
    expect(photosOf(await only(date))).toEqual([first.id, second.id]);
    second.people = [GRANDMA];
    expect(await look(date)).toMatchObject({ changed: 1 });
    expect(said(await only(date))).toEqual(["with Dana Whitfield photos in_person", "with Grandma photos in_person", "at Joe's Diner photos"]);
    // It was somebody else after all.
    second.people = [];
    expect(await look(date)).toMatchObject({ changed: 1 });
    expect(said(await only(date))).toEqual(["with Dana Whitfield photos in_person", "at Joe's Diner photos"]);
    expect(await people()).not.toContain("Grandma");
  });

  it("leave what they said when they are gone, or Immich does not answer", async () => {
    const date = "2026-02-04";
    await say(date, "20:40", "Quick dinner out");
    const [one, other] = [taken(date, "19:05", JOES, DANA), taken(date, "19:30", JOES)];
    await look(date);
    const before = await only(date);
    expect(said(before)).toHaveLength(2);
    immich.state.down = true;
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: true });
    expect(await only(date)).toEqual(before);
    immich.state.down = false;
    // Thrown away in Immich.
    one.isTrashed = true;
    other.isTrashed = true;
    expect(await look(date)).toMatchObject({ changed: 0, isAway: false });
    expect(await only(date)).toEqual(before);
    // One of them is left, and the one that is gone showed her.
    other.isTrashed = false;
    await look(date);
    expect(said(await only(date))).toEqual(said(before));
    expect(photosOf(await only(date))).toEqual([one.id, other.id]);
  });

  it("that you took off the day say nothing any more, and all of it again once you put them back", async () => {
    const date = "2026-01-05";
    await say(date, "20:40", "Dinner at long last");
    const [table, card] = [taken(date, "19:05", JOES, DANA), taken(date, "19:30", JOES, GRANDMA)];
    const change = (off: boolean, ...its: FakePhoto[]) => send("PUT", `/api/days/${date}/photos`, { photos: its.map(({ id }) => id), off });
    await look(date);
    const before = await only(date);
    expect(said(before)).toEqual(["with Dana Whitfield photos in_person", "with Grandma photos in_person", "at Joe's Diner photos"]);

    await change(true, card);
    expect(photosOf(await only(date))).toEqual([table.id]);
    // Who was only on that one is off the entry with the next look, which is due now.
    expect(await ctx.db.select({ at: days.lookedAroundAt }).from(days).where(eq(days.day, date))).toEqual([{ at: null }]);
    expect(await look(date)).toMatchObject({ changed: 1 });
    expect(said(await only(date))).toEqual(["with Dana Whitfield photos in_person", "at Joe's Diner photos"]);
    expect(await people()).not.toContain("Grandma");
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
    // It is still the assistant's, since nobody wrote anything into it.
    expect((await only(date)).filledIn).toBe(true);

    await change(true, table);
    await look(date);
    expect(await only(date)).toMatchObject({ links: [], sources: { photos: [] } });
    await change(false, table, card);
    expect(photosOf(await only(date))).toEqual([table.id, card.id]);
    await look(date);
    expect(said(await only(date))).toEqual(said(before));
    // The log does not know her for the ones after this.
    await change(true, card);
    await look(date);
  });

  it("change nothing about an entry of yours, and are not given to another", async () => {
    const date = "2026-02-05";
    await say(date, "20:40", "Dinner was fine");
    const mine = await only(date);
    await send("PUT", `/api/entries/${mine.id}`, asSaved(mine, { title: "Dinner, and more", photos: [] }));
    taken(date, "19:05", JOES, DANA);
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
    expect((await only(date)).links).toEqual([]);

    // Photos you put on one yourself are of that one, whatever another says.
    const photo = taken(date, "12:30", PARK, DANA);
    const id = randomUUID();
    await send("PUT", `/api/entries/${id}`, { date, links: [{ thingId: known["Sam Okafor"], role: "with", detail: { medium: "in_person" } }], photos: [{ id: photo.id, kind: "photo", takenAt: clock(date, "12:30"), latitude: PARK[0], longitude: PARK[1] }] }, 201);
    await say(date, "12:40", "Lunch outside");
    await look(date);
    const lunch = (await entriesOn(date)).find(({ title }) => title === "Lunch outside");
    expect(lunch).toMatchObject({ links: [], sources: { photos: [] } });
  });

  it("are on an entry you wrote by hand, unless you picked some yourself", async () => {
    const save = async (date: string, some: Partial<EntrySave> = {}) => {
      await send("PUT", `/api/entries/${randomUUID()}`, { date, title: "Dinner was great, we stayed for hours", timezone: "America/Chicago", ...some }, 201);
      await ctx.settled();
    };
    const [without, withOne] = ["2026-02-21", "2026-02-22"];
    await save(without, { tags: ["treat"] });
    const its = [taken(without, "19:05", JOES, GRANDMA), taken(without, "20:10", JOES)];
    expect(await look(without)).toMatchObject({ changed: 1 });
    const entry = await only(without);
    expect(said(entry)).toEqual(["with Grandma photos in_person", "at Joe's Diner photos"]);
    expect(photosOf(entry)).toEqual(its.map(({ id }) => id));
    expect(entry).toMatchObject({ tags: ["treat"], filledIn: true });
    // Your tag is on it with your own words too, and the photos are not.
    await send("POST", `/api/notes/${entry.sources.notes[0]?.id}/own-words`);
    expect(await only(without)).toMatchObject({ tags: ["treat"], links: [], filledIn: false, sources: { photos: [] } });

    const mine = taken(withOne, "19:05", JOES);
    taken(withOne, "20:10", JOES, GRANDMA);
    await save(withOne, { photos: [{ id: mine.id, kind: "photo", takenAt: clock(withOne, "19:05"), latitude: null, longitude: null }] });
    expect(await look(withOne)).toMatchObject({ changed: 0 });
    expect(photosOf(await only(withOne))).toEqual([mine.id]);
    expect(said(await only(withOne))).toEqual([]);
  });

  it("say who an open name is, and how you were with somebody", async () => {
    const date = "2026-02-06";
    const sam = face("Sam Reyes");
    await say(date, "20:40", "Dinner with Sam at Joe's", { people: ["Sam"], how: "in_person", place: at("Joe's") });
    await say(date, "12:50", "An hour with Dana", { people: ["Dana"] });
    expect((await askedOn(date)).map(({ text }) => text)).toEqual(expect.arrayContaining(['Is "Sam" Sam Okafor?', 'Is "Dana" Dana Whitfield?', "How were you with Dana?"]));
    taken(date, "19:05", JOES, sam);
    taken(date, "12:20", PARK, DANA);
    expect(await look(date)).toMatchObject({ changed: 2 });
    const its = await entriesOn(date);
    const [dinner, hour] = [/Dinner/, /An hour/].map((title) => its.find((entry) => title.test(entry.title ?? "")));
    expect(said(dinner).sort()).toEqual(["at Joe's Diner", "with Sam Reyes in_person"]);
    // You said that she was there, so it does not say that the photos do.
    expect(said(hour)).toEqual(["with Dana Whitfield in_person"]);
    expect(await askedOn(date)).toEqual([]);
    // It was the photos that said so, and not you: another day it is asked again.
    await say("2026-02-07", "20:40", "Coffee with Sam", { people: ["Sam"], how: "in_person" });
    expect((await askedOn("2026-02-07")).map(({ text }) => text)).toEqual([expect.stringMatching(/^Is "Sam" Sam (Okafor|Reyes)\?$/)]);
  });

  it("add nobody when you said that there was nobody to name", async () => {
    const date = "2026-02-08";
    await say(date, "20:40", "Dinner was good, we had soup", { ate: plain("soup") });
    const [question] = await askedOn(date);
    expect(question?.text).toBe("Who was the dinner with?");
    await answer(question, "nobody");
    taken(date, "19:05", JOES, DANA, face("Sam"));
    await look(date);
    const entry = await only(date);
    expect(said(entry)).toEqual(["at Joe's Diner photos", "ate Soup"]);
    expect(await askedOn(date)).toEqual([]);
    // What was had there belongs to the place.
    const soup = (await get<ThingDTO[]>("/api/things?kind=dish")).find(({ name }) => name === "Soup");
    expect(soup).toMatchObject({ place: { id: known["Joe's Diner"] } });
  });

  it("of an evening are of a note that was written after midnight", async () => {
    const date = "2026-02-09";
    const next = "2026-02-10";
    await say(next, "00:40", "What a dinner that was");
    taken(date, "20:10", JOES, DANA);
    const late = taken(next, "00:20", JOES);
    // The day before has no notes of its own, so it only comes up with this one.
    expect(await look(next)).toEqual({ changed: 1, asked: 0, isAway: false });
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
    const entry = await only(next);
    expect(said(entry)).toEqual(["with Dana Whitfield photos in_person", "at Joe's Diner photos"]);
    expect(entry.sources.photos).toHaveLength(1);
    // The day it stands under leaves it alone.
    expect(await look(next)).toEqual({ changed: 0, asked: 0, isAway: false });
    expect(await only(next)).toEqual(entry);
    expect(photosOf(entry)).not.toContain(late.id);
  });

  it("of the night belong to the evening before", async () => {
    const [date, next] = ["2026-02-18", "2026-02-19"];
    await say(next, "01:10", "Drinks went on forever");
    const its = [taken(date, "23:30", JOES, DANA), taken(next, "00:40", JOES, DANA)];
    // Early in the morning it is that day, and somebody else.
    taken(date, "02:00", JOES, GRANDMA);
    expect(await look(next)).toEqual({ changed: 1, asked: 0, isAway: false });
    expect(photosOf(await only(next))).toEqual(its.map(({ id }) => id));
    expect(said(await only(next))).toEqual(["with Dana Whitfield photos in_person", "at Joe's Diner photos"]);
  });

  it("are the ones a camera took, and count with nobody in them", async () => {
    const date = "2026-02-20";
    const note = await say(date, "20:40", "Dinner for one more");
    immich.add(`${date}T19:00:00`, { camera: null, spot: null, town: null, people: [DANA] });
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
    const photo = taken(date, "19:20", PARK);
    expect(await look(date)).toEqual({ changed: 1, asked: 0, isAway: false });
    // There is something to take back, so it says that the assistant did that.
    expect(await only(date)).toMatchObject({ links: [], filledIn: true, sources: { photos: [{ id: photo.id }] } });
    await send("POST", `/api/notes/${note.id}/own-words`);
    expect(await only(date)).toMatchObject({ filledIn: false, sources: { photos: [] } });
  });

  it("of home say who was there, and never that it was at home", async () => {
    const date = "2026-02-25";
    const spot: [number, number] = [41.5, -87.5];
    const homes = [{ name: "The flat", category: "home" }, { name: "The office", category: "work" }].map(({ name, category }, at) => ({ id: randomUUID(), kind: "place", name, data: { category, routine: true, latitude: spot[0] - at, longitude: spot[1] } }));
    await send("PUT", `/api/entries/${randomUUID()}`, { date: "2019-05-15", title: "Moved in", newThings: homes, links: homes.map(({ id }) => ({ thingId: id, role: "at" })) }, 201);
    // Pancakes a moment ago were eaten by the ones in the photos from home. A bagel at work says nothing about who had one.
    await say(date, "09:30", "Pancakes, and too much syrup", { ate: plain("pancakes") });
    await say(date, "14:30", "A bagel, and too much salt", { ate: plain("a bagel") });
    taken(date, "09:10", spot, DANA);
    taken(date, "14:20", [spot[0] - 1, spot[1]], DANA);
    await look(date);
    expect((await entriesOn(date)).map(said)).toEqual([["with Dana Whitfield photos in_person", "ate Pancakes"], ["ate Bagel"]]);
  });

  it("show where a place is, when it was written there", async () => {
    const [date, another] = ["2026-02-11", "2026-02-12"];
    const spot: [number, number] = [41.7, -87.7];
    const elsewhere: [number, number] = [41.6, -87.8];
    const place = async (name: string) => (await get<ThingDTO[]>("/api/things?kind=place")).find((one) => one.name === name);
    await say(date, "20:00", "Dinner at Kasama, wow", { place: at("Kasama") });
    taken(date, "19:55", spot, DANA);
    await look(date);
    expect((await place("Kasama"))?.data).toMatchObject({ latitude: spot[0], longitude: spot[1] });
    // At home an hour later, there is no telling whether those photos were taken there.
    await say(another, "21:00", "Dinner at Lula, wow", { place: at("Lula") });
    taken(another, "20:15", elsewhere, DANA);
    await look(another);
    expect(said(await only(another))).toEqual(["with Dana Whitfield photos in_person", "at Lula"]);
    expect((await place("Lula"))?.data).not.toHaveProperty("latitude");
  });

  it("are not of an entry in just your words, or one about old photos", async () => {
    const date = "2026-02-13";
    const note = await say(date, "20:40", "Dinner for two");
    await send("POST", `/api/notes/${note.id}/own-words`);
    taken(date, "19:05", JOES, DANA);
    expect(await look(date)).toMatchObject({ changed: 0, asked: 0 });
    expect(await only(date)).toMatchObject({ links: [], filledIn: false });

    const old = "2026-02-17";
    const about = await say(old, "20:40", "Dinner for three");
    const photo = taken(old, "19:05", JOES, DANA);
    await ctx.db.insert(photoGroups).values({ ownerId, state: "done", position: 0, day: old, startsLocal: `${old}T19:05:00`, endsLocal: `${old}T19:05:00`, set: "album", people: [], photos: [], lead: photo.id, photoIds: [photo.id], noteId: about.id });
    expect(await look(old)).toMatchObject({ changed: 0, asked: 0 });
    expect(await only(old)).toMatchObject({ links: [], sources: { photos: [] } });
  });

  it("go with the words, when those change", async () => {
    const date = "2026-02-14";
    const note = await say(date, "20:40", "Dinner by the river");
    taken(date, "19:05", JOES, DANA);
    await look(date);
    expect(photosOf(await only(date))).toHaveLength(1);
    lined.notes.set("Fixed the sink", [form("")]);
    await send("PATCH", `/api/notes/${note.id}`, { text: "Fixed the sink" });
    await ctx.settled();
    expect(await only(date)).toMatchObject({ title: "Fixed the sink", links: [], sources: { photos: [] } });
    await look(date);
    expect(await only(date)).toMatchObject({ links: [], sources: { photos: [] } });
  });

  it("stay with an entry that becomes one with another", async () => {
    const date = "2026-02-16";
    await say(date, "19:30", "At Joe's, finally", { place: at("Joe's") });
    taken(date, "19:05", JOES, DANA);
    await look(date);
    taken(date, "19:10", JOES, face("Ines Marlow"));
    await look(date);
    await say(date, "21:00", "Still full from tonight with Dana", { people: ["Dana"], how: "in_person" });
    lined.together.set("Still full", "At Joe's");
    expect(await goOver(ctx.db, assistant, ownerId, date)).toMatchObject({ joined: 1 });
    const entry = await only(date);
    // You say yourself that Dana was there, and only the photos say that Ines was.
    expect(said(entry)).toEqual(["with Dana Whitfield in_person", "with Ines Marlow photos in_person", "at Joe's Diner"]);
    expect(entry.sources.photos).toHaveLength(2);
    expect(await look(date)).toMatchObject({ changed: 0 });
    // Apart again, each has what is of it.
    await send("POST", `/api/entries/${entry.id}/apart`);
    await ctx.settled();
    await look(date);
    expect((await entriesOn(date)).map((one) => [one.title, one.sources.photos.length])).toEqual([["At Joe's, finally", 2], ["Still full from tonight with Dana", 0]]);
  });
});

describe("an entry you wrote more in", () => {
  const HERE = { lat: JOES[0], lng: JOES[1], accuracyM: 10 };
  const addTo = async (entry: EntryDTO, more: string) => {
    await send("PUT", `/api/entries/${entry.id}`, asSaved(entry, { body: `${entry.body ?? ""}${more}`.trim() }));
    await ctx.settled();
  };

  it("is where each of its notes was written", async () => {
    const DINNER = ["with Dana Whitfield photos in_person", "at Joe's Diner photos"];
    const cases: [date: string, there: string, after: string, added: string, its: string[]][] = [
      ["2026-03-09", "What a place", "Twice the custard", "\n\nNo room for cheese.", DINNER],
      ["2026-01-11", "Pancakes on my own", "Twice the custard", "\n\nNo room for cheese.", []],
      // What was by yourself was the custard, also with more said about it.
      ["2026-01-13", "What a place", "Custard on my own", " and no cheese", DINNER],
    ];
    for (const [date, there, after, added, its] of cases) {
      taken(date, "19:20", JOES, DANA);
      await say(date, "19:30", there, {}, { location: HERE });
      await say(date, "21:40", after);
      lined.together.set(after, there);
      expect(await goOver(ctx.db, assistant, ownerId, date)).toMatchObject({ joined: 1 });
      await addTo(await only(date), added);
      await look(date);
      expect([date, said(await only(date))]).toEqual([date, its]);
    }
  });

  it("goes on being looked at when you want just your words for the rest of its note", async () => {
    const date = "2026-01-12";
    taken(date, "09:10", JOES, DANA);
    const words = "Pancakes at Joe's. Rowed with Grandma afterwards.";
    lined.notes.set(words, [form("Pancakes", { place: at("Joe's") }), form("Rowing", { people: ["Grandma"], how: "in_person" })]);
    lined.notes.set("Pancakes at Joe's", [form("Pancakes", { place: at("Joe's"), drank: plain("cider") })]);
    const note = await write(date, words, { capturedAt: clock(date, "20:00") });
    const [pancakes, rowing] = await entriesOn(date);
    if (!pancakes || !rowing) throw new Error("There are no two entries");
    await addTo(pancakes, "And cider");
    await send("POST", `/api/notes/${note.id}/own-words`);
    await look(date);
    const its = (await entriesOn(date)).find(({ id }) => id === pancakes.id);
    expect(said(its)).toEqual(["with Dana Whitfield photos in_person", "at Joe's Diner", "drank Cider"]);
  });
});

describe("photos that may be of an entry", () => {
  /** Lunch, with a photo of that time at a place that is not where it says it was. */
  async function maybe(date: string, ...who: { id: string; name: string }[]) {
    await ctx.db.execute(sql`update things set data = data - 'latitude' - 'longitude' where name = 'Lula'`);
    await say(date, "15:30", "Lunch at Lula was good", { place: at("Lula") });
    const its = [taken(date, "12:20", PARK, ...who), taken(date, "12:50", PARK)];
    const went = await look(date);
    return { its, went, question: (await askedOn(date))[0] };
  }

  it("are asked about, and are on it after a yes", async () => {
    const date = "2026-03-02";
    const { its, went, question } = await maybe(date, DANA, GRANDMA);
    expect(went).toEqual({ changed: 0, asked: 1, isAway: false });
    expect(question).toMatchObject({ kind: "photos", text: "Are your photos from 12:20 to 12:50 PM from this? They show Dana Whitfield and Grandma.", typed: false, photos: its.map(({ id }) => ({ id })) });
    expect(labels(question)).toEqual(["Yes", "No"]);
    expect(said(await only(date))).toEqual(["at Lula liked"]);
    expect(await people()).not.toContain("Grandma");
    // Asked once, however often it is looked at.
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
    expect((await askedOn(date)).map(({ id }) => id)).toEqual([question?.id]);

    await answer(question, "yes");
    const entry = await only(date);
    expect(said(entry)).toEqual(["with Dana Whitfield in_person", "with Grandma in_person", "at Lula liked"]);
    expect(photosOf(entry)).toEqual(its.map(({ id }) => id));
    expect(await askedOn(date)).toEqual([]);
    // It says where that is, too.
    expect((await get<ThingDTO[]>("/api/things?kind=place")).find(({ name }) => name === "Lula")?.data).toMatchObject({ latitude: PARK[0] });
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
    expect(await only(date)).toEqual(entry);

    // Read again, it keeps all of that.
    await ctx.db.update(notes).set({ readState: "waiting" }).where(eq(notes.id, entry.sources.notes[0]?.id ?? ""));
    await ctx.settled();
    await look(date);
    expect(said(await only(date)).sort()).toEqual(said(entry).sort());
    expect(photosOf(await only(date))).toEqual(photosOf(entry));
    // One that arrives later is of it as well.
    const more = taken(date, "12:35", PARK);
    await look(date);
    expect(photosOf(await only(date))).toContain(more.id);
  });

  it("are not asked about again after a no, or when you do not want to say", async () => {
    for (const [date, input] of [["2026-03-03", { answer: "no" }], ["2026-03-04", { skip: true }]] as const) {
      const { question } = await maybe(date, DANA);
      await send("POST", `/api/questions/${question?.id}`, input);
      taken(date, "12:40", PARK, DANA);
      expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
      expect(await askedOn(date)).toEqual([]);
      expect(said(await only(date))).toEqual(["at Lula liked"]);
    }
    // With a no, they can be of something else.
    lined.notes.set("A walk in the park", [form("")]);
    await write("2026-03-03", "A walk in the park", { capturedAt: clock("2026-03-03", "12:55") });
    await look("2026-03-03");
    expect((await entriesOn("2026-03-03")).map((entry) => [entry.title, entry.sources.photos.length])).toEqual([["A walk in the park", 3], ["Lunch at Lula was good", 0]]);
  });

  it("are asked about as they are now, and no longer when there is nothing to ask", async () => {
    const date = "2026-03-05";
    const { question, its } = await maybe(date, DANA);
    expect(question?.text).toBe("Are your photos from 12:20 to 12:50 PM from this? They show Dana Whitfield.");
    const more = taken(date, "13:05", PARK, GRANDMA);
    await look(date);
    expect(await askedOn(date)).toMatchObject([{ id: question?.id, text: "Are your photos from 12:20 to 1:05 PM from this? They show Dana Whitfield and Grandma." }]);
    for (const photo of [...its, more]) photo.isTrashed = true;
    await look(date);
    expect(await askedOn(date)).toEqual([]);
  });

  it("are shown a few of, however many there are", async () => {
    const [date, another] = ["2026-03-16", "2026-03-17"];
    for (const one of [date, another]) await say(one, "15:30", "Lunch at Lula was fine", { place: at("Lula") });
    await ctx.db.execute(sql`update things set data = data - 'latitude' - 'longitude' where name = 'Lula'`);
    const many = Array.from({ length: 30 }, (_, minute) => taken(date, `12:${String(minute + 10)}`, PARK, DANA));
    taken(another, "12:20", PARK, DANA);
    await look(date);
    await look(another);
    const [question] = await askedOn(date);
    const shown = question?.photos?.map(({ id }) => id) ?? [];
    expect(shown.length).toBeGreaterThan(5);
    expect(shown.length).toBeLessThanOrEqual(12);
    // From all of that time, and not only the first ones.
    expect(many.slice(20).some(({ id }) => shown.includes(id))).toBe(true);
    expect((await askedOn(another))[0]?.text).toBe("Is your photo from 12:20 PM from this? It shows Dana Whitfield.");
    // With a yes, it has all of them.
    await answer(question, "yes");
    expect(photosOf(await only(date))).toHaveLength(30);
  });

  it("are asked about three at a time, for one day", async () => {
    const date = "2026-03-18";
    const meals = [["Breakfast", "Lula", "08:30"], ["Lunch", "Kasama", "12:30"], ["Drinks", "Avec", "16:00"], ["Dinner", "Birrieria", "18:30"]] as const;
    for (const [at, [meal, place, time]] of meals.entries()) {
      await say(date, `22:3${at}`, `${meal} at ${place} was good`, { place: { name: place, reaction: null } });
      taken(date, time, [41.95, -87.65 + at / 50], DANA);
    }
    await ctx.db.execute(sql`update things set data = data - 'latitude' - 'longitude' where name in ('Lula', 'Kasama', 'Avec', 'Birrieria')`);
    const open = async () => (await askedOn(date)).filter(({ kind }) => kind === "photos");
    expect(await look(date)).toEqual({ changed: 0, asked: 3, isAway: false });
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
    const before = await open();
    expect(before).toHaveLength(3);
    // With one of them answered, there is room for the last.
    await answer(before[0], "no");
    expect(await look(date)).toEqual({ changed: 0, asked: 1, isAway: false });
    expect(await open()).toHaveLength(3);
  });

  it("are looked at again after an answer, with the day before", async () => {
    const [before, date] = ["2026-03-19", "2026-03-20"];
    const { question } = await maybe(date, DANA);
    await ctx.db.insert(days).values({ ownerId, day: before, lookedAroundAt: new Date() });
    const lookedAt = async () => (await ctx.pool.query<{ day: string; at: string | null }>("select day::text as day, looked_around_at::text as at from days where day in ($1, $2) order by day", [before, date])).rows.map(({ at }) => at === null);
    expect(await lookedAt()).toEqual([false, false]);
    await answer(question, "no");
    expect(await lookedAt()).toEqual([true, true]);
  });

  it("are not asked about any more once you took them off the day", async () => {
    const date = "2026-01-07";
    const { its, question } = await maybe(date, DANA);
    const [first, second] = its as [FakePhoto, FakePhoto];
    expect(question?.photos?.map(({ id }) => id)).toEqual([first.id, second.id]);
    const change = (off: boolean, ...its: FakePhoto[]) => send("PUT", `/api/days/${date}/photos`, { photos: its.map(({ id }) => id), off });
    await change(true, second);
    // Asked anew, about the one that is left.
    expect(await askedOn(date)).toEqual([]);
    await look(date);
    expect((await askedOn(date)).map(({ photos }) => photos?.map(({ id }) => id))).toEqual([[first.id]]);
    await change(true, first);
    await look(date);
    expect(await askedOn(date)).toEqual([]);
    await change(false, first, second);
    await look(date);
    expect((await askedOn(date)).map(({ photos }) => photos?.map(({ id }) => id))).toEqual([[first.id, second.id]]);
  });

  it("are not asked about once nobody remembers", async () => {
    const date = "2026-03-06";
    await say(date, "15:30", "Lunch at Lula was meh", { place: at("Lula") });
    taken(date, "12:20", [41.5, -87.5], DANA);
    await ctx.db.execute(sql`update things set data = data - 'latitude' - 'longitude' where name = 'Lula'`);
    expect(await look(date, later(date, 14))).toMatchObject({ asked: 0 });
    expect(await look(date, later(date, 13))).toMatchObject({ asked: 1 });
  });

  it("are asked about in the queue of all questions, where an answer counts for an entry you changed since", async () => {
    const date = "2026-03-07";
    const { question } = await maybe(date, DANA);
    const queue = await get<QuestionQueueDTO>("/api/questions");
    expect(queue.questions.find(({ id }) => id === question?.id)).toMatchObject({ date, photos: [{}, {}] });
    const entry = await only(date);
    await send("PUT", `/api/entries/${entry.id}`, asSaved(entry, { title: "Lunch at Lula, my words" }));
    // It is read again because of that, and the question is still there.
    await ctx.settled();
    expect((await askedOn(date)).map(({ id }) => id)).toContain(question?.id);
    await answer(question, "yes");
    expect(await only(date)).toMatchObject({ title: "Lunch at Lula, my words", sources: { photos: [{}, {}] } });
    expect(said(await only(date))).toEqual(["with Dana Whitfield in_person", "at Lula liked"]);
  });
});

describe("people in photos", () => {
  it("are asked about once, when their name could be somebody in the log", async () => {
    const [date, another] = ["2026-03-10", "2026-03-11"];
    const sam = face("Sam");
    for (const one of [date, another]) {
      await say(one, "20:40", "Dinner out again");
      taken(one, "19:05", JOES, DANA, sam);
    }
    expect(await look(date)).toEqual({ changed: 1, asked: 1, isAway: false });
    expect(await look(another)).toEqual({ changed: 1, asked: 0, isAway: false });
    const [question] = await askedOn(date);
    expect(question).toMatchObject({ kind: "face", text: 'Who is "Sam" in your photos?', photos: [{}] });
    expect(labels(question)).toEqual(["Sam Okafor", "Sam Reyes", "Someone new", "Leave them out"]);

    await ctx.db.update(days).set({ goneOverAt: sql`clock_timestamp()` });
    await answer(question, valueOf(question, "Sam Reyes"));
    expect(said(await only(date))).toEqual(["with Dana Whitfield photos in_person", "at Joe's Diner photos", "with Sam Reyes photos in_person"]);
    // He is in photos of other days as well, so those are all to be looked at again.
    expect((await daysToLookAround(ctx.db, { ownerId })).map((one) => one.day)).toEqual(expect.arrayContaining([date, another]));
    await look(another);
    expect(said(await only(another))).toContain("with Sam Reyes photos in_person");
    expect(await askedOn(another)).toEqual([]);
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
    expect((await get<ConnectionsDTO>("/api/connections")).immich.people).toContainEqual({ immichId: sam.id, person: expect.objectContaining({ name: "Sam Reyes" }) });
  });

  it("can be somebody new, or nobody to name", async () => {
    const date = "2026-03-12";
    const wilma = { id: randomUUID(), kind: "person", name: "Wilma Hart" };
    await send("PUT", `/api/entries/${randomUUID()}`, { date: "2019-05-13", title: "Met Wilma", newThings: [wilma], links: [{ thingId: wilma.id, role: "with", detail: { medium: "in_person" } }] }, 201);
    await say(date, "20:40", "Dinner in a big group");
    taken(date, "19:05", JOES, face("Wilma"), face("Sam O"));
    await look(date);
    const [sam, wil, more] = await askedOn(date);
    expect([sam?.text, wil?.text, more]).toEqual(['Is "Sam O" in your photos Sam Okafor?', 'Is "Wilma" in your photos Wilma Hart?', undefined]);
    expect(labels(wil)).toEqual(["Yes, Wilma Hart", "Someone new", "Leave them out"]);
    await answer(wil, "new");
    await answer(sam, "nobody");
    expect(await askedOn(date)).toEqual([]);
    const entry = await only(date);
    expect(said(entry)).toEqual(["at Joe's Diner photos", "with Wilma photos in_person"]);
    expect(entry.links[1]?.thing.id).not.toBe(wilma.id);
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
    // On the page of the day they are who you said, and the other one is not there.
    const { stops } = await get<{ stops: { people: { name: string; person: { name: string } | null }[] }[] }>(`/api/days/${date}/photos`);
    expect(stops[0]?.people.map(({ name, person }) => [name, person?.name])).toEqual([["Wilma", "Wilma"]]);
  });

  it("are settled when you say who they are on the page of a day", async () => {
    const date = "2026-03-13";
    const sam = face("Sam");
    await say(date, "20:40", "Dinner and a film");
    taken(date, "19:05", JOES, sam);
    await look(date);
    expect(await askedOn(date)).toHaveLength(1);
    await send("PUT", `/api/photo-people/${sam.id}`, { personId: known["Sam Okafor"] });
    expect(await askedOn(date)).toEqual([]);
    await look(date);
    expect(said(await only(date))).toContain("with Sam Okafor photos in_person");
  });

  it("are not asked about when you left them out before", async () => {
    const date = "2026-03-21";
    const [sam, stranger] = [face("Sam"), face("Barista")];
    await send("PUT", `/api/photo-people/${sam.id}`, { leaveOut: true });
    await send("PUT", `/api/photo-people/${stranger.id}`, { leaveOut: true });
    await say(date, "20:40", "Dinner with a view");
    taken(date, "19:05", JOES, DANA, sam, stranger);
    expect(await look(date)).toEqual({ changed: 1, asked: 0, isAway: false });
    expect(said(await only(date))).toEqual(["with Dana Whitfield photos in_person", "at Joe's Diner photos"]);
  });

  it("are not you, and two with the same name are one", async () => {
    const date = "2026-03-14";
    await say(date, "20:40", "Dinner with everyone I like");
    taken(date, "19:05", JOES, face("Pat"), face("Rosa Lind"));
    taken(date, "19:15", JOES, face("Rosa Lind"));
    await look(date);
    expect(said(await only(date))).toEqual(["with Rosa Lind photos in_person", "at Joe's Diner photos"]);
    expect((await people()).filter((name) => name === "Rosa Lind")).toHaveLength(1);
  });

  it("wait their turn when there are many", async () => {
    const date = "2026-03-15";
    await say(date, "20:40", "Dinner with half the town");
    taken(date, "19:05", JOES, face("Sam"), face("Sam R"), face("Sam O"), face("Dana W"));
    expect(await look(date)).toMatchObject({ asked: 3 });
    expect(await look(date)).toMatchObject({ asked: 0 });
    for (const question of await askedOn(date)) await answer(question, "nobody");
    expect(await look(date)).toMatchObject({ asked: 1 });
    for (const question of await askedOn(date)) await answer(question, "nobody");
  });
});

describe("plans of a day", () => {
  const plan = (uid: string, date: string, from: string, to: string, title: string, where = "") =>
    event(uid, `DTSTART;TZID=America/Chicago:${date.replaceAll("-", "")}T${from}00\nDTEND;TZID=America/Chicago:${date.replaceAll("-", "")}T${to}00\nSUMMARY:${title}${where ? `\nLOCATION:${where.replaceAll(",", "\\,")}` : ""}`);
  const planned = (...events: string[]) => {
    service.state.pages[FEED] = calendar("pat@example.test", ...events);
    ctx.connect.calendars.forget(`http://${service.host}${FEED}`);
  };
  beforeAll(async () => {
    planned();
    await send("POST", "/api/connections/calendars", { address: `http://${service.host}${FEED}`, timezone: "America/Chicago" });
  });

  it("that were kept say who and where", async () => {
    const date = "2026-04-06";
    planned(plan("tasting", date, "1800", "2000", "Wine tasting with Dana", "The Vault, 5 Elm St, Chicago"));
    await say(date, "20:40", "The wine tasting was fun");
    expect(await look(date)).toEqual({ changed: 1, asked: 0, isAway: false });
    const entry = await only(date);
    expect(said(entry)).toEqual(["with Dana Whitfield calendar in_person", "at The Vault calendar"]);
    expect(entry.sources.events).toMatchObject([{ title: "Wine tasting with Dana" }]);
    // The place is in the log from now on, and it is that one the next time.
    const places = (await get<ThingDTO[]>("/api/things?kind=place")).filter(({ name }) => name === "The Vault");
    expect(places).toHaveLength(1);
    ctx.connect.calendars.forget(`http://${service.host}${FEED}`);
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
    expect((await get<{ events: { usedIn: { id: string }[] }[] }>(`/api/days/${date}/events`)).events[0]?.usedIn).toMatchObject([{ id: entry.id }]);
    // Taken out of the calendar afterwards, it was there all the same.
    planned();
    expect(await look(date)).toMatchObject({ changed: 0 });
    expect(await only(date)).toEqual(entry);
  });

  it("say nothing about where, when two places are called that", async () => {
    const date = "2026-04-05";
    const crypts = [1, 2].map(() => ({ id: randomUUID(), kind: "place", name: "The Crypt", allowSameName: true }));
    await send("PUT", `/api/entries/${randomUUID()}`, { date: "2019-05-14", title: "Two of a kind", newThings: crypts, links: crypts.map(({ id }) => ({ thingId: id, role: "at" })) }, 201);
    planned(plan("crypt", date, "1800", "2000", "Wine tasting with Dana", "The Crypt, 5 Elm St, Chicago"));
    const note = await say(date, "20:40", "That wine tasting was fun");
    await look(date);
    expect(said(await only(date))).toEqual(["with Dana Whitfield calendar in_person"]);
    expect(await only(date)).toMatchObject({ sources: { events: [{ title: "Wine tasting with Dana" }] } });
    // With other words, the plan is not of it any more either.
    lined.notes.set("Fixed the door", [form("")]);
    await send("PATCH", `/api/notes/${note.id}`, { text: "Fixed the door" });
    await ctx.settled();
    expect(await only(date)).toMatchObject({ title: "Fixed the door", links: [], filledIn: false, sources: { events: [] } });
    planned();
  });

  it("say who was there and not that it was at work", async () => {
    const date = "2026-04-04";
    planned(plan("review", date, "1500", "1600", "Budget review with Dana", "The office"));
    await say(date, "16:40", "The budget review went fine");
    await look(date);
    expect(said(await only(date))).toEqual(["with Dana Whitfield calendar in_person"]);
    planned();
  });

  it("are asked about when they may have been, and are on it after a yes", async () => {
    const [date, another] = ["2026-04-07", "2026-04-08"];
    planned(...[date, another].map((one) => plan(`dinner ${one}`, one, "1800", "2000", "Dinner with Dana", "The Vault, 5 Elm St, Chicago")));
    await say(date, "21:40", "Dinner was nice, onion soup again", { ate: plain("onion soup") });
    await say(another, "21:40", "Dinner was nice");
    expect(await look(date)).toEqual({ changed: 0, asked: 1, isAway: false });
    const question = (await askedOn(date)).find(({ kind }) => kind === "event");
    expect(question).toMatchObject({ text: 'Was this "Dinner with Dana" from your calendar? It was planned at The Vault.' });
    await answer(question, "yes");
    const entry = await only(date);
    expect(said(entry)).toEqual(["with Dana Whitfield in_person", "at The Vault", "ate Onion soup"]);
    expect(entry.sources.events).toMatchObject([{ title: "Dinner with Dana" }]);
    expect(await askedOn(date)).toEqual([]);
    expect((await get<ThingDTO[]>("/api/things?kind=dish")).find(({ name }) => name === "Onion soup")).toMatchObject({ place: { name: "The Vault" } });
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
    expect(await only(date)).toEqual(entry);

    await look(another);
    await answer((await askedOn(another)).find(({ kind }) => kind === "event"), "no");
    expect(await look(another)).toEqual({ changed: 0, asked: 0, isAway: false });
    expect(await only(another)).toMatchObject({ links: [], sources: { events: [] } });
    expect(await askedOn(another)).toEqual([]);
  });

  it("of an entry of yours are not given to another", async () => {
    const date = "2026-04-09";
    planned(plan("club", date, "1800", "2000", "Book club with Dana"));
    const { events } = await get<{ events: { id: string; title: string; startsAt: string }[] }>(`/api/days/${date}/events`);
    const [club] = events;
    await send("PUT", `/api/entries/${randomUUID()}`, { date, title: "Our club", links: [], events: [{ id: club?.id, title: club?.title, startsAt: club?.startsAt }] }, 201);
    await say(date, "20:40", "Book club ran late");
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
  });

  it("leave what they said when the calendar does not answer", async () => {
    const date = "2026-04-10";
    planned(plan("tasting two", date, "1800", "2000", "Cheese tasting with Dana"));
    await say(date, "20:40", "The cheese tasting was fun");
    await look(date);
    const before = await only(date);
    expect(said(before)).toEqual(["with Dana Whitfield calendar in_person"]);
    service.state.pages[FEED] = 503;
    ctx.connect.calendars.forget(`http://${service.host}${FEED}`);
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: true });
    expect(await only(date)).toEqual(before);
    planned();
  });
});

describe("which days are looked at", () => {
  const due = async (now?: Date) => (await daysToLookAround(ctx.db, { ownerId, ...(now ? { now } : {}) })).map((one) => one.day);

  it("are those that the assistant went over, each time it did", async () => {
    const date = "2026-05-04";
    const note = await say(date, "12:00", "Sorted the mail");
    expect(await due()).not.toContain(date);
    await goOver(ctx.db, assistant, ownerId, date);
    // Written a moment ago, so it is gone over once more, and there is no point in looking before that.
    expect(await due()).not.toContain(date);
    await ctx.db.update(notes).set({ updatedAt: sql`now() - interval '5 minutes'` }).where(eq(notes.id, note.id));
    expect((await daysToGoOver(ctx.db, { quietMs: 0, ownerId })).map((one) => one.day)).not.toContain(date);
    expect(await due()).toContain(date);
    await look(date);
    expect(await due(later(date, 20))).not.toContain(date);
    await ctx.db.update(days).set({ goneOverAt: sql`clock_timestamp()` }).where(eq(days.day, date));
    expect(await due(later(date, 20))).toContain(date);
  });

  it("come up now and then for two weeks, the older the less often", async () => {
    const date = "2026-05-05";
    await ctx.db.insert(days).values({ ownerId, day: date, goneOverAt: new Date("2026-05-06T09:00:00Z"), lookedAroundAt: new Date("2026-05-06T09:01:00Z") });
    const at = (moment: string) => due(new Date(moment)).then((all) => all.includes(date));
    expect(await at("2026-05-06T09:50:00Z")).toBe(false);
    expect(await at("2026-05-06T10:05:00Z")).toBe(true);
    await ctx.db.update(days).set({ lookedAroundAt: new Date("2026-05-10T12:00:00Z") }).where(eq(days.day, date));
    expect(await at("2026-05-10T16:50:00Z")).toBe(false);
    expect(await at("2026-05-10T17:05:00Z")).toBe(true);
    await ctx.db.update(days).set({ lookedAroundAt: new Date("2026-05-18T01:00:00Z") }).where(eq(days.day, date));
    expect(await at("2026-05-18T23:00:00Z")).toBe(true);
    expect(await at("2026-05-19T23:00:00Z")).toBe(false);
  });

  describe("when Immich or a calendar does not answer", () => {
    const now = new Date();
    const after = (hours: number) => new Date(now.getTime() + hours * 3_600_000);
    /** A day that the assistant went over a moment ago, with nothing newer in it. */
    const goneOver = async (date: string, text: string, time = "20:40") => {
      const note = await say(date, time, text);
      await ctx.db.update(notes).set({ updatedAt: sql`now() - interval '1 hour'` }).where(eq(notes.id, note.id));
      await ctx.db.insert(days).values({ ownerId, day: date, goneOverAt: sql`now() - interval '1 minute'` });
    };
    const calendarIs = (page: string | number) => {
      service.state.pages[FEED] = page;
      ctx.connect.calendars.forget(`http://${service.host}${FEED}`);
    };
    const working = () => calendarIs(calendar("pat@example.test"));
    afterEach(working);

    it("come up again until it does, however old they are", async () => {
      const date = "2023-10-10";
      await goneOver(date, "Dinner on the last warm evening");
      const photo = taken(date, "19:05", JOES, DANA);
      expect(await due(now)).toContain(date);
      calendarIs(503);
      immich.state.down = true;
      expect(await look(date, now)).toEqual({ changed: 0, asked: 0, isAway: true });
      expect(await due(after(0.9))).not.toContain(date);
      for (const hours of [1.1, 24, 30 * 24]) expect(await due(after(hours))).toContain(date);
      // With one of the two back, the entry has what that one says, and the other is still to come.
      immich.state.down = false;
      expect(await look(date, after(2))).toEqual({ changed: 1, asked: 0, isAway: true });
      expect(photosOf(await only(date))).toEqual([photo.id]);
      expect(await due(after(30 * 24))).toContain(date);
      working();
      expect(await look(date, after(5))).toEqual({ changed: 0, asked: 0, isAway: false });
      for (const hours of [5, 24, 30 * 24]) expect(await due(after(hours))).not.toContain(date);
    });

    it("wait longer each time, but never more than a day", async () => {
      const date = "2023-10-11";
      await goneOver(date, "Nothing much today");
      calendarIs(404);
      let at = 0;
      for (const wait of [1, 2, 4, 8, 16, 24, 24, 24]) {
        expect(await look(date, after(at))).toMatchObject({ isAway: true });
        expect(await due(after(at + wait - 0.1))).not.toContain(date);
        at += wait + 0.1;
        expect(await due(after(at))).toContain(date);
      }
      // It is nothing you did to the day.
      const [row] = await ctx.db.select({ created: days.createdAt, changed: days.updatedAt }).from(days).where(eq(days.day, date));
      expect(row?.changed).toEqual(row?.created);
      // Right now, for whoever asks for it.
      expect((await daysToLookAround(ctx.db, { ownerId, now: after(0), evenNow: true })).map((one) => one.day)).toContain(date);
      working();
      await look(date, after(at));
      // The next time something is wrong, the waiting begins small again.
      calendarIs(503);
      await ctx.db.update(days).set({ goneOverAt: sql`clock_timestamp()` }).where(eq(days.day, date));
      await look(date, after(at));
      expect(await due(after(at + 1.1))).toContain(date);
    });

    it("come up again when it was only the evening before that could not be read", async () => {
      const [before, date] = ["2023-10-13", "2023-10-14"];
      await goneOver(date, "Home from the quiz, what a night", "00:30");
      const { calendars } = ctx.connect;
      const half = { ...ctx.connect, calendars: { ...calendars, eventsOn: (address: string, day: string, zone: string) => (day === before ? Promise.reject(new FeedProblem("away", "Not now")) : calendars.eventsOn(address, day, zone)) } };
      expect(await lookAround(ctx.db, half, ownerId, date, now)).toMatchObject({ isAway: true });
      expect(await due(after(24))).toContain(date);
      expect(await look(date, after(24))).toMatchObject({ isAway: false });
      expect(await due(after(48))).not.toContain(date);
    });

    it("are looked at right away once there is a reason to", async () => {
      const date = "2023-10-15";
      await goneOver(date, "Raked the leaves");
      calendarIs(503);
      await look(date, now);
      expect(await due(after(0.1))).not.toContain(date);
      // Something else about the day.
      await goOver(ctx.db, assistant, ownerId, date);
      expect(await due(after(0.1))).toContain(date);
      await look(date, now);
      expect(await due(after(0.1))).not.toContain(date);
      // Something else about what is connected.
      await lookAgain(ctx.db, ownerId);
      expect(await due(after(0.1))).toContain(date);
      working();
      await look(date, now);
    });

    it("do not keep the others from their turn", async () => {
      await ctx.db.update(days).set({ goneOverAt: sql`now() - interval '1 minute'`, lookedAroundAt: sql`now()`, lookTries: 0, lookNextAt: null });
      const dates = ["2023-10-16", "2023-10-17", "2023-10-18"];
      const photos: string[][] = [];
      for (const [at, date] of dates.entries()) {
        await goneOver(date, `Dinner number ${at + 1} at last`);
        photos.push([taken(date, "19:05", JOES).id]);
      }
      // A calendar that is gone for good. Every day is tried once before any of them is tried again, and gets its photos all the same.
      calendarIs(404);
      const nights = startNights({ db: ctx.db, assistant, connect: ctx.connect, everyMs: 20, log: () => undefined });
      await expect.poll(async () => Promise.all(dates.map(async (date) => photosOf(await only(date)))), { timeout: 5000 }).toEqual(photos);
      await nights.stop();
      expect((await ctx.db.select({ tries: days.lookTries }).from(days).where(inArray(days.day, dates))).map(({ tries }) => tries)).toEqual([1, 1, 1]);
      expect(await due(after(0.5))).toEqual([]);
      // From then on it is whichever waited longest, and the newest first was tried first.
      await look("2023-10-17", after(0.5));
      expect(await due(after(3))).toEqual(["2023-10-18", "2023-10-16", "2023-10-17"]);
      await ctx.db.insert(days).values({ ownerId, day: "2023-10-09", goneOverAt: sql`now() - interval '1 minute'` });
      expect((await due(after(3)))[0]).toBe("2023-10-09");
      working();
      for (const date of ["2023-10-09", ...dates]) await look(date, after(1));
    });
  });

  it("are all of them after a new connection, and none without one", async () => {
    await ctx.db.update(days).set({ goneOverAt: sql`now() - interval '2 minutes'`, lookedAroundAt: sql`now()` });
    await ctx.db.update(notes).set({ updatedAt: sql`now() - interval '1 hour'` });
    expect(await due()).toEqual([]);
    const { rows } = await ctx.pool.query<{ day: string }>("select day::text as day from days where owner_id = $1 order by day desc", [ownerId]);
    await connectImmich();
    expect(await due()).toEqual(rows.map((row) => row.day));
    await ctx.pool.query("update days set looked_around_at = now()");
    const { calendars } = await get<ConnectionsDTO>("/api/connections");
    for (const { id } of calendars) await send("DELETE", `/api/connections/calendars/${id}`);
    expect(await due()).toEqual([]);
    service.state.pages[FEED] = calendar("pat@example.test");
    const { calendars: [again] } = await send<ConnectionsDTO>("POST", "/api/connections/calendars", { address: `http://${service.host}${FEED}`, timezone: "America/Chicago" });
    expect(await due()).toEqual(rows.map((row) => row.day));
    await ctx.pool.query("update days set looked_around_at = now()");
    await send("DELETE", `/api/connections/calendars/${again?.id}`);
    await send("DELETE", "/api/connections/immich");
    await ctx.pool.query("update days set looked_around_at = null");
    expect(await due()).toEqual([]);
    await connectImmich();
  });

  it("are done in the run each night, after going over them", async () => {
    const date = "2026-05-07";
    await ctx.pool.query("update days set looked_around_at = now(), gone_over_at = now()");
    await say(date, "20:40", "Dinner after the storm");
    taken(date, "19:05", JOES, DANA);
    await ctx.db.update(notes).set({ updatedAt: sql`now() - interval '1 hour'` });
    const lines: string[] = [];
    const nights = startNights({ db: ctx.db, assistant, connect: ctx.connect, everyMs: 20, log: (line) => lines.push(line) });
    await expect.poll(async () => said(await only(date)), { timeout: 5000 }).toEqual(["with Dana Whitfield photos in_person", "at Joe's Diner photos"]);
    await nights.stop();
    expect(lines).toEqual([]);
  });

  it("are done right after you took photos off one, and not only in the next run", async () => {
    const date = "2026-05-09";
    await ctx.pool.query("update days set looked_around_at = now(), gone_over_at = now()");
    await say(date, "20:40", "Dinner in the garden");
    const its = [taken(date, "19:05", JOES, DANA), taken(date, "19:20", JOES, GRANDMA)] as const;
    await ctx.db.insert(days).values({ ownerId, day: date, goneOverAt: new Date() });
    await look(date);
    expect(said(await only(date))).toHaveLength(3);
    // The next run by itself would be tomorrow.
    const nights = startNights({ db: ctx.db, assistant, connect: ctx.connect, everyMs: 86_400_000, soonMs: 20 });
    await send("PUT", `/api/days/${date}/photos`, { photos: [its[1].id], off: true });
    nights.nudge();
    nights.nudge();
    await expect.poll(async () => said(await only(date)), { timeout: 5000 }).toEqual(["with Dana Whitfield photos in_person", "at Joe's Diner photos"]);
    await nights.stop();
    nights.nudge();
  });

  it("are nobody else's", async () => {
    const date = "2026-05-08";
    await send<{ note: NoteDTO }>("PUT", `/api/notes/${randomUUID()}`, { capturedAt: clock(date, "20:40"), timezone: "America/Chicago", text: "Dinner of somebody else" }, 201, other);
    await ctx.settled();
    taken(date, "19:05", JOES, DANA);
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
    const theirs = await send<{ entries: EntryDTO[]; asked: AskedDTO[] }>("GET", `/api/days/${date}`, undefined, 200, other);
    expect(theirs.entries[0]).toMatchObject({ links: [], sources: { photos: [] } });

    // Theirs come up in the run each night like yours, and not among yours.
    await send("PUT", "/api/connections/immich", { key: "stand-in-key" }, 200, other);
    const { rows: [note] } = await ctx.pool.query<{ owner_id: string }>("select owner_id from notes where text = 'Dinner of somebody else'");
    const otherId = note?.owner_id ?? "";
    await ctx.pool.query("update notes set updated_at = now() - interval '1 hour'");
    await ctx.db.insert(days).values({ ownerId: otherId, day: date, goneOverAt: new Date() });
    expect((await daysToLookAround(ctx.db)).filter((one) => one.ownerId === otherId)).toEqual([{ ownerId: otherId, day: date }]);
    expect((await daysToLookAround(ctx.db, { ownerId })).filter((one) => one.ownerId === otherId)).toEqual([]);
  });
});

describe("a photo on a note", () => {
  /** What a phone hands over of a photo in Immich: as long as that one, and not the same, since where it was taken is blanked out. */
  const fileOf = (photo: FakePhoto) => ({ clientId: randomUUID(), kind: photo.type === "VIDEO" ? "video" : "photo", mimeType: photo.type === "VIDEO" ? "video/mp4" : "image/jpeg", byteSize: photo.size });
  /** Those of one length are the same file, unless they are filled with something else. */
  const arrive = async (files: readonly ReturnType<typeof fileOf>[], as = cookie, filled = 7) => {
    for (const { clientId, byteSize } of files) {
      const res = await ctx.app.request(`/api/media/${clientId}`, { method: "PUT", headers: { origin: BASE_URL, cookie: as }, body: Buffer.alloc(byteSize, filled) });
      expect(res.status).toBe(200);
    }
    await ctx.settled();
  };
  const sayWith = async (date: string, time: string, text: string, photos: readonly FakePhoto[], some: Parameters<typeof form>[1] = {}, more: object = {}) => {
    const files = photos.map(fileOf);
    const note = await say(date, time, text, some, { attachments: files, ...more });
    await arrive(files);
    return note;
  };
  let sizes = 900;
  /** One in Immich, of a size that no other has. */
  const ownOne = (...its: Parameters<typeof taken>) => {
    sizes += 1;
    return Object.assign(taken(...its), { size: sizes });
  };
  const filesOf = (entry: EntryDTO | undefined) => entry?.sources.notes.flatMap(({ media }) => media.map(({ takenAt }) => takenAt));
  const stopsOn = async (date: string) => (await get<DayPhotosDTO>(`/api/days/${date}/photos`)).stops;

  it("says when, where and with whom it was, and is there once", async () => {
    const date = "2026-03-23";
    const [another, its] = [taken(date, "19:05", JOES, DANA), ownOne(date, "19:20", JOES, GRANDMA)];
    await sayWith(date, "22:30", "The cake!!", [its]);
    expect(filesOf(await only(date))).toEqual([null]);
    expect(await look(date)).toEqual({ changed: 1, asked: 0, isAway: false });
    const entry = await only(date);
    expect(said(entry).sort()).toEqual(["at Joe's Diner photos", "with Dana Whitfield photos in_person", "with Grandma photos in_person"]);
    // The other one from there is on the entry as well.
    expect(photosOf(entry)).toEqual([another.id]);
    expect(filesOf(entry)).toEqual([clock(date, "19:20")]);
    const saved = await changedAt(entry.id);
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
    expect(await changedAt(entry.id)).toBe(saved);

    // The page of the day says that those photos are used, and adding them to the entry by hand shows none twice.
    const [stop, more] = await stopsOn(date);
    expect(more).toBeUndefined();
    expect(stop).toMatchObject({ photos: [{ id: another.id }, { id: its.id }], usedIn: [{ id: entry.id }] });
    await send("PUT", `/api/entries/${entry.id}`, asSaved(entry, { photos: stop?.photos ?? [] }));
    expect(photosOf(await only(date))).toEqual([another.id]);
    await send("PUT", `/api/entries/${entry.id}`, asSaved(await only(date), { photos: [] }));
    expect(photosOf(await only(date))).toEqual([]);
    // Still used, for being on the note.
    expect((await stopsOn(date))[0]?.usedIn).toMatchObject([{ id: entry.id }]);
  });

  it("is still that note's when you took it off the day", async () => {
    const date = "2026-01-09";
    const [another, its] = [taken(date, "19:05", JOES, DANA), ownOne(date, "19:20", JOES, GRANDMA)];
    await sayWith(date, "22:30", "Seconds, please", [its]);
    await look(date);
    await send("PUT", `/api/days/${date}/photos`, { photos: [another.id, its.id], off: true });
    await look(date);
    // Nobody who was only on the other one is left, and what the one on the note says stays.
    const entry = await only(date);
    expect(said(entry)).toEqual(["with Grandma photos in_person", "at Joe's Diner photos"]);
    expect(photosOf(entry)).toEqual([]);
    expect(filesOf(entry)).toEqual([clock(date, "19:20")]);
    expect(await stopsOn(date)).toEqual([]);
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
  });

  it("says so without a word, and for a video", async () => {
    const date = "2026-03-24";
    const clip = Object.assign(ownOne(date, "15:10", [41.2, -87.2], DANA), { type: "VIDEO" as const });
    const files = [fileOf(clip)];
    await write(date, null, { capturedAt: clock(date, "21:00"), attachments: files });
    await arrive(files);
    expect(await look(date)).toEqual({ changed: 1, asked: 0, isAway: false });
    expect(said(await only(date))).toEqual(["with Dana Whitfield photos in_person"]);
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
  });

  it("is of that note, whatever another says, and of all it is on", async () => {
    const date = "2026-03-25";
    const its = ownOne(date, "19:20", JOES, GRANDMA);
    await say(date, "19:40", "Dinner was great");
    await sayWith(date, "21:30", "That pie", [its]);
    await sayWith(date, "22:30", "And once more", [its]);
    await look(date);
    expect((await entriesOn(date)).map(said)).toEqual([[], ["with Grandma photos in_person", "at Joe's Diner photos"], ["with Grandma photos in_person", "at Joe's Diner photos"]]);
    const [stop] = await stopsOn(date);
    expect(stop?.usedIn).toHaveLength(2);
    // One you put on the dinner yourself is there, whatever it is on besides.
    const [dinner] = (await entriesOn(date)) as [EntryDTO];
    await send("PUT", `/api/entries/${dinner.id}`, asSaved(dinner, { photos: stop?.photos ?? [] }));
    await look(date);
    expect((await entriesOn(date)).map(photosOf)).toEqual([[its.id], [], []]);
    expect((await stopsOn(date))[0]?.usedIn).toHaveLength(3);
  });

  it("is not given to another when its note is on an entry of yours", async () => {
    const date = "2026-03-26";
    const its = ownOne(date, "19:20", JOES, DANA);
    await sayWith(date, "21:30", "That pie", [its]);
    await say(date, "21:40", "So much cream");
    const [mine, cream] = await entriesOn(date);
    if (!mine || !cream) throw new Error("There are no two entries");
    // Made of two notes by you, and there is nothing new in it to read.
    await send("PUT", `/api/entries/${mine.id}`, asSaved(mine, { title: "So much cream", body: "That pie", noteIds: [...asSaved(mine).noteIds ?? [], ...asSaved(cream).noteIds ?? []] }));
    await ctx.settled();
    await say(date, "19:40", "Dinner was great");
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
    expect((await entriesOn(date)).map(({ links }) => links)).toEqual([[], []]);
  });

  it("says who was there and where on its entry when you changed that, but for what you took off", async () => {
    const date = "2026-05-20";
    const its = ownOne(date, "19:20", JOES, DANA);
    await sayWith(date, "21:30", "That custard", [its]);
    const mine = await only(date);
    await send("PUT", `/api/entries/${mine.id}`, asSaved(mine, { title: "Custard, at last" }));
    await ctx.settled();
    expect(await look(date)).toMatchObject({ changed: 1 });
    const filled = await only(date);
    expect(filled).toMatchObject({ title: "Custard, at last", filledIn: true });
    expect(said(filled)).toEqual(["with Dana Whitfield photos in_person", "at Joe's Diner photos"]);
    await send("PUT", `/api/entries/${mine.id}`, asSaved(filled, { links: asSaved(filled).links?.filter(({ role }) => role === "at") ?? [] }));
    await ctx.settled();
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
    expect(said(await only(date))).toEqual(["at Joe's Diner photos"]);
  });

  it("says who was there and where on an entry of several notes as well, once you wrote more in it", async () => {
    const date = "2026-03-22";
    const its = ownOne(date, "19:20", JOES, DANA);
    await sayWith(date, "21:30", "That pudding", [its]);
    await say(date, "21:40", "Twice the custard");
    lined.together.set("Twice the custard", "That pudding");
    expect(await goOver(ctx.db, assistant, ownerId, date)).toMatchObject({ joined: 1 });
    const joined = await only(date);
    await send("PUT", `/api/entries/${joined.id}`, asSaved(joined, { body: `${joined.body}\n\nNo room for cheese.` }));
    await ctx.settled();
    expect(await look(date)).toMatchObject({ changed: 1 });
    const filled = await only(date);
    expect(filled.filledIn).toBe(true);
    expect(filled.sources.notes).toMatchObject([{ byHand: true }, { text: "That pudding" }, { text: "Twice the custard" }]);
    expect(filled.body).toMatch(/No room for cheese\.$/);
    expect(said(filled)).toEqual(["with Dana Whitfield photos in_person", "at Joe's Diner photos"]);
    // The photo is still on its note, and there once.
    expect(filesOf(filled)).toEqual([clock(date, "19:20")]);
    expect(photosOf(filled)).toEqual([]);
    const saved = await changedAt(filled.id);
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
    expect(await changedAt(filled.id)).toBe(saved);
  });

  it("leaves what it said when it is gone from Immich, or that does not answer", async () => {
    const date = "2026-03-27";
    const its = ownOne(date, "19:20", JOES, DANA);
    await sayWith(date, "21:30", "That pie", [its]);
    await look(date);
    const before = await only(date);
    expect(said(before)).toHaveLength(2);
    immich.state.down = true;
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: true });
    immich.state.down = false;
    its.isTrashed = true;
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
    expect(await only(date)).toEqual(before);
    // Back again, it is looked at like before.
    its.isTrashed = false;
    its.people = [];
    expect(await look(date)).toMatchObject({ changed: 1 });
    expect(said(await only(date))).toEqual(["at Joe's Diner photos"]);
  });

  it("shows where a place is, though nothing about the entry changes", async () => {
    const date = "2026-03-28";
    const spot: [number, number] = [41.4, -87.9];
    await sayWith(date, "21:30", "Dinner at Avec, wow", [ownOne(date, "19:20", spot)], { place: at("Avec") });
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
    const place = (await get<ThingDTO[]>("/api/things?kind=place")).find(({ name }) => name === "Avec");
    expect(place?.data).toMatchObject({ latitude: spot[0], longitude: spot[1] });
  });

  it("asks who somebody in it is", async () => {
    const date = "2026-03-29";
    await sayWith(date, "21:30", "That pie", [ownOne(date, "19:20", JOES, face("Sam O"))]);
    expect(await look(date)).toEqual({ changed: 1, asked: 1, isAway: false });
    const [question] = await askedOn(date);
    expect(question).toMatchObject({ kind: "face" });
    await answer(question, valueOf(question, "Yes, Sam Okafor"));
    await look(date);
    expect(said(await only(date))).toContain("with Sam Okafor photos in_person");
  });

  it("is another one when its size, its kind or its day is not the same, or when it has not arrived", async () => {
    const date = "2026-04-13";
    const [size, kind, early, waiting] = [ownOne(date, "19:20", JOES, DANA), ownOne(date, "19:21", JOES, DANA), ownOne("2026-04-11", "19:20", JOES, DANA), ownOne(date, "19:22", JOES, DANA)];
    await sayWith(date, "10:10", "One", [{ ...size, size: size.size + 5000 }]);
    await sayWith(date, "10:20", "Two", [{ ...kind, type: "VIDEO" }]);
    await sayWith(date, "10:30", "Three", [early]);
    await say(date, "10:40", "Four", {}, { attachments: [fileOf(waiting)] });
    await look(date);
    await look("2026-04-11");
    const its = await entriesOn(date);
    expect(its.map(({ links }) => links)).toEqual([[], [], [], []]);
    expect(its.flatMap(filesOf)).toEqual([null, null, null, null]);
    expect((await stopsOn(date))[0]?.usedIn).toEqual([]);
  });

  it("can move to another entry, together with somebody only it knows", async () => {
    const date = "2026-04-28";
    await say(date, "22:10", "The tent is up in the garden");
    const its = taken(date, "20:20", [42.4, -87.9], face("Aunt Rosa"));
    await look(date);
    expect(said(await only(date))).toEqual(["with Aunt Rosa photos in_person"]);
    // Written right after it was taken, and it arrives only now.
    await say(date, "20:40", "What a wonderful evening in the park");
    expect(await look(date)).toMatchObject({ changed: 2, isAway: false });
    const [garden, park] = ["The tent is up in the garden", "What a wonderful evening in the park"].map((title) => (entry: EntryDTO) => entry.title === title);
    const entries = await entriesOn(date);
    expect([garden, park].map((isOne) => entries.filter(isOne ?? Boolean).map((entry) => [said(entry), photosOf(entry)]))).toEqual([[[[], []]], [[["with Aunt Rosa photos in_person"], [its.id]]]]);
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
  });

  it("is found the day after too, and says there when it was taken, not who was there", async () => {
    const [date, next] = ["2026-04-15", "2026-04-16"];
    const its = ownOne(date, "21:10", JOES, DANA);
    await sayWith(next, "09:30", "Last night was fun", [its]);
    await say(date, "22:30", "Dinner was great");
    await look(date);
    await look(next);
    // What was written that very evening is about it all the same.
    expect(photosOf(await only(date))).toEqual([its.id]);
    expect(said(await only(date))).toHaveLength(2);
    const entry = await only(next);
    expect(filesOf(entry)).toEqual([clock(date, "21:10")]);
    expect(said(entry)).toEqual([]);
    expect((await stopsOn(date))[0]?.usedIn.map(({ id }) => id)).toContain(entry.id);

    // That it is not among the photos of the next day does not mean that it is gone.
    const after = "2026-04-19";
    await sayWith(after, "13:30", "Lunch was fun", [ownOne("2026-04-18", "21:10", PARK)]);
    const lunch = taken(after, "12:30", JOES, DANA);
    await look("2026-04-18");
    await look(after);
    expect(said(await only(after))).toEqual(["with Dana Whitfield photos in_person", "at Joe's Diner photos"]);
    lunch.people = [];
    await look(after);
    expect(said(await only(after))).toEqual(["at Joe's Diner photos"]);
  });

  it("is the one that says where it was, when Immich has a copy from another app too", async () => {
    const date = "2026-04-20";
    // Without where it was, Immich does not know the timezone either. By the clock everywhere, one comes before it and one after.
    const copy = Object.assign(ownOne(date, "19:20", null), { offset: 0 });
    const its = Object.assign(taken(date, "19:20", JOES, DANA), { size: copy.size });
    const more = Object.assign(taken(date, "19:20", null), { size: copy.size, offset: -8 });
    await sayWith(date, "21:30", "That pie", [its]);
    await look(date);
    const entry = await only(date);
    expect(said(entry)).toEqual(["with Dana Whitfield photos in_person", "at Joe's Diner photos"]);
    expect(filesOf(entry)).toEqual([clock(date, "19:20")]);
    // There is one photo, however often Immich has it.
    expect(photosOf(entry)).toEqual([]);
    const stops = await stopsOn(date);
    expect(stops.flatMap(({ photos }) => photos.map(({ id }) => id)).sort()).toEqual([copy.id, its.id, more.id].sort());
    expect(stops.map(({ usedIn }) => usedIn.map(({ id }) => id))).toEqual(stops.map(() => [entry.id]));
  });

  it("is told apart from another one of the same length", async () => {
    const date = "2026-04-22";
    const walk = ownOne(date, "10:00", [41.3, -87.1], DANA);
    const pie = Object.assign(taken(date, "19:20", JOES, GRANDMA), { size: walk.size });
    const [first, second] = [[fileOf(walk)], [fileOf(pie)]];
    await say(date, "10:05", "What a morning", {}, { attachments: first });
    await arrive(first);
    await say(date, "21:30", "That pie", {}, { attachments: second });
    await arrive(second, cookie, 8);
    await look(date);
    const its = await entriesOn(date);
    expect(its.map(filesOf)).toEqual([[clock(date, "10:00")], [clock(date, "19:20")]]);
    expect(its.map((entry) => said(entry).sort())).toEqual([["with Dana Whitfield photos in_person"], ["at Joe's Diner photos", "with Grandma photos in_person"]]);
    expect((await stopsOn(date)).map(({ usedIn }) => usedIn.map(({ id }) => id))).toEqual(its.map(({ id }) => [id]));
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
  });

  it("is left alone when it could be either of two, whatever it was taken for", async () => {
    const date = "2026-04-23";
    const walk = ownOne(date, "10:00", PARK, DANA);
    Object.assign(taken(date, "14:00", [41.2, -87.2], GRANDMA), { size: walk.size });
    const [first, second] = [[fileOf(walk)], [fileOf(walk)]];
    await say(date, "21:30", "That smile", {}, { attachments: first });
    await arrive(first);
    await say(date, "22:30", "And that one", {}, { attachments: second });
    await arrive(second, cookie, 8);
    const without = { changed: 0, asked: 0, isAway: false };
    expect(await look(date)).toEqual(without);
    expect((await entriesOn(date)).map((entry) => [said(entry), filesOf(entry)])).toEqual([[[], [null]], [[], [null]]]);

    // As it was before anybody compared the two: both are the first one there is.
    const ids = [...first, ...second].map(({ clientId }) => clientId);
    await ctx.pool.query("update media set immich_asset_id = $1, taken_at = $2, lat = $3, lng = $4 where client_id = any($5)", [walk.id, clock(date, "10:00"), ...PARK, ids]);
    expect((await entriesOn(date)).flatMap(filesOf)).toEqual([clock(date, "10:00"), clock(date, "10:00")]);
    expect(await look(date)).toEqual(without);
    expect((await entriesOn(date)).flatMap(filesOf)).toEqual([null, null]);
    expect((await ctx.pool.query("select immich_asset_id, taken_at, lat, lng from media where client_id = any($1)", [ids])).rows).toEqual(ids.map(() => ({ immich_asset_id: null, taken_at: null, lat: null, lng: null })));
  });

  it("is of another as well when you said so", async () => {
    const date = "2026-04-21";
    await ctx.db.execute(sql`update things set data = data - 'latitude' - 'longitude' where name = 'Lula'`);
    await say(date, "15:30", "Lunch at Lula was good", { place: at("Lula") });
    const [its, rest] = [ownOne(date, "12:20", PARK, DANA), taken(date, "12:50", PARK)];
    await look(date);
    const [question] = await askedOn(date);
    expect(question).toMatchObject({ kind: "photos", photos: [{ id: its.id }, { id: rest.id }] });
    await answer(question, "yes");
    await sayWith(date, "16:30", "Their menu", [its]);
    // Somebody gets a name later.
    its.people = [DANA, GRANDMA];
    await look(date);
    const [lunch, menu] = await entriesOn(date);
    expect(said(lunch)).toEqual(["with Dana Whitfield in_person", "with Grandma photos in_person", "at Lula liked"]);
    expect(said(menu)).toEqual(expect.arrayContaining(["with Dana Whitfield photos in_person", "with Grandma photos in_person"]));
    // The day shows it once.
    expect([photosOf(lunch), photosOf(menu)]).toEqual([[rest.id], []]);
  });

  it("can be a screenshot, which says nothing, and is there once", async () => {
    const date = "2026-04-24";
    const chat = Object.assign(screenshot(date, "19:50", "Dana", "The tent is yours"), { size: 1500 });
    await sayWith(date, "20:40", "Dana texted, I can have her tent", [chat], { people: ["Dana"], how: "message" });
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
    const entry = await only(date);
    expect(said(entry)).toEqual(["with Dana Whitfield message"]);
    // Nor when it was.
    expect([photosOf(entry), filesOf(entry), entry.sources.notes[0]?.media[0]?.screenshot]).toEqual([[], [null], true]);
    expect(await stopsOn(date)).toMatchObject([{ photos: [{ id: chat.id, kind: "screenshot" }], usedIn: [{ id: entry.id }] }]);
  });

  it("that is a screenshot keeps nobody on the entry that Immich took for somebody else", async () => {
    const date = "2026-04-29";
    const [table, photo] = [Object.assign(screenshot(date, "19:50", "Your table is booked"), { size: 1501 }), taken(date, "20:10", JOES, DANA)];
    await sayWith(date, "20:40", "Dinner was great, we stayed for hours", [table]);
    await look(date);
    expect(said(await only(date))).toEqual(["with Dana Whitfield photos in_person", "at Joe's Diner photos"]);
    // Gone from there, as most are some day.
    table.isTrashed = true;
    photo.people = [GRANDMA];
    await look(date);
    expect(said(await only(date))).toEqual(["with Grandma photos in_person", "at Joe's Diner photos"]);
  });

  it("is nobody else's", async () => {
    const date = "2026-04-17";
    const its = ownOne(date, "19:20", JOES, DANA);
    const files = [fileOf(its)];
    const theirs = await send<NoteUploadResult>("PUT", `/api/notes/${randomUUID()}`, { capturedAt: clock(date, "21:00"), timezone: "America/Chicago", text: "Theirs", attachments: files }, 201, other);
    await arrive(files, other);
    await say(date, "19:40", "Dinner was great");
    await look(date);
    expect(said(await only(date))).toHaveLength(2);
    expect((await stopsOn(date))[0]?.usedIn).toHaveLength(1);
    const [view] = (await send<{ notes: NoteDTO[] }>("GET", `/api/days/${date}`, undefined, 200, other)).notes;
    expect(view).toMatchObject({ id: theirs.note.id, media: [{ stored: true, takenAt: null }] });
  });
});

describe("a screenshot", () => {
  const aboutPhotos = async (date: string) => (await askedOn(date)).filter(({ kind }) => kind === "photos");
  const tent = (date: string, time = "20:40") => say(date, time, "Dana texted, I can have her tent for the lake", { people: ["Dana"], how: "message" });

  it("is on the entry it is about, and says nothing about who was there or where", async () => {
    const date = "2026-03-30";
    const note = await tent(date);
    const chat = screenshot(date, "19:50", "7:50", "Dana", "You can have the tent", "Thanks!!");
    screenshot(date, "12:00", "Your package was delivered");
    // Somebody whose picture is in it, and where the phone was.
    Object.assign(chat, { people: [GRANDMA], spot: JOES, camera: ["Google", "Pixel 9"] });
    expect(await look(date)).toEqual({ changed: 1, asked: 0, isAway: false });
    const entry = await only(date);
    expect(said(entry)).toEqual(["with Dana Whitfield message"]);
    expect(entry.sources.photos).toEqual([{ id: chat.id, kind: "screenshot", takenAt: clock(date, "19:50"), latitude: null, longitude: null }]);
    expect(entry.filledIn).toBe(true);
    // Looking again changes nothing.
    const saved = await changedAt(entry.id);
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
    expect(await changedAt(entry.id)).toBe(saved);
    // Which one it is is kept, and what is written in it is nowhere.
    const { rows: tables } = await ctx.pool.query<{ name: string }>("select quote_ident(table_name) as name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'");
    const holding = async (words: string) => (await Promise.all(tables.map(async ({ name }) => ((await ctx.pool.query(`select 1 from ${name} as it where it::text ilike $1 limit 1`, [`%${words}%`])).rowCount ? [name] : [])))).flat();
    expect(await holding(chat.id)).toEqual(["entry_photos"]);
    expect(await holding("You can have the tent")).toEqual([]);

    await send("POST", `/api/notes/${note.id}/own-words`);
    expect(photosOf(await only(date))).toEqual([]);
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
  });

  it("goes with the photos of an entry, one that arrives later too", async () => {
    const date = "2026-03-31";
    await say(date, "20:40", "Dinner with Dana, we talked about the lake", { people: ["Dana"], how: "in_person" });
    const photo = taken(date, "19:05", JOES, DANA);
    await look(date);
    expect(photosOf(await only(date))).toEqual([photo.id]);
    const plan = screenshot(date, "17:20", "Dana", "Dinner at 7?", "See you there");
    expect(await look(date)).toEqual({ changed: 1, asked: 0, isAway: false });
    expect(photosOf(await only(date))).toEqual([plan.id, photo.id]);
    expect(said(await only(date))).toEqual(["with Dana Whitfield in_person", "at Joe's Diner photos"]);
  });

  it("is asked about when it may be of it, and stays after a yes", async () => {
    const date = "2026-04-01";
    const note = await say(date, "20:40", "Dana is such a good friend", { people: ["Dana"], how: "message" });
    const chat = [screenshot(date, "20:10", "Dana", "haha"), screenshot(date, "20:12", "Dana", "lol ok")];
    expect(await look(date)).toEqual({ changed: 0, asked: 1, isAway: false });
    const [question, more] = await aboutPhotos(date);
    expect(more).toBeUndefined();
    expect(question).toMatchObject({ text: "Are your screenshots from 8:10 to 8:12 PM about this?", typed: false, photos: chat.map(({ id }) => ({ id, kind: "screenshot" })) });
    expect(labels(question)).toEqual(["Yes", "No"]);
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });

    await answer(question, "yes");
    expect(photosOf(await only(date))).toEqual(chat.map(({ id }) => id));
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
    // Read again, it still has them.
    await ctx.db.update(notes).set({ readState: "waiting" }).where(eq(notes.id, note.id));
    await ctx.settled();
    await look(date);
    expect(photosOf(await only(date))).toEqual(chat.map(({ id }) => id));
    expect(await aboutPhotos(date)).toEqual([]);
  });

  it("is not asked about again after a no, and may be of another", async () => {
    const date = "2026-04-02";
    await say(date, "20:40", "Dana is such a good friend", { people: ["Dana"], how: "message" });
    const chat = screenshot(date, "20:10", "Dana", "The tent is in the car");
    await look(date);
    const [question] = await aboutPhotos(date);
    expect(question?.text).toBe("Is your screenshot from 8:10 PM about this?");
    await answer(question, "no");
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
    expect(await aboutPhotos(date)).toEqual([]);
    await tent(date, "21:30");
    await look(date);
    expect((await entriesOn(date)).map((entry) => [entry.title, photosOf(entry)])).toEqual([["Dana is such a good friend", []], ["Dana texted, I can have her tent for the lake", [chat.id]]]);
  });

  it("is asked about once the photos are settled", async () => {
    const date = "2026-04-03";
    await ctx.db.execute(sql`update things set data = data - 'latitude' - 'longitude' where name = 'Lula'`);
    await say(date, "15:30", "Lunch at Lula was good", { place: at("Lula") });
    const [photo, menu] = [taken(date, "12:20", PARK, DANA), screenshot(date, "15:10", "Lula", "Open until 10")];
    expect(await look(date)).toEqual({ changed: 0, asked: 1, isAway: false });
    expect((await aboutPhotos(date)).map(({ text }) => text)).toEqual(["Is your photo from 12:20 PM from this? It shows Dana Whitfield."]);
    await answer((await aboutPhotos(date))[0], "yes");
    expect(await look(date)).toEqual({ changed: 0, asked: 1, isAway: false });
    expect((await aboutPhotos(date)).map(({ text }) => text)).toEqual(["Is your screenshot from 3:10 PM about this?"]);
    await answer((await aboutPhotos(date))[0], "yes");
    expect(photosOf(await only(date))).toEqual([photo.id, menu.id]);
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
  });

  it("is asked about after what the photos of others may say, in the room that is left", async () => {
    const date = "2026-04-30";
    await ctx.db.execute(sql`update things set data = data - 'latitude' - 'longitude' where name = 'Lula'`);
    for (const [time, text] of [["09:30", "Dana is such a good friend"], ["11:30", "Dana made me laugh"], ["13:30", "Dana is having a hard day"]] as const) await say(date, time, text, { people: ["Dana"], how: "message" });
    const chats = ["09:10", "11:10", "13:10"].map((time) => screenshot(date, time, "Dana", "haha"));
    expect(await look(date)).toEqual({ changed: 0, asked: 3, isAway: false });
    const first = await aboutPhotos(date);
    expect(first.map(({ photos }) => photos?.[0]?.id)).toEqual(chats.map(({ id }) => id));
    // It says who was there, so it comes before one of those.
    await say(date, "18:30", "Lunch at Lula was good", { place: at("Lula") });
    taken(date, "15:20", PARK, DANA);
    expect(await look(date)).toEqual({ changed: 0, asked: 1, isAway: false });
    const texts = async () => (await aboutPhotos(date)).map(({ text }) => text).sort();
    expect(await texts()).toEqual(["Is your photo from 3:20 PM from this? It shows Dana Whitfield.", "Is your screenshot from 11:10 AM about this?", "Is your screenshot from 9:10 AM about this?"]);
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
    // And that one is back once there is room.
    await answer((await aboutPhotos(date)).find(({ text }) => text.includes("3:20")), "no");
    expect(await look(date)).toEqual({ changed: 0, asked: 1, isAway: false });
    expect(await texts()).toEqual(["Is your screenshot from 11:10 AM about this?", "Is your screenshot from 1:10 PM about this?", "Is your screenshot from 9:10 AM about this?"]);
  });

  it("goes by who is in the photos of an entry, too", async () => {
    const date = "2026-05-01";
    await say(date, "20:40", "Dinner was great, we stayed for hours");
    const [plan, photo] = [screenshot(date, "17:20", "Dana Whitfield", "Dinner at 7?", "See you there"), taken(date, "19:05", JOES, DANA)];
    // One look is all that an old day gets.
    expect(await look(date)).toEqual({ changed: 1, asked: 0, isAway: false });
    expect(photosOf(await only(date))).toEqual([plan.id, photo.id]);
  });

  it("is from when its name says, where Immich has the wrong clock", async () => {
    const date = "2026-05-02";
    // Taken in the evening, which was the next day in London.
    const chat = Object.assign(screenshot(date, "19:50", "Dana", "You can have the tent"), { clock: "2026-05-03T00:50:00" });
    // This one came from somebody else's phone, and its name says when it was taken there.
    const theirs = Object.assign(screenshot(date, "20:00", "Dana", "haha"), { name: "Screenshot_20260117_081200_Messages.jpg" });
    await tent(date);
    await look(date);
    const { stops } = await get<DayPhotosDTO>(`/api/days/${date}/photos`);
    expect(stops.flatMap(({ from, photos }) => photos.map(({ id }) => [id, from]))).toEqual([[chat.id, `${date}T19:50:00`], [theirs.id, `${date}T19:50:00`]]);
    expect(photosOf(await only(date))).toContain(chat.id);
    expect((await get<DayPhotosDTO>("/api/days/2026-05-03/photos")).stops).toEqual([]);
  });

  it("is a chat when the phone wrote that into its name", async () => {
    // Nothing on it says so, and Dana is only somebody who writes in it.
    const lines = ["Lake people", "Omar", "who has the ladder", "Dana", "me. and the tent, I'll be there at 8"];
    const [known, unknown] = ["2026-01-19", "2026-01-20"];
    for (const date of [known, unknown]) await say(date, "21:30", "Dana brought the tent", { people: ["Dana"] });
    const ofChat = Object.assign(screenshot(known, "13:00", ...lines), { name: "Screenshot_20260119_130000_Messages.jpg" });
    const ofPage = Object.assign(screenshot(unknown, "13:00", ...lines), { name: "Screenshot_20260120-130000.png" });
    expect(await look(known)).toEqual({ changed: 1, asked: 0, isAway: false });
    expect(photosOf(await only(known))).toEqual([ofChat.id]);
    expect(await look(unknown)).toEqual({ changed: 0, asked: 1, isAway: false });
    expect((await aboutPhotos(unknown))[0]?.photos).toMatchObject([{ id: ofPage.id }]);
  });

  it("is read before others when it was taken right before a note", async () => {
    const date = "2026-01-15";
    await tent(date);
    const two = (count: number) => String(count).padStart(2, "0");
    for (let count = 0; count < 60; count += 1) screenshot(date, `${two(8 + Math.floor(count / 10))}:${two((count % 10) * 5)}`, "Preheat the oven");
    const chat = screenshot(date, "20:35", "Dana", "You can have the tent");
    const before = immich.seen.length;
    expect(await look(date)).toEqual({ changed: 1, asked: 0, isAway: false });
    expect(photosOf(await only(date))).toEqual([chat.id]);
    expect(immich.seen.slice(before).filter(({ path }) => path.endsWith("/ocr"))).toHaveLength(60);
  });

  it("is not asked about any more once you put it on another entry", async () => {
    const date = "2026-05-05";
    await say(date, "20:40", "Dana is such a good friend", { people: ["Dana"], how: "message" });
    const chat = screenshot(date, "20:10", "Dana", "haha");
    await look(date);
    expect(await aboutPhotos(date)).toHaveLength(1);
    const entry = await only(date);
    await send("PUT", `/api/entries/${entry.id}`, asSaved(entry, { title: "Dana is the best" }));
    const mine: EntrySave = { date, title: "Waited for Dana", body: null, tags: [], links: [], noteIds: [], photos: [{ id: chat.id, kind: "screenshot", takenAt: clock(date, "20:10"), latitude: null, longitude: null }] };
    await send("PUT", `/api/entries/${randomUUID()}`, mine, 201);
    await look(date);
    expect(await aboutPhotos(date)).toEqual([]);
  });

  it("changes nothing about an entry of yours, and is on one only", async () => {
    const date = "2026-04-12";
    await tent(date);
    const mine = await only(date);
    await send("PUT", `/api/entries/${mine.id}`, asSaved(mine, { title: "The tent, at last" }));
    const chat = screenshot(date, "19:50", "Dana", "You can have the tent");
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
    expect(photosOf(await only(date))).toEqual([]);
    // Put there by hand, it is that one's, whatever another says.
    await send("PUT", `/api/entries/${mine.id}`, asSaved(await only(date), { photos: [{ id: chat.id, kind: "screenshot", takenAt: clock(date, "19:50"), latitude: null, longitude: null }] }));
    await say(date, "20:10", "Dana's tent is huge", { people: ["Dana"], how: "message" });
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
    expect((await entriesOn(date)).map(photosOf)).toEqual([[], [chat.id]]);
  });

  it("stays when Immich does not answer, and is off the entry once it is deleted there", async () => {
    const date = "2026-04-14";
    await tent(date);
    const [chat, photo] = [screenshot(date, "19:50", "Dana", "You can have the tent"), taken(date, "20:30", PARK, GRANDMA)];
    await look(date);
    expect(photosOf(await only(date))).toEqual([chat.id, photo.id]);
    immich.state.down = true;
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: true });
    expect(photosOf(await only(date))).toEqual([chat.id, photo.id]);
    immich.state.down = false;
    chat.isTrashed = true;
    photo.people = [];
    await look(date);
    // It would only be an empty box, and it said nothing about who was there.
    expect(photosOf(await only(date))).toEqual([photo.id]);
    expect(said(await only(date)).filter((link) => link.includes("Grandma"))).toEqual([]);
  });

  it("stays, and is still asked about, while Immich says nothing of what is written in it", async () => {
    const how: [NoWords, isAway: boolean][] = [[500, true], [429, true], [400, true], [403, true], ["half", true], ["else", true], ["nothing", false]];
    for (const [at, [noWords, isAway]] of how.entries()) {
      const [has, asks] = [`2026-05-${10 + at}`, `2026-05-${20 + at}`];
      await tent(has);
      await say(asks, "20:40", "Dana is such a good friend", { people: ["Dana"], how: "message" });
      const chat = screenshot(has, "19:50", "Dana", "You can have the tent");
      screenshot(asks, "20:10", "Dana", "haha");
      await look(has);
      await look(asks);
      const question = await aboutPhotos(asks);
      expect(question).toHaveLength(1);
      immich.state.noWords = noWords;
      expect([noWords, await look(has), await look(asks)]).toEqual([noWords, { changed: 0, asked: 0, isAway }, { changed: 0, asked: 0, isAway }]);
      expect([noWords, photosOf(await only(has)), await aboutPhotos(asks)]).toEqual([noWords, [chat.id], question]);
      immich.state.noWords = null;
    }
  });

  it("is on its entry though another one can never be read", async () => {
    const date = "2026-05-06";
    await tent(date);
    const [broken, chat] = [screenshot(date, "09:00", "Something else"), screenshot(date, "19:50", "Dana", "You can have the tent")];
    immich.state.noWords = 500;
    immich.state.noWordsIn = broken.id;
    expect(await look(date)).toEqual({ changed: 1, asked: 0, isAway: true });
    expect(photosOf(await only(date))).toEqual([chat.id]);
  });

  it("keeps nothing from the photos when only what is written in it cannot be had", async () => {
    const [date, another] = ["2026-04-26", "2026-04-27"];
    await tent(date);
    await say(another, "20:40", "Dana is such a good friend", { people: ["Dana"], how: "message" });
    const chat = screenshot(date, "19:50", "Dana", "You can have the tent");
    screenshot(another, "20:10", "Dana", "haha");
    await look(another);
    const asked = await aboutPhotos(another);
    expect(asked).toHaveLength(1);
    immich.state.noWords = 500;
    const photo = taken(date, "20:30", PARK);
    expect(await look(date)).toEqual({ changed: 1, asked: 0, isAway: true });
    expect(photosOf(await only(date))).toEqual([photo.id]);
    // What was asked before stays, and the same one can still be answered.
    expect(await look(another)).toEqual({ changed: 0, asked: 0, isAway: true });
    expect(await aboutPhotos(another)).toEqual(asked);

    immich.state.noWords = null;
    expect(await look(date)).toEqual({ changed: 1, asked: 0, isAway: false });
    expect(photosOf(await only(date))).toEqual([chat.id, photo.id]);
    immich.state.noWords = 500;
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: true });
    expect(photosOf(await only(date))).toEqual([chat.id, photo.id]);
  });

  it("is not of an entry with somebody when it is with another of that name", async () => {
    const date = "2026-05-28";
    const [moll, brandt] = [{ id: randomUUID(), kind: "person", name: "Lorcan Moll" }, { id: randomUUID(), kind: "person", name: "Lorcan Brandt" }];
    const withHim = (him: typeof moll, medium: string) => ({ newThings: [him], links: [{ thingId: him.id, role: "with", detail: { medium } }] });
    await send("PUT", `/api/entries/${randomUUID()}`, { date: "2019-05-16", title: "Rowed all day", ...withHim(brandt, "in_person") }, 201);
    await send("PUT", `/api/entries/${randomUUID()}`, { date, body: "Lorcan is lending us his canoe.", ...withHim(moll, "message") }, 201);
    await ctx.settled();
    screenshot(date, "11:00", "Lorcan Brandt", "the canoe is yours");
    expect(await look(date)).toEqual({ changed: 0, asked: 0, isAway: false });
    const his = screenshot(date, "15:00", "Lorcan Moll", "the canoe is yours");
    expect(await look(date)).toEqual({ changed: 1, asked: 0, isAway: false });
    expect(photosOf(await only(date))).toEqual([his.id]);
  });

  it("in which nothing can be read is asked about right after it was taken", async () => {
    const date = "2026-04-25";
    const funny = screenshot(date, "14:06");
    screenshot(date, "11:00");
    await say(date, "14:10", "This made me laugh so hard");
    expect(await look(date)).toEqual({ changed: 0, asked: 1, isAway: false });
    expect(await aboutPhotos(date)).toMatchObject([{ photos: [{ id: funny.id }] }]);
  });
});

describe("where your places are", () => {
  const called = async (name: string) => (await get<ThingDTO[]>("/api/things?kind=place")).find((one) => one.name === name);
  const refOf = ({ id, local, offset, spot }: FakePhoto) => ({ id, kind: "photo" as const, takenAt: new Date(Date.parse(`${local}Z`) - offset * 3_600_000).toISOString(), latitude: spot?.[0] ?? null, longitude: spot?.[1] ?? null });
  const isLooked = async (date: string) => (await ctx.db.select({ at: days.lookedAroundAt }).from(days).where(eq(days.day, date)))[0]?.at !== null;
  const homes = async () => (await ctx.db.select({ data: connectorAccounts.data }).from(connectorAccounts).where(eq(connectorAccounts.ownerId, ownerId))).flatMap(({ data }) => data.homes?.its ?? []);

  it("is not at one that you took off, wherever its photos had come from", async () => {
    const [first, second, third] = ["2026-06-02", "2026-06-06", "2026-06-10"];
    const lake: [number, number] = [41.2, -87.3];
    const pier: [number, number] = [41.1, -87.2];
    // The varnish was from the shop, and the kayak at the lake.
    const [shop, id] = [randomUUID(), randomUUID()];
    lined.notes.set("Varnish from the Harbor Shop", [form("")]);
    const links: EntrySave["links"] = [{ thingId: shop, role: "at", detail: {} }];
    await send("PUT", `/api/entries/${id}`, { date: first, title: "Varnish from the Harbor Shop, two coats", links, newThings: [{ id: shop, kind: "place", name: "Harbor Shop" }], photos: [refOf(taken(first, "15:00", lake))] }, 201);
    await ctx.settled();
    expect((await called("Harbor Shop"))?.data).toEqual({ latitude: lake[0], longitude: lake[1] });
    await say(second, "20:40", "Dinner outside was great");
    const dinner = taken(second, "19:05", lake);
    await look(second);
    const wrong = await only(second);
    expect(said(wrong)).toEqual(["at Harbor Shop photos"]);
    expect(await isLooked(second)).toBe(true);

    await send("PUT", `/api/entries/${wrong.id}`, asSaved(wrong, { links: [] }));
    await ctx.settled();
    expect(await only(second)).toMatchObject({ links: [], sources: { photos: [{ id: dinner.id }] } });
    expect((await called("Harbor Shop"))?.data).toEqual({});
    // What the photos of other days say changes with it.
    expect(await isLooked(second)).toBe(false);
    // Saved once more as it is, the first one says nothing new about where that was.
    const [before] = await entriesOn(first);
    await send("PUT", `/api/entries/${id}`, asSaved(before as EntryDTO, { photos: before?.sources.photos ?? [] }));
    await ctx.settled();
    expect((await entriesOn(first)).map(said)).toEqual([["at Harbor Shop"]]);
    expect((await called("Harbor Shop"))?.data).toEqual({});
    await say(third, "20:40", "Dinner outside once more");
    taken(third, "19:05", lake, DANA);
    await look(third);
    expect(said(await only(third))).toEqual(["with Dana Whitfield photos in_person"]);

    // Taught by a photo once more, it is taken for that spot again, until you say whose cabin is there.
    await send("PUT", `/api/entries/${id}`, asSaved(before as EntryDTO, { photos: [...(before?.sources.photos ?? []), refOf(taken(first, "15:20", lake))] }));
    await look(third);
    const another = await only(third);
    expect(said(another)).toEqual(["with Dana Whitfield photos in_person", "at Harbor Shop photos"]);
    const cabin = randomUUID();
    const kept = another.links.filter(({ role }) => role === "with").map(({ role, detail, thing }) => ({ role, detail, thingId: thing.id }));
    await send("PUT", `/api/entries/${another.id}`, asSaved(another, { links: [...kept, { thingId: cabin, role: "at", detail: {} }], newThings: [{ id: cabin, kind: "place", name: "Omar's cabin" }] as EntrySave["newThings"] }));
    await ctx.settled();
    expect((await called("Harbor Shop"))?.data).toEqual({});

    // Photos from the shop itself do.
    await send("PUT", `/api/entries/${randomUUID()}`, { date: "2026-06-11", title: "More varnish", links, photos: [refOf(taken("2026-06-11", "10:00", pier))] }, 201);
    expect((await called("Harbor Shop"))?.data).toEqual({ latitude: pier[0], longitude: pier[1] });
  });

  it("stays what it was when you put another in its place, or when your phone had been there", async () => {
    const [date, another] = ["2026-06-13", "2026-06-15"];
    await say(date, "20:40", "Dinner on the dock was great");
    taken(date, "19:05", JOES, DANA);
    await look(date);
    const entry = await only(date);
    expect(said(entry)).toEqual(["with Dana Whitfield photos in_person", "at Joe's Diner photos"]);
    const its = (await called("Joe's Diner"))?.data;
    const mill = randomUUID();
    // Next door to each other, so there is no telling from now on.
    await send("PUT", `/api/entries/${entry.id}`, asSaved(entry, { links: [{ thingId: mill, role: "at", detail: {} }], newThings: [{ id: mill, kind: "place", name: "Boat Yard" }] as EntrySave["newThings"] }));
    await ctx.settled();
    expect((await called("Joe's Diner"))?.data).toEqual(its);

    const lodge: [number, number] = [41.15, -87.25];
    const place = randomUUID();
    await send("PUT", `/api/entries/${randomUUID()}`, { date: "2026-06-14", title: "Checked in", links: [{ thingId: place, role: "at" }], newThings: [{ id: place, kind: "place", name: "Wexcombe Inn", data: { latitude: lodge[0], longitude: lodge[1] } }] }, 201);
    await ctx.db.insert(thingIds).values({ thingId: place, source: "google_place", externalId: "wexcombe" });
    await say(another, "20:40", "Dinner by the fire was great");
    taken(another, "19:05", lodge);
    await look(another);
    const inn = await only(another);
    expect(said(inn)).toEqual(["at Wexcombe Inn photos"]);
    await send("PUT", `/api/entries/${inn.id}`, asSaved(inn, { links: [] }));
    await ctx.settled();
    expect((await called("Wexcombe Inn"))?.data).toEqual({ latitude: lodge[0], longitude: lodge[1] });
  });

  it("are not looked for at home, which is where your photos are from in the evening and in the morning", async () => {
    const date = "2026-09-12";
    const flat: [number, number] = [41.3, -87.4];
    lined.notes.set("Dinner with the crew", [form("")]);
    await say(date, "22:00", "Dinner with the crew");
    const kitchen = taken(date, "18:40", flat, DANA);
    await look(date);
    // As long as nobody can tell where you live, that may have been the dinner.
    expect(said(await only(date))).toEqual(["with Dana Whitfield photos in_person"]);
    expect(await homes()).toEqual([]);

    // The bread was from there, and eaten at home.
    const [dairy, id] = [randomUUID(), randomUUID()];
    const links: EntrySave["links"] = [{ thingId: dairy, role: "at", detail: {} }];
    lined.notes.set("Loaves from the Old Dairy", [form("")]);
    await send("PUT", `/api/entries/${id}`, { date: "2026-06-29", title: "Loaves from the Old Dairy", links, newThings: [{ id: dairy, kind: "place", name: "The Old Dairy" }], photos: [refOf(taken("2026-06-29", "09:00", flat))] }, 201);
    await ctx.settled();
    expect((await called("The Old Dairy"))?.data).toEqual({ latitude: flat[0], longitude: flat[1] });
    for (let week = 0; week < 10; week += 1) {
      taken(addDays("2026-06-29", week * 7 + (week % 5)), "21:30", flat);
      taken(addDays("2026-07-04", week * 7), "08:30", flat);
    }
    await look("2026-06-15", later(date, 1));
    // It is looked up once a week, so until then the dinner was at the dairy, too.
    await look(date);
    expect(said(await only(date))).toEqual(["with Dana Whitfield photos in_person", "at The Old Dairy photos"]);
    expect(await homes()).toEqual([]);
    expect(await look(date, later(date, 9))).toEqual({ changed: 1, asked: 0, isAway: false });
    expect(await only(date)).toMatchObject({ links: [], sources: { photos: [] } });
    expect(await homes()).toMatchObject([{ since: "2026-06-28" }]);
    // Photos from there say something else on every day.
    expect(await isLooked("2026-06-15")).toBe(false);

    // The dairy is not there after all, and nothing else that is brought home will be.
    expect((await called("The Old Dairy"))?.data).toEqual({});
    await send("PUT", `/api/entries/${randomUUID()}`, { date: "2026-09-13", title: "Loaves from the Old Dairy, again", links, photos: [refOf(taken("2026-09-13", "09:00", flat))] }, 201);
    await ctx.settled();
    expect((await called("The Old Dairy"))?.data).toEqual({});
    // Nor is what a Timeline has next door, since a phone does not know it that exactly. What is around the corner is.
    const both: { id: string; name: string; at: [number, number] }[] = [
      { id: randomUUID(), name: "The Copper Spoon", at: [flat[0] + 0.0008, flat[1]] },
      { id: randomUUID(), name: "The Lantern", at: [flat[0] + 0.003, flat[1]] },
    ];
    await send("PUT", `/api/entries/${randomUUID()}`, { date: "2019-05-17", title: "Went for a walk", links: both.map(({ id }) => ({ thingId: id, role: "at" })), newThings: both.map(({ id, name, at }) => ({ id, kind: "place", name, data: { latitude: at[0], longitude: at[1] } })) }, 201);
    for (const [on, spot, right] of [["2026-09-15", both[0]?.at, []], ["2026-09-16", both[1]?.at, ["at The Lantern photos"]]] as const) {
      await say(on, "20:40", `Dinner was great on the ${on.slice(8)}th`);
      taken(on, "19:05", spot ?? null);
      await look(on, later(date, 9));
      expect(said(await only(on))).toEqual(right);
    }
    // It is nobody's to know.
    expect(JSON.stringify([await get("/api/connections"), await get(`/api/days/${date}`)])).not.toMatch(/homes|41\.3|2026-06-28/);
    expect(kitchen.people).toHaveLength(1);

    // When it cannot be looked up, what is known will do, and nothing is lost by it.
    const [known] = await homes();
    const account = await openImmich(ctx.db, ctx.connect, ownerId);
    const away = { ...account?.immich, photosOn: () => Promise.reject(new ImmichProblem("away", "No answer")) } as unknown as Immich;
    expect(await homesOf(ctx.db, ownerId, { ...(account as OpenImmich), immich: away }, later(date, 30))).toEqual([known]);
    expect(await homes()).toEqual([known]);
    // Connected again with the same account, it is still known.
    await connectImmich();
    expect(await homes()).toHaveLength(1);
  });
});
