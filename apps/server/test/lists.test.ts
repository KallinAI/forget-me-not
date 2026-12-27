import { randomUUID } from "node:crypto";
import type {
  DayDTO,
  EntryDTO,
  EntrySave,
  ListDTO,
  ListItemAdd,
  ListItemChange,
  ListItemMove,
  ListMoveDTO,
  ListPageDTO,
  ListSave,
  LogDTO,
  NewThing,
  NoteUploadResult,
  SameNameProblem,
  ThingChange,
  ThingDTO,
  ThingPageDTO,
} from "@forget-me-not/schema";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listItems } from "../src/db/schema.ts";
import { createUser } from "../src/users.ts";
import { BASE_URL, createTestContext, type TestContext } from "./helpers.ts";

const OWNER = "owner@example.com";
const OTHER = "other@example.com";

let ctx: TestContext;
let cookie: string;
let otherCookie: string;

beforeAll(async () => {
  ctx = await createTestContext();
  await createUser(ctx.db, { email: OWNER, name: "Owner" });
  await createUser(ctx.db, { email: OTHER, name: "Other" });
  cookie = await ctx.login(OWNER);
  otherCookie = await ctx.login(OTHER);
});
afterAll(() => ctx.cleanup());

const send = (method: string, path: string, body?: unknown, as: string = cookie) =>
  ctx.app.request(path, {
    method,
    headers: { "content-type": "application/json", origin: BASE_URL, cookie: as },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
async function ok<T>(res: Response | Promise<Response>): Promise<T> {
  const answer = await res;
  const text = await answer.text();
  expect(answer.status, text).toBeLessThan(300);
  return JSON.parse(text) as T;
}
async function refusal(res: Response | Promise<Response>): Promise<{ status: number } & Partial<SameNameProblem>> {
  const answer = await res;
  return { status: answer.status, ...((await answer.json()) as Partial<SameNameProblem>) };
}

const newList = async (save: ListSave, as = cookie) => ok<ListPageDTO>(send("PUT", `/api/lists/${randomUUID()}`, save, as));
const put = (list: { id: string }, item: ListItemAdd, id = randomUUID(), as = cookie) => send("PUT", `/api/lists/${list.id}/items/${id}`, item, as);
const change = (list: { id: string }, item: string, body: ListItemChange, as = cookie) => send("PATCH", `/api/lists/${list.id}/items/${item}`, body, as);
const open = (list: { id: string }, as = cookie) => ok<ListPageDTO>(ctx.get(`/api/lists/${list.id}`, { cookie: as }));
const fresh = (kind: NewThing["kind"], name: string, more: Partial<NewThing> = {}): NewThing => ({
  id: randomUUID(),
  kind,
  name,
  ...(kind === "work" ? { data: { medium: "movie" } } : {}),
  ...more,
});
/** Puts something new on a list and gives back its line there. */
async function add(list: { id: string }, thing: NewThing, more: Partial<ListItemAdd> = {}) {
  const page = await ok<ListPageDTO>(put(list, { thingId: thing.id, newThings: [thing], ...more }));
  const item = page.items.find((one) => one.thing.id === thing.id);
  if (!item) throw new Error(`${thing.name} is not on the list`);
  return item;
}
/** The same for plain words. */
async function addLine(list: { id: string }, line: string, more: Partial<ListItemAdd> = {}) {
  const page = await ok<ListPageDTO>(put(list, { line, ...more }));
  const item = page.items.find((one) => one.line === line.trim());
  if (!item) throw new Error(`${line} is not on the list`);
  return item;
}
const save = (entry: EntrySave, as = cookie) => ok<EntryDTO>(send("PUT", `/api/entries/${randomUUID()}`, entry, as));
const names = (page: ListPageDTO) => page.items.map((item) => item.thing.name);
const search = (q: string) => ok<LogDTO>(ctx.get(`/api/log?${new URLSearchParams({ q })}`, { cookie }));

describe("lists", () => {
  it("are made, changed and deleted, and say how many things are on them", async () => {
    const id = randomUUID();
    const made = await ok<ListPageDTO>(send("PUT", `/api/lists/${id}`, { name: "Favorite books", ranked: true, suggests: { kind: "work", medium: "book" } }));
    expect(made).toMatchObject({ id, name: "Favorite books", ranked: true, ticksOff: false, suggests: { kind: "work", medium: "book" }, count: 0, items: [] });
    // Sent twice because the first answer was lost.
    await ok(send("PUT", `/api/lists/${id}`, { name: "Favorite books", ranked: true }));
    await add(made, fresh("work", "Stoner", { data: { medium: "book" } }));
    const changed = await ok<ListPageDTO>(send("PUT", `/api/lists/${id}`, { name: "Best books", description: "Of all time" }));
    expect(changed).toMatchObject({ name: "Best books", description: "Of all time", ranked: false, suggests: null, count: 1 });

    const all = await ok<ListDTO[]>(ctx.get("/api/lists", { cookie }));
    expect(all.filter((list) => list.id === id)).toHaveLength(1);
    expect((await send("DELETE", `/api/lists/${id}`)).status).toBe(200);
    expect((await ctx.get(`/api/lists/${id}`, { cookie })).status).toBe(404);
    // What was on it is still in the log.
    expect((await ok<ThingDTO[]>(ctx.get("/api/things", { cookie }))).some((thing) => thing.name === "Stoner")).toBe(true);
  });

  it("do not share a name", async () => {
    await newList({ name: "To read" });
    expect(await refusal(send("PUT", `/api/lists/${randomUUID()}`, { name: " to READ " }))).toEqual({ status: 409, error: 'You already have a list called "To read".' });
    // Someone else can have one of that name.
    await newList({ name: "To read" }, otherCookie);
  });

  it("refuse what makes no sense", async () => {
    const id = randomUUID();
    expect((await send("PUT", `/api/lists/${id}`, { name: "  " })).status).toBe(400);
    expect((await send("PUT", `/api/lists/${id}`, { name: "x", suggests: { kind: "place", medium: "book" } })).status).toBe(400);
    expect((await send("PUT", `/api/lists/${id}`, { name: "x\u0000" })).status).toBe(400);
    expect((await send("PUT", "/api/lists/one", { name: "x" })).status).toBe(400);
    expect((await ctx.get("/api/lists")).status).toBe(401);
    // An address that can be nobody's leads to nothing, like that of a list that is gone.
    expect(await refusal(ctx.get("/api/lists/whenever", { cookie }))).toEqual({ status: 404, error: "No such list." });
    expect(await refusal(ctx.get("/api/things/whenever", { cookie }))).toEqual({ status: 404, error: "Nothing here." });
  });

  it("belong to one person", async () => {
    const mine = await newList({ name: "Only mine", ticksOff: true });
    const item = await add(mine, fresh("work", "Mine alone"));
    expect((await ctx.get(`/api/lists/${mine.id}`, { cookie: otherCookie })).status).toBe(404);
    expect((await send("PUT", `/api/lists/${mine.id}`, { name: "Taken over" }, otherCookie)).status).toBe(404);
    expect((await send("DELETE", `/api/lists/${mine.id}`, undefined, otherCookie)).status).toBe(404);
    expect((await change(mine, item.id, { note: "hello" }, otherCookie)).status).toBe(404);
    expect((await send("DELETE", `/api/lists/${mine.id}/items/${item.id}`, undefined, otherCookie)).status).toBe(404);
    expect((await put(mine, { thingId: item.thing.id }, randomUUID(), otherCookie)).status).toBe(404);
    // Nor can someone put another person's things on a list of their own, or have them suggest something.
    const theirs = await newList({ name: "Theirs" }, otherCookie);
    expect(await refusal(put(theirs, { thingId: item.thing.id }, randomUUID(), otherCookie))).toMatchObject({ status: 400 });
    const film = fresh("work", "Their film");
    expect((await put(theirs, { thingId: film.id, newThings: [film], suggestedBy: item.thing.id }, randomUUID(), otherCookie)).status).toBe(400);
    expect((await open(mine)).name).toBe("Only mine");
    expect((await ok<ListDTO[]>(ctx.get("/api/lists", { cookie: otherCookie }))).map((list) => list.name)).not.toContain("Only mine");
  });
});

describe("what is on a list", () => {
  it("may be something that was never logged", async () => {
    const list = await newList({ name: "To watch", ticksOff: true, suggests: { kind: "work", medium: "movie" } });
    const sam = fresh("person", "Sam Rivera");
    const heat = fresh("work", "Heat", { data: { medium: "movie", year: 1995 } });
    const page = await ok<ListPageDTO>(put(list, { thingId: heat.id, newThings: [heat, sam], note: "The long one", suggestedBy: sam.id }));
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({
      thing: { name: "Heat", medium: "movie", last: null, times: 0, lists: [{ id: list.id, name: "To watch", done: false }] },
      data: { year: 1995 },
      note: "The long one",
      suggestedBy: { name: "Sam Rivera" },
      done: null,
      maybeDone: null,
    });
    // Its page says so, and nothing was logged for it.
    const heatPage = await ok<ThingPageDTO>(ctx.get(`/api/things/${heat.id}`, { cookie }));
    expect(heatPage).toMatchObject({ times: 0, last: null, entries: [], lists: [{ id: list.id, name: "To watch", ticksOff: true, done: null, rank: null }] });
  });

  it("is put there once, however often it is sent", async () => {
    const list = await newList({ name: "Once" });
    const dune = fresh("work", "Dune (once)");
    const item = randomUUID();
    for (let i = 0; i < 2; i++) await ok(put(list, { thingId: dune.id, newThings: [dune] }, item));
    expect(await refusal(put(list, { thingId: dune.id }))).toEqual({ status: 409, error: '"Dune (once)" is already on this list.' });
    expect((await open(list)).items).toHaveLength(1);
  });

  it("raises the question about a name that is in the log already", async () => {
    const list = await newList({ name: "Places to try", suggests: { kind: "place", category: "restaurant" } });
    await add(list, fresh("place", "Noma"));
    const again = fresh("place", "noma");
    const asked = await refusal(put(list, { thingId: again.id, newThings: [again] }));
    expect(asked).toMatchObject({ status: 409, sameName: [{ id: again.id, existing: [{ name: "Noma" }] }] });
    expect((await open(list)).items).toHaveLength(1);
    await ok(put(list, { thingId: again.id, newThings: [{ ...again, allowSameName: true }] }));
    expect((await open(list)).items).toHaveLength(2);
  });

  it("goes on top, and at the end of a ranked list", async () => {
    const plain = await newList({ name: "Plain" });
    const ranked = await newList({ name: "Ranked", ranked: true });
    for (const name of ["one", "two", "three"]) {
      const thing = fresh("dish", `${name} dumpling`);
      await add(plain, thing);
      await ok(put(ranked, { thingId: thing.id }));
    }
    expect(names(await open(plain))).toEqual(["three dumpling", "two dumpling", "one dumpling"]);
    expect(names(await open(ranked))).toEqual(["one dumpling", "two dumpling", "three dumpling"]);
  });

  it("can be moved anywhere in the order", async () => {
    const list = await newList({ name: "Ranked too", ranked: true });
    const [a, b, c, d] = [await add(list, fresh("place", "Spot A")), await add(list, fresh("place", "Spot B")), await add(list, fresh("place", "Spot C")), await add(list, fresh("place", "Spot D"))];
    const order = async (res: Response | Promise<Response>) => names(await ok<ListPageDTO>(res)).map((name) => name.at(-1)).join("");
    expect(await order(change(list, d.id, { before: a.id }))).toBe("DABC");
    expect(await order(change(list, a.id, { before: null }))).toBe("DBCA");
    expect(await order(change(list, b.id, { before: a.id }))).toBe("DCBA");
    expect(await order(change(list, b.id, { before: b.id }))).toBe("DCBA");
    expect((await change(list, b.id, { before: randomUUID() })).status).toBe(409);
    const page = await ok<ThingPageDTO>(ctx.get(`/api/things/${c.thing.id}`, { cookie }));
    expect(page.lists).toMatchObject([{ name: "Ranked too", rank: 2 }]);
  });

  it("keeps what a change does not mention", async () => {
    const list = await newList({ name: "Notes" });
    const pal = fresh("person", "Dana Okafor");
    const item = await add(list, fresh("place", "The Loft"), { note: "Ask for the roof" });
    await ok(change(list, item.id, { suggestedBy: pal.id, newThings: [pal] }));
    let [now] = (await open(list)).items;
    expect(now).toMatchObject({ note: "Ask for the roof", suggestedBy: { name: "Dana Okafor" } });
    await ok(change(list, item.id, { note: "" }));
    [now] = (await open(list)).items;
    expect(now).toMatchObject({ note: null, suggestedBy: { name: "Dana Okafor" } });
    await ok(change(list, item.id, { suggestedBy: null }));
    expect((await open(list)).items[0]?.suggestedBy).toBeNull();
    // Only a person can suggest something.
    expect((await change(list, item.id, { suggestedBy: item.thing.id })).status).toBe(400);
  });

  it("can be taken off, and stays in the log", async () => {
    const list = await newList({ name: "Short stay" });
    const item = await add(list, fresh("dish", "Laksa"));
    for (let i = 0; i < 2; i++) expect((await ok<ListPageDTO>(send("DELETE", `/api/lists/${list.id}/items/${item.id}`))).items).toHaveLength(0);
    expect((await search("laksa")).things).toMatchObject([{ name: "Laksa", lists: [] }]);
  });
});

describe("ticking off", () => {
  const DAY = "2026-11-03";
  const day = (date = DAY) => ok<DayDTO>(ctx.get(`/api/days/${date}`, { cookie }));

  it("is offered when an entry may have done it, and never happens on its own", async () => {
    const list = await newList({ name: "Films to see", ticksOff: true });
    const film = fresh("work", "Paris, Texas");
    const item = await add(list, film);
    const entry = await save({ date: DAY, title: "Movie night", links: [{ thingId: film.id, role: "watched", detail: {} }] });
    expect((await day()).ticks).toEqual([{ list: { id: list.id, name: "Films to see" }, itemId: item.id, thing: { id: film.id, kind: "work", name: "Paris, Texas" }, entryId: entry.id }]);
    expect((await open(list)).items[0]).toMatchObject({ done: null, maybeDone: { date: DAY, entryId: entry.id } });

    const ticked = await ok<ListPageDTO>(change(list, item.id, { done: { entryId: entry.id, date: "2020-01-01" } }));
    // The entry knows when it was.
    expect(ticked).toMatchObject({ count: 0, done: 1, items: [{ done: { date: DAY, entryId: entry.id }, maybeDone: null }] });
    expect((await day()).ticks).toEqual([]);
    expect((await ok<ThingPageDTO>(ctx.get(`/api/things/${film.id}`, { cookie }))).lists).toMatchObject([{ done: DAY }]);

    // Put back, the same entry is not asked about again. Seeing it once more is.
    expect((await ok<ListPageDTO>(change(list, item.id, { done: null }))).items[0]).toMatchObject({ done: null, maybeDone: null });
    const later = await save({ date: "2026-11-20", title: "Saw it again", links: [{ thingId: film.id, role: "watched", detail: {} }] });
    expect((await open(list)).items[0]?.maybeDone).toEqual({ date: "2026-11-20", entryId: later.id });
    expect((await ok<ListPageDTO>(change(list, item.id, { notBy: later.id }))).items[0]?.maybeDone).toBeNull();
    expect((await day("2026-11-20")).ticks).toEqual([]);
  });

  it("is not offered for a chapter, an episode, a mention or a call", async () => {
    const list = await newList({ name: "Still to do", ticksOff: true });
    const book = fresh("work", "Middlemarch", { data: { medium: "book" } });
    const show = fresh("work", "The Wire", { data: { medium: "tv" } });
    const place = fresh("place", "Lucali");
    const friend = fresh("person", "Old friend");
    for (const thing of [book, show, place, friend]) await add(list, thing);
    const DATE = "2026-11-04";
    await save({
      date: DATE,
      title: "A bit of everything",
      links: [
        { thingId: book.id, role: "read", detail: { progress: "started" } },
        { thingId: show.id, role: "watched", detail: { season: 1 } },
        { thingId: place.id, role: "mentioned", detail: {} },
        { thingId: friend.id, role: "with", detail: { medium: "call" } },
      ],
    });
    expect((await day(DATE)).ticks).toEqual([]);
    await save({
      date: DATE,
      title: "All of it",
      links: [
        { thingId: book.id, role: "read", detail: { progress: "finished" } },
        { thingId: show.id, role: "watched", detail: { progress: "finished" } },
        { thingId: place.id, role: "at", detail: {} },
        { thingId: friend.id, role: "with", detail: { medium: "in_person" } },
      ],
    });
    expect((await day(DATE)).ticks.map((tick) => tick.thing.name)).toEqual(["Lucali", "Middlemarch", "Old friend", "The Wire"]);
  });

  it("is not offered for what happened before it was put on the list, or for a suggestion", async () => {
    const DATE = "2026-11-05";
    const film = fresh("work", "Ran");
    await save({ date: DATE, title: "Ran", links: [{ thingId: film.id, role: "watched", detail: {} }], newThings: [film] });
    const list = await newList({ name: "See again", ticksOff: true });
    const item = await ok<ListPageDTO>(put(list, { thingId: film.id }));
    await save({ date: DATE, title: "Maybe", status: "proposed", links: [{ thingId: film.id, role: "watched", detail: {} }] });
    expect((await day(DATE)).ticks).toEqual([]);
    expect(item.items[0]?.maybeDone).toBeNull();
    // Nor on a list that does not tick off.
    const plain = await newList({ name: "Just films" });
    await ok(put(plain, { thingId: film.id }));
    await save({ date: DATE, title: "Ran again", links: [{ thingId: film.id, role: "watched", detail: {} }] });
    expect((await day(DATE)).ticks.map((tick) => tick.list.name)).toEqual(["See again"]);
  });

  it("works by hand, with a date known only roughly", async () => {
    const list = await newList({ name: "By hand", ticksOff: true });
    const item = await add(list, fresh("work", "Playtime"));
    expect((await ok<ListPageDTO>(change(list, item.id, { done: { date: "2019-05" } }))).items[0]?.done).toEqual({ date: "2019-05", entryId: null });
    expect((await change(list, item.id, { done: { date: "last May" } })).status).toBe(400);
    expect((await change(list, item.id, { done: { date: "2019", entryId: randomUUID() } })).status).toBe(400);
    // Added as done already, the way an old list would be.
    const old = await add(list, fresh("work", "Mon Oncle"), { done: { date: "2018" } });
    expect(old.done).toEqual({ date: "2018", entryId: null });
  });

  it("stays when the entry that did it is deleted, and follows it to another day", async () => {
    const list = await newList({ name: "Follows", ticksOff: true });
    const film = fresh("work", "Tampopo");
    const item = await add(list, film);
    const id = randomUUID();
    const entry: EntrySave = { date: "2026-11-06", title: "Tampopo", links: [{ thingId: film.id, role: "watched", detail: {} }] };
    await ok(send("PUT", `/api/entries/${id}`, entry));
    await ok(change(list, item.id, { done: { entryId: id, date: "2026-11-06" } }));
    await ok(send("PUT", `/api/entries/${id}`, { ...entry, date: "2026-11-07" }));
    expect((await open(list)).items[0]?.done).toEqual({ date: "2026-11-07", entryId: id });
    await ok(send("DELETE", `/api/entries/${id}`));
    expect((await open(list)).items[0]?.done).toEqual({ date: "2026-11-06", entryId: null });
  });
});

describe("plain words on a list", () => {
  it("need nothing in the log, and leave nothing there", async () => {
    const list = await newList({ name: "Packing", ticksOff: true });
    await addLine(list, "Passport", { note: "In the blue folder" });
    const charger = await addLine(list, "  Phone charger ");
    await ok(change(list, charger.id, { done: { date: "2026-12-21" } }));
    const page = await open(list);
    expect(page).toMatchObject({ count: 1, done: 1 });
    expect(page.items).toMatchObject([
      { line: "Phone charger", done: { date: "2026-12-21", entryId: null }, maybeDone: null },
      // An app that does not know plain words shows them as a name.
      { line: "Passport", note: "In the blue folder", done: null, data: {}, tags: [], thing: { id: page.items[1]?.id, name: "Passport", times: 0, last: null, lists: [] } },
    ]);
    expect((await ok<ThingDTO[]>(ctx.get("/api/things", { cookie }))).some((thing) => thing.name === "Passport")).toBe(false);
    expect((await search("passport")).things).toEqual([]);
    await add(list, fresh("work", "A book for the train"));
    expect((await open(list)).items.map(({ line }) => line)).toEqual([null, "Phone charger", "Passport"]);
  });

  it("are there once, whatever the capitals, and can be put right", async () => {
    const list = await newList({ name: "Gift ideas" });
    const item = randomUUID();
    for (let i = 0; i < 2; i++) await ok(put(list, { line: "Wool blanket" }, item));
    expect(await refusal(put(list, { line: "wool BLANKET" }))).toEqual({ status: 409, error: '"Wool blanket" is already on this list.' });
    const book = await add(list, fresh("work", "The Gift of Rain"));
    expect(await refusal(put(list, { line: "the gift of rain" }))).toMatchObject({ status: 409, error: '"The Gift of Rain" is already on this list.' });

    expect(names(await ok<ListPageDTO>(change(list, item, { line: "Wool blanket for Mom", note: "The green one" })))).toEqual(["The Gift of Rain", "Wool blanket for Mom"]);
    expect(names(await ok<ListPageDTO>(change(list, item, { line: "wool blanket for mom" })))).toEqual(["The Gift of Rain", "wool blanket for mom"]);
    expect((await change(list, item, { line: "The gift of rain" })).status).toBe(409);
    // What is in the log is called what it is called there.
    expect((await change(list, book.id, { line: "Another title" })).status).toBe(400);
    expect((await put(list, {})).status).toBe(400);
    expect((await put(list, { line: "Both", thingId: book.thing.id })).status).toBe(400);
    expect((await put(list, { line: "   " })).status).toBe(400);
  });

  it("have a place on a ranked list, and are never asked about", async () => {
    const list = await newList({ name: "Best walks", ranked: true });
    const [river, lake] = [await add(list, fresh("place", "River path"), { found: { reaction: "loved" } }), await add(list, fresh("place", "Lake loop"), { found: { reaction: "loved" } })];
    const alley = await addLine(list, "The alley behind the bakery");
    expect(names(await open(list)).at(-1)).toBe("The alley behind the bakery");
    await ok(change(list, alley.id, { before: (await open(list)).items[0]?.id ?? null }));
    const hill = await add(list, fresh("place", "Hill steps"), { found: { reaction: "loved" } });
    const page = await open(list);
    expect(page.items[0]).toMatchObject({ line: "The alley behind the bakery", against: [] });
    const asked = page.items.find(({ id }) => id === hill.id)?.against ?? [];
    expect(asked.length).toBeGreaterThan(0);
    expect(asked).not.toContain(alley.id);
    // Answers put things where they belong with the plain words in between.
    const after = await ok<ListPageDTO>(change(list, hill.id, { compared: { with: river.id, was: "better" } }));
    const at = (id: string) => after.items.findIndex((item) => item.id === id);
    expect(at(hill.id)).toBeLessThan(at(river.id));
    expect(after.items).toHaveLength(4);

    expect((await change(list, alley.id, { found: { reaction: "loved" } })).status).toBe(400);
    expect((await change(list, alley.id, { compared: { with: lake.id, was: "better" } })).status).toBe(400);
    expect((await change(list, lake.id, { compared: { with: alley.id, was: "better" } })).status).toBe(409);
    expect((await put(list, { line: "A stroll", found: { reaction: "loved" } })).status).toBe(400);
  });

  it("are found by the list they are on", async () => {
    const list = await newList({ name: "For the cabin" });
    await addLine(list, "Board games and candles");
    expect((await search("candle")).lists.map(({ name }) => name)).toEqual(["For the cabin"]);
    expect((await ok<LogDTO>(ctx.get("/api/log?q=candle", { cookie: otherCookie }))).lists).toEqual([]);
  });
});

describe("moving something to another list", () => {
  const moving = (from: { id: string }, item: string, to: { id: string }, as = cookie, more: Partial<ListItemMove> = {}) => send("POST", `/api/lists/${from.id}/items/${item}/move`, { to: to.id, ...more }, as);
  const move = (from: { id: string }, item: string, to: { id: string }, more?: Partial<ListItemMove>) => ok<ListMoveDTO>(moving(from, item, to, cookie, more));
  /** All that is kept about it, whatever the app shows. */
  const kept = async (item: string) => (await ctx.db.select().from(listItems).where(eq(listItems.id, item)))[0];
  let made = 0;
  /** Two lists to move something between. */
  const two = async (from: Partial<ListSave> = {}, to: Partial<ListSave> = {}) => {
    made += 1;
    return [await newList({ name: `Moved from ${made}`, ...from }), await newList({ name: `Moved to ${made}`, ...to })] as const;
  };

  it("takes along all that is said about it, and goes on top like something new", async () => {
    const [best, shelf] = await two({ ranked: true }, { ticksOff: true });
    const above = await add(shelf, fresh("work", "Already on the shelf"));
    const { note } = await ok<NoteUploadResult>(send("PUT", `/api/notes/${randomUUID()}`, { capturedAt: "2026-11-08T15:00:00Z", timezone: "America/Chicago", text: "Nell says Babel is great" }));
    const [babel, nell] = [fresh("work", "Babel"), fresh("person", "Nell Brandt")];
    const item = await add(best, babel, { newThings: [babel, nell], suggestedBy: nell.id, note: "The one with the maps", noteId: note.id, done: { date: "2019-05" }, found: { reaction: "loved" } });
    await ok(change(best, item.id, { notBy: randomUUID() }));
    const before = await kept(item.id);

    const { from, to } = await move(best, item.id, shelf);
    expect(from).toMatchObject({ id: best.id, items: [] });
    expect(to).toMatchObject({ id: shelf.id, count: 1, done: 1, items: [{ id: item.id, note: "The one with the maps", suggestedBy: { name: "Nell Brandt" }, addedAt: item.addedAt, done: { date: "2019-05", entryId: null }, reaction: "loved" }, { id: above.id }] });
    const after = await kept(item.id);
    expect(after).toEqual({ ...before, listId: shelf.id, position: expect.any(Number), placedAt: expect.any(Date), updatedAt: expect.any(Date) });
    expect(after?.updatedAt.getTime()).toBeGreaterThan(before?.updatedAt.getTime() ?? 0);
    expect((await ok<ThingPageDTO>(ctx.get(`/api/things/${babel.id}`, { cookie }))).lists).toMatchObject([{ id: shelf.id, itemId: item.id, done: "2019-05" }]);
  });

  it("goes to the end of a ranked list, where its place is a guess until you say", async () => {
    const [soon, best] = await two({}, { ranked: true });
    for (const name of ["Best one", "Best two"]) await add(best, fresh("work", name));
    const film = await add(soon, fresh("work", "Best three"));
    const { to } = await move(soon, film.id, best);
    expect(names(to)).toEqual(["Best one", "Best two", "Best three"]);
    expect(to.items[2]?.against).toHaveLength(2);
    expect((await ok<ThingPageDTO>(ctx.get(`/api/things/${film.thing.id}`, { cookie }))).lists).toMatchObject([{ rank: 3, provisional: true }]);

    // How you found something says more than that: it is under what you loved as much, and nothing you liked less is above it.
    const [liked, loved] = [await add(best, fresh("work", "Best liked"), { found: { reaction: "liked" } }), await add(soon, fresh("work", "Best loved"))];
    await ok(change(best, liked.id, { before: null }));
    await save({ date: "2026-11-09", title: "Loved it", links: [{ thingId: loved.thing.id, role: "watched", detail: { reaction: "loved" } }] });
    expect(names((await move(soon, loved.id, best)).to).slice(-2)).toEqual(["Best loved", "Best liked"]);

    // Plain words are never asked about, and neither is anything where the order is only by hand.
    const line = await addLine(soon, "The one with the boat");
    expect((await move(soon, line.id, best)).to.items.at(-1)).toMatchObject({ line: "The one with the boat", against: [] });
    const [, queue] = await two({}, { ranked: true, ticksOff: true });
    const next = await add(queue, fresh("work", "First in line"));
    expect((await move(best, film.id, queue)).to.items).toMatchObject([{ id: next.id }, { id: film.id, against: [] }]);
    expect(await kept(film.id)).toMatchObject({ provisional: false });
  });

  it("joins what is on the other list already, which stays in its place and takes over what it lacks", async () => {
    const [wish, shelf] = await two({ ticksOff: true }, { ticksOff: true });
    const [theo, mirela] = [fresh("person", "Theo Lind"), fresh("person", "Mirela Sands")];
    const [film, other] = [fresh("work", "Joined one"), fresh("work", "Joined two")];
    const read = await save({ date: "2026-11-10", title: "Seen", links: [{ thingId: film.id, role: "watched", detail: {} }], newThings: [film] });
    const there = await ok<ListPageDTO>(put(shelf, { thingId: film.id }));
    await add(shelf, other, { note: "Bring it back", suggestedBy: theo.id, newThings: [other, theo], done: { date: "2020" } });
    const bare = await ok<ListPageDTO>(put(wish, { thingId: film.id, note: "In French", suggestedBy: mirela.id, newThings: [mirela], done: { entryId: read.id, date: "2026-11-10" } }));
    const [its] = [there.items[0]?.id ?? ""];

    const { from, to } = await move(wish, bare.items[0]?.id ?? "", shelf);
    expect(from.items).toEqual([]);
    expect(to.items.map(({ id }) => id).at(-1)).toBe(its);
    expect(to.items.at(-1)).toMatchObject({ id: its, addedAt: there.items[0]?.addedAt, note: "In French", suggestedBy: { name: "Mirela Sands" }, done: { date: "2026-11-10", entryId: read.id } });
    expect(to.items).toHaveLength(2);

    // What is said there already stays. Two notes are both kept, and the same words only once.
    const again = async (note: string) => {
      const page = await ok<ListPageDTO>(put(wish, { thingId: other.id, note, suggestedBy: mirela.id, done: { date: "2021-03" } }));
      return (await move(wish, page.items[0]?.id ?? "", shelf)).to.items.find(({ thing }) => thing.id === other.id);
    };
    expect(await again("Lent to Dana")).toMatchObject({ note: "Bring it back\nLent to Dana", suggestedBy: { name: "Theo Lind" }, done: { date: "2020" } });
    expect(await again("Lent to Dana")).toMatchObject({ note: "Bring it back\nLent to Dana" });
    expect(await again("Bring it back\nLent to Dana\nAnd to Omar")).toMatchObject({ note: "Bring it back\nLent to Dana\nAnd to Omar" });

    // So do how you found it and "not yet", which was said about the same thing.
    const [best] = await two({ ranked: true });
    const seen = await add(shelf, fresh("work", "Joined three"));
    const entry = await save({ date: "2026-11-10", title: "Half of it", links: [{ thingId: seen.thing.id, role: "watched", detail: {} }] });
    expect((await open(shelf)).items[0]?.maybeDone).toEqual({ date: "2026-11-10", entryId: entry.id });
    const found = (await ok<ListPageDTO>(put(best, { thingId: seen.thing.id, found: { reaction: "loved" } }))).items[0]?.id ?? "";
    await ok(change(best, found, { notBy: entry.id }));
    expect((await move(best, found, shelf)).to.items[0]).toMatchObject({ id: seen.id, reaction: "loved", maybeDone: null });

    // Too much for one note: nothing is cut off, and nothing moves.
    const long = (await ok<ListPageDTO>(put(wish, { thingId: other.id, note: "x".repeat(1990) }))).items[0]?.id ?? "";
    expect(await refusal(moving(wish, long, shelf))).toEqual({ status: 409, error: `"Joined two" is on "${shelf.name}" already, and both have a note. Together they are too long. Shorten one of them first.` });
    expect((await open(wish)).items).toHaveLength(1);
  });

  it("works for plain words, whatever the capitals", async () => {
    const [later, shopping] = await two({ ticksOff: true }, { ticksOff: true });
    const milk = await addLine(shopping, "Milk", { note: "Oat" });
    await addLine(shopping, "Eggs");
    const more = await addLine(later, "milk", { note: "Two" });
    const coffee = await addLine(later, "Coffee");
    expect((await move(later, coffee.id, shopping)).to.items.map(({ line }) => line)).toEqual(["Coffee", "Eggs", "Milk"]);
    const { from, to } = await move(later, more.id, shopping);
    expect(from.items).toEqual([]);
    expect(to.items.map(({ line, note }) => [line, note])).toEqual([["Coffee", null], ["Eggs", null], ["Milk", "Oat\nTwo"]]);

    // Bought, and wanted again: the one that was ticked off gives way, as when it is put there anew.
    await ok(change(shopping, milk.id, { done: { date: "2026-11-11" } }));
    const wanted = await addLine(later, "MILK");
    expect((await move(later, wanted.id, shopping)).to.items).toMatchObject([{ id: wanted.id, line: "MILK", note: "Oat\nTwo", done: null }, { line: "Coffee" }, { line: "Eggs" }]);

    // The name of something in the log says it already.
    const cheese = await add(shopping, fresh("dish", "Smoked cheese"));
    const words = await addLine(later, "smoked cheese", { note: "The small one" });
    const joined = (await move(later, words.id, shopping)).to.items;
    expect(joined.filter(({ thing }) => /smoked cheese/i.test(thing.name))).toMatchObject([{ id: cheese.id, line: null, note: "The small one" }]);
  });

  it("changes nothing when it is sent again", async () => {
    const [from, to] = await two({ ticksOff: true }, { ranked: true });
    const item = await add(from, fresh("work", "Sent twice"));
    await add(to, fresh("work", "Sent before"));
    const first = await move(from, item.id, to);
    const row = await kept(item.id);
    expect(await move(from, item.id, to)).toEqual(first);
    expect(await kept(item.id)).toEqual(row);

    // Nor when it went into the one that was there.
    const same = (await ok<ListPageDTO>(put(from, { thingId: item.thing.id, note: "Once" }))).items[0]?.id ?? "";
    const joined = await move(from, same, to);
    expect(joined.to.items.find(({ id }) => id === item.id)).toMatchObject({ note: "Once" });
    expect(await move(from, same, to)).toEqual(joined);

    // Onto the list it is on.
    expect(await move(to, item.id, to)).toEqual({ from: joined.to, to: joined.to });
    expect(await kept(item.id)).toMatchObject({ provisional: true });
  });

  it("is refused in plain words", async () => {
    const [from, to] = await two();
    const item = await add(from, fresh("work", "Not so fast"));
    await ok(send("PUT", "/api/tags/present", { name: "present" }));
    const filled = await newList({ name: "All presents", tag: "present" });
    const fills = { status: 400, error: '"All presents" fills itself from a tag. Whatever you tag with it is on the list.' };
    expect(await refusal(moving(from, item.id, filled))).toEqual(fills);
    expect(await refusal(moving(filled, item.id, to))).toEqual(fills);
    expect(await refusal(moving(from, item.id, { id: randomUUID() }))).toEqual({ status: 404, error: "No such list." });
    expect(await refusal(moving({ id: randomUUID() }, item.id, to))).toEqual({ status: 404, error: "No such list." });
    for (const body of [{}, { to: "there" }, { to: to.id, before: "last" }, { to: to.id, at: 1 }]) expect((await send("POST", `/api/lists/${from.id}/items/${item.id}/move`, body)).status).toBe(400);
    expect((await moving(from, "it", to)).status).toBe(400);
    // Somebody moved it on in the meantime.
    const third = await newList({ name: "Moved on" });
    await move(from, item.id, third);
    expect(await refusal(moving(from, item.id, to))).toEqual({ status: 404, error: "That is not on this list any more." });
    expect(names(await open(third))).toEqual(["Not so fast"]);
  });

  it("is only between your own lists", async () => {
    const [from, to] = await two();
    const item = await add(from, fresh("work", "Mine to move"));
    const theirs = await newList({ name: "Not yours" }, otherCookie);
    const film = fresh("work", "Theirs to move");
    const [its] = (await ok<ListPageDTO>(put(theirs, { thingId: film.id, newThings: [film] }, randomUUID(), otherCookie))).items;
    expect((await ctx.app.request(`/api/lists/${from.id}/items/${item.id}/move`, { method: "POST", headers: { "content-type": "application/json", origin: BASE_URL }, body: JSON.stringify({ to: to.id }) })).status).toBe(401);
    expect((await moving(from, item.id, theirs)).status).toBe(404);
    expect((await moving(theirs, its?.id ?? "", to)).status).toBe(404);
    for (const [one, other] of [[from, to], [from, theirs], [theirs, from]] as const) expect((await moving(one, item.id, other, otherCookie)).status).toBe(404);
    // With the lists of one and the item of another, nothing is said about it and nothing happens.
    expect(await move(from, its?.id ?? "", to)).toMatchObject({ from: { items: [{ id: item.id }] }, to: { items: [] } });
    expect((await open(theirs, otherCookie)).items).toMatchObject([{ id: its?.id }]);
  });

  it("can happen both ways at once", async () => {
    const [one, other] = await two({}, { ranked: true });
    const there: { from: typeof one; to: typeof one; item: string }[] = [];
    for (let at = 0; at < 8; at++) {
      const [from, to] = at % 2 === 0 ? [one, other] : [other, one];
      there.push({ from, to, item: (await add(from, fresh("work", `Crossing ${at}`))).id });
    }
    const answers = await Promise.all(there.map(({ from, to, item }) => moving(from, item, to)));
    expect(answers.map(({ status }) => status)).toEqual(there.map(() => 200));
    expect((await open(one)).items.map(({ id }) => id).sort()).toEqual(there.filter(({ to }) => to === one).map(({ item }) => item).sort());
    const ranked = await open(other);
    expect(ranked.items.map(({ id }) => id).sort()).toEqual(there.filter(({ to }) => to === other).map(({ item }) => item).sort());
    const places = await ctx.db.select({ position: listItems.position }).from(listItems).where(eq(listItems.listId, other.id));
    expect(new Set(places.map(({ position }) => position)).size).toBe(4);

    // The same one to two lists at once ends up on one of them.
    const third = await newList({ name: "Crossing over" });
    const item = there[0]?.item ?? "";
    const both = await Promise.all([moving(other, item, one), moving(other, item, third)]);
    expect(both.map(({ status }) => status).sort()).toEqual([200, 404]);
    expect((await ctx.db.select().from(listItems).where(eq(listItems.id, item)))).toHaveLength(1);
  });

  it("can be taken back to where it was", async () => {
    const [wish, plain] = await two({ ticksOff: true });
    const [last, middle, first] = [await add(wish, fresh("work", "Back C")), await add(wish, fresh("work", "Back B")), await add(wish, fresh("work", "Back A"))];
    const entry = await save({ date: "2026-11-15", title: "Seen", links: [{ thingId: middle.thing.id, role: "watched", detail: {} }] });
    const before = await open(wish);
    expect(before.items.map(({ id, maybeDone }) => [id, maybeDone?.entryId])).toEqual([[first.id, undefined], [middle.id, entry.id], [last.id, undefined]]);
    await move(wish, middle.id, plain);
    // What was asked about it there is still to be answered.
    for (let i = 0; i < 2; i++) expect((await move(plain, middle.id, wish, { before: last.id })).to).toEqual(before);
    await move(wish, last.id, plain);
    expect((await move(plain, last.id, wish, { before: null })).to.items.map(({ id }) => id)).toEqual([first.id, middle.id, last.id]);
    // What came after it is gone, so it goes where something new would.
    await move(wish, middle.id, plain);
    expect((await move(plain, middle.id, wish, { before: randomUUID() })).to.items.map(({ id }) => id)).toEqual([middle.id, first.id, last.id]);

    // On a ranked list that is the place it had, and nothing is asked.
    const [best] = await two({ ranked: true });
    const [one, two_, three] = [await add(best, fresh("work", "Back one")), await add(best, fresh("work", "Back two")), await add(best, fresh("work", "Back three"))];
    await move(best, one.id, plain);
    const { to } = await move(plain, one.id, best, { before: two_.id });
    expect(to.items.map(({ id, against }) => [id, against])).toEqual([[one.id, []], [two_.id, []], [three.id, []]]);
    await move(best, one.id, plain);
    expect((await move(plain, one.id, best, { before: randomUUID() })).to.items.map(({ id }) => id)).toEqual([two_.id, three.id, one.id]);
  });

  it("leaves nothing of the old list behind that would be wrong on either", async () => {
    const [best, wish] = await two({ ranked: true, suggests: { kind: "work", medium: "movie" } }, { ticksOff: true });
    const [a, b, c] = [await add(best, fresh("work", "Left A")), await add(best, fresh("work", "Left B")), await add(best, fresh("work", "Left C"))];
    // Better than A, so it is first.
    await ok(change(best, c.id, { compared: { with: a.id, was: "better" } }));
    const watch = (date: string, thing: string) => save({ date, title: "Seen", links: [{ thingId: thing, role: "watched", detail: {} }] });
    await watch("2026-11-12", c.thing.id);

    // What was watched before is nothing to tick it off by: it was not on a list that asks.
    const { from, to } = await move(best, c.id, wish);
    expect(from.items.map(({ id, against }) => [id, against])).toEqual([[a.id, []], [b.id, []]]);
    expect(to.items).toMatchObject([{ id: c.id, done: null, maybeDone: null }]);
    expect((await ok<DayDTO>(ctx.get("/api/days/2026-11-12", { cookie }))).ticks).toEqual([]);
    const later = await watch("2026-11-13", c.thing.id);
    expect((await open(wish)).items[0]?.maybeDone).toEqual({ date: "2026-11-13", entryId: later.id });

    // From one such list to another, what is still to be answered stays so, and "not yet" does too.
    const [, now] = await two({}, { ticksOff: true });
    expect((await move(wish, c.id, now)).to.items[0]?.maybeDone).toEqual({ date: "2026-11-13", entryId: later.id });
    await ok(change(now, c.id, { notBy: later.id }));
    expect((await move(now, c.id, wish)).to.items[0]?.maybeDone).toBeNull();

    // Back on the ranked list, what you said about the two still holds.
    const back = (await move(wish, c.id, best)).to;
    expect(back.items.map(({ id }) => id)).toEqual([c.id, a.id, b.id]);
    expect(back.items[0]?.against).toEqual([]);

    // "Not on this list" was said before it was put there.
    const film = await add(wish, fresh("work", "Left out"));
    await ok(send("POST", `/api/lists/${best.id}/leave-out`, { thingId: film.thing.id }));
    await move(wish, film.id, best);
    await ok(send("DELETE", `/api/lists/${best.id}/items/${film.id}`));
    await watch("2026-11-14", film.thing.id);
    expect((await ok<DayDTO>(ctx.get("/api/days/2026-11-14", { cookie }))).ranks).toMatchObject([{ list: { id: best.id }, thing: { id: film.thing.id }, why: "new" }]);
  });
});

describe("lists in the search", () => {
  it("are found by name, and a title says which lists it is on", async () => {
    const list = await newList({ name: "Rainy day films", ticksOff: true, description: "For when it pours" });
    const film = fresh("work", "Singin' in the Rain");
    await add(list, film);
    const found = await search("rain");
    expect(found.lists.map((one) => one.name)).toEqual(["Rainy day films"]);
    expect(found.things.find((thing) => thing.name === film.name)?.lists).toEqual([{ id: list.id, name: "Rainy day films", done: false }]);
    expect((await search("pours")).lists).toHaveLength(1);
    // Looking through one kind of thing, a list is in the way.
    const works = await ok<LogDTO>(ctx.get("/api/log?q=rain&kind=work", { cookie }));
    expect(works.lists).toEqual([]);
  });
});

describe("correcting something in the log", () => {
  const correct = (id: string, body: ThingChange, as = cookie) => send("PUT", `/api/things/${id}`, body, as);

  it("changes its name, its facts and its tags", async () => {
    const list = await newList({ name: "Chicago", suggests: { kind: "place" } });
    const { thing } = await add(list, fresh("place", "Lula Caffe"));
    const page = await ok<ThingPageDTO>(
      correct(thing.id, { name: "Lula Cafe", aliases: ["Lula", "lula", "LULA CAFE"], data: { category: "restaurant", city: "Chicago" }, tags: ["brunch"] }),
    );
    expect(page).toMatchObject({ thing: { name: "Lula Cafe", aliases: ["lula"], data: { category: "restaurant", city: "Chicago" } }, tags: ["brunch"] });
    // The list can be narrowed down by all of it, and the tag finds it.
    expect((await open(list)).items[0]).toMatchObject({ thing: { name: "Lula Cafe" }, data: { city: "Chicago" }, tags: ["brunch"] });
    expect((await search("brunch")).things.map((one) => one.name)).toEqual(["Lula Cafe"]);
    expect((await ok<ThingPageDTO>(correct(thing.id, { name: "Lula Cafe" }))).tags).toEqual([]);
  });

  it("changes only what you changed since you opened it", async () => {
    const list = await newList({ name: "Neighbors" });
    const { thing } = await add(list, fresh("person", "Wendeline"));
    const opened = { name: "Wendeline", aliases: ["Wendy"], data: { relationship: "neighbor", public: false }, tags: ["street", "choir"] };
    await ok(correct(thing.id, { ...opened, data: { relationship: "neighbor" } }));
    // Open in two windows, and saved in both.
    await ok(correct(thing.id, { ...opened, aliases: ["Wendy", "Wen"], data: { ...opened.data, birthday: "11-20" }, tags: ["street"], opened }));
    const page = await ok<ThingPageDTO>(correct(thing.id, { ...opened, name: "Wendeline Moll", data: { public: false, notes: "Has our spare key" }, tags: ["street", "choir", "keys"], opened }));
    expect(page.thing).toMatchObject({ name: "Wendeline Moll", aliases: ["Wendy", "Wen"], data: { birthday: "11-20", notes: "Has our spare key" } });
    expect(page.thing.data).not.toHaveProperty("relationship");
    expect([...page.tags].sort()).toEqual(["keys", "street"]);
    // Nothing changed is nothing saved over.
    expect((await ok<ThingPageDTO>(correct(thing.id, { ...opened, opened }))).thing).toEqual(page.thing);
  });

  it("asks before it takes a name that someone else goes by", async () => {
    const list = await newList({ name: "People" });
    const kim = await add(list, fresh("person", "Kim Park"));
    const typo = await add(list, fresh("person", "Kim Prak"));
    const asked = await refusal(correct(typo.thing.id, { name: "kim park" }));
    expect(asked).toMatchObject({ status: 409, sameName: [{ id: typo.thing.id, existing: [{ id: kim.thing.id, name: "Kim Park" }] }] });
    await ok(correct(typo.thing.id, { name: "Kim Park", allowSameName: true }));
    // Settled once, it is not asked again when something else about them changes.
    await ok(correct(typo.thing.id, { name: "Kim Park", data: { relationship: "neighbor" } }));
  });

  it("refuses facts that do not fit, and things of someone else", async () => {
    const list = await newList({ name: "Odd ones" });
    const { thing } = await add(list, fresh("person", "Ira"));
    expect(await refusal(correct(thing.id, { name: "Ira", data: { birthday: "someday" } }))).toMatchObject({ status: 400 });
    expect((await correct(thing.id, { name: "Ira", data: { city: "Rome" } })).status).toBe(400);
    expect((await correct(thing.id, { name: " " })).status).toBe(400);
    expect((await correct(thing.id, { name: "Mine now" }, otherCookie)).status).toBe(404);
  });

  it("lets go of the catalog when a book turns out to be a film", async () => {
    const list = await newList({ name: "Mixed up" });
    const book = fresh("work", "The Hours", { data: { medium: "book", cover: "openlibrary:12", year: 1998 }, catalog: { source: "openlibrary", id: "OL1W" } });
    await add(list, book);
    const same = await ok<ThingPageDTO>(correct(book.id, { name: "The Hours", data: { medium: "book", cover: "openlibrary:12", year: 1999 } }));
    expect(same).toMatchObject({ catalog: { id: "OL1W" }, thing: { data: { cover: "openlibrary:12", year: 1999 } } });
    const film = await ok<ThingPageDTO>(correct(book.id, { name: "The Hours", data: { medium: "movie", cover: "openlibrary:12", year: 2002 } }));
    expect(film.catalog).toBeNull();
    expect(film.thing.data).toEqual({ medium: "movie", year: 2002 });
  });
});
