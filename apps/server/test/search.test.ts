import { randomUUID } from "node:crypto";
import { type EntryDTO, type EntrySave, type LogAllDTO, type LogDTO, type LogFiltersDTO, MOST_PICKED, type ThingPageDTO } from "@forget-me-not/schema";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { days, media, notes } from "../src/db/schema.ts";
import { createUser } from "../src/users.ts";
import { createTestContext, type TestContext } from "./helpers.ts";

let ctx: TestContext;
let cookie: string;
let owner: string;
let strangerCookie: string;

const ids = Object.fromEntries(
  ["grandma", "sam", "joes", "cafe", "rib", "pho", "raw", "film", "ghost"].map((name) => [name, randomUUID()]),
) as Record<"grandma" | "sam" | "joes" | "cafe" | "rib" | "pho" | "raw" | "film" | "ghost", string>;

async function save(entry: EntrySave, as = cookie): Promise<EntryDTO> {
  const res = await ctx.app.request(`/api/entries/${randomUUID()}`, {
    method: "PUT",
    headers: { "content-type": "application/json", cookie: as },
    body: JSON.stringify(entry),
  });
  if (res.status !== 201) throw new Error(`${res.status} ${await res.text()}`);
  return (await res.json()) as EntryDTO;
}

const search = async (query: Record<string, string>, as = cookie): Promise<LogDTO> => {
  const res = await ctx.get(`/api/log?${new URLSearchParams(query)}`, { cookie: as });
  if (res.status !== 200) throw new Error(`${res.status} ${await res.text()}`);
  return (await res.json()) as LogDTO;
};
const titles = (log: LogDTO) => log.entries.map((entry) => entry.title);
const names = (log: LogDTO) => log.things.map((thing) => thing.name);

async function note(day: string, text: string | null, more: { status?: "dismissed"; said?: string } = {}) {
  const [row] = await ctx.db
    .insert(notes)
    .values({
      ownerId: owner,
      clientId: randomUUID(),
      text,
      capturedAt: new Date(`${day}T18:00:00Z`),
      timezone: "America/Chicago",
      day,
      ...(more.status ? { status: more.status } : {}),
    })
    .returning();
  if (!row) throw new Error("no note");
  if (more.said) {
    await ctx.db.insert(media).values({
      ownerId: owner,
      clientId: randomUUID(),
      noteId: row.id,
      kind: "audio",
      mimeType: "audio/mp4",
      byteSize: 1,
      sha256: "0".repeat(64),
      path: `${row.id}.m4a`,
      storedAt: new Date(),
      transcript: more.said,
      transcriptState: "done",
    });
  }
}

beforeAll(async () => {
  ctx = await createTestContext();
  owner = (await createUser(ctx.db, { email: "me@example.com", name: "Me" })).id;
  await createUser(ctx.db, { email: "stranger@example.com", name: "Stranger" });
  cookie = await ctx.login("me@example.com");
  strangerCookie = await ctx.login("stranger@example.com");

  await save({
    date: "2019-05",
    title: "Dinner at Joe's",
    tags: ["birthday"],
    newThings: [
      { id: ids.grandma, kind: "person", name: "Grandma Jo" },
      { id: ids.joes, kind: "place", name: "Joe's Diner" },
      { id: ids.rib, kind: "dish", name: "Short rib", placeId: ids.joes },
    ],
    links: [
      { thingId: ids.joes, role: "at" },
      { thingId: ids.grandma, role: "with", detail: { medium: "in_person" } },
      { thingId: ids.rib, role: "ate", detail: { reaction: "loved" } },
    ],
  });
  await save({ date: "2026-12-01", title: "Called Grandma", links: [{ thingId: ids.grandma, role: "with", detail: { medium: "call" } }] });
  await save({
    date: "2025-12-22",
    title: "Went hiking up the ridge",
    body: "Cold and clear. Talked about Grandma.",
    tags: ["Outside"],
    newThings: [{ id: ids.sam, kind: "person", name: "Sam Rivera" }],
    links: [
      { thingId: ids.sam, role: "with", detail: { medium: "in_person" } },
      { thingId: ids.grandma, role: "mentioned" },
    ],
  });
  await save({
    date: "2026-12-20",
    title: "Lunch with Sam",
    newThings: [
      { id: ids.cafe, kind: "place", name: "Café Société" },
      { id: ids.pho, kind: "dish", name: "Phở", placeId: ids.cafe },
      { id: ids.raw, kind: "work", name: "Medium Raw", data: { medium: "book", creators: ["Anthony Bourdain"] } },
      { id: ids.film, kind: "work", name: "Ratatouille", data: { medium: "movie" } },
    ],
    links: [
      { thingId: ids.cafe, role: "at" },
      { thingId: ids.sam, role: "with", detail: { medium: "in_person" } },
      { thingId: ids.pho, role: "ate", detail: { reaction: "fine" } },
      { thingId: ids.raw, role: "read", detail: { progress: "started" } },
      { thingId: ids.film, role: "mentioned" },
    ],
  });
  // Not part of the log: a suggestion nobody has accepted.
  await save({
    date: "2026-12-21",
    title: "Saw Grandma for soup",
    status: "proposed",
    tags: ["maybe"],
    links: [{ thingId: ids.grandma, role: "with", detail: { medium: "in_person" } }],
  });
  await save(
    {
      date: "2026-12-10",
      title: "Someone else's Grandma",
      tags: ["theirs"],
      newThings: [{ id: ids.ghost, kind: "person", name: "Grandma Ghost" }],
      links: [{ thingId: ids.ghost, role: "with", detail: { medium: "in_person" } }],
    },
    strangerCookie,
  );
});

afterAll(() => ctx?.cleanup());

describe("looking for words", () => {
  it("finds an entry by its title, its text, its tags and the names in it", async () => {
    expect(titles(await search({ q: "ridge" }))).toEqual(["Went hiking up the ridge"]);
    expect(titles(await search({ q: "cold clear" }))).toEqual(["Went hiking up the ridge"]);
    expect(titles(await search({ q: "birthday" }))).toEqual(["Dinner at Joe's"]);
    expect(titles(await search({ q: "bourdain" }))).toEqual(["Lunch with Sam"]);
    // One is a dish and the other a guest, and neither is in the title.
    expect(titles(await search({ q: "short rib grandma" }))).toEqual(["Dinner at Joe's"]);
  });

  it("wants all of the words", async () => {
    expect(titles(await search({ q: "grandma" }))).toEqual(["Called Grandma", "Went hiking up the ridge", "Dinner at Joe's"]);
    expect(titles(await search({ q: "grandma ridge" }))).toEqual(["Went hiking up the ridge"]);
    expect(titles(await search({ q: "grandma pizza" }))).toEqual([]);
  });

  it("takes other forms of a word, a word that is half typed, and letters without their accents", async () => {
    for (const q of ["hike", "hiked", "HIKING", "hikin", "hi"]) expect(titles(await search({ q }))).toEqual(["Went hiking up the ridge"]);
    for (const q of ["cafe societe", "Café", "pho"]) expect(titles(await search({ q }))).toEqual(["Lunch with Sam"]);
    for (const q of ["joe's", "joe’s", "joes diner", "the diner"]) expect([q, names(await search({ q }))]).toEqual([q, ["Joe's Diner", "Short rib"]]);
  });

  it("finds nothing for signs and spaces, and refuses what cannot be looked for", async () => {
    expect(await search({ q: "?!" })).toEqual({ things: [], lists: [], entries: [], texts: [], more: false });
    expect(titles(await search({ q: "  " }))).toHaveLength(4);
    for (const bad of ["q=%00", "kind=ghost", "year=soon", "offset=-1", `q=${"a".repeat(201)}`]) {
      expect([bad, (await ctx.get(`/api/log?${bad}`, { cookie })).status]).toEqual([bad, 400]);
    }
    // Signs that mean something to the database's search are just text here.
    expect(titles(await search({ q: "ridge & | ! <-> :* '" }))).toEqual(["Went hiking up the ridge"]);
  });

  it("shows nobody else's log, and no suggestions", async () => {
    expect(names(await search({ q: "ghost" }))).toEqual([]);
    expect(titles(await search({ q: "soup" }))).toEqual([]);
    expect(titles(await search({ q: "grandma" }, strangerCookie))).toEqual(["Someone else's Grandma"]);
    expect((await ctx.get("/api/log?q=grandma")).status).toBe(401);
  });
});

describe("names", () => {
  it("answers when you last saw someone: in person, not a call, a mention or a suggestion", async () => {
    const [grandma] = (await search({ q: "grandma" })).things;
    expect(grandma).toMatchObject({ kind: "person", name: "Grandma Jo", last: { date: "2019-05" }, times: 1, reaction: null });
  });

  it("answers where and what you ate and how you found it", async () => {
    const found = (await search({ q: "joe" })).things;
    expect(found).toMatchObject([
      { kind: "place", name: "Joe's Diner", last: { date: "2019-05" }, times: 1 },
      { kind: "dish", name: "Short rib", place: { name: "Joe's Diner" }, last: { date: "2019-05" }, times: 1, reaction: "loved" },
    ]);
  });

  it("lists all of a kind, the most recent first, and those that never came up last", async () => {
    expect(names(await search({ kind: "person" }))).toEqual(["Sam Rivera", "Grandma Jo"]);
    expect((await search({ kind: "work" })).things).toMatchObject([
      { name: "Medium Raw", last: { date: "2026-12-20" }, times: 1 },
      // It came up, but nobody watched it.
      { name: "Ratatouille", last: null, times: 0 },
    ]);
  });

  it("shows the dishes of a place with how you found them", async () => {
    const page = (await (await ctx.get(`/api/things/${ids.joes}`, { cookie })).json()) as ThingPageDTO;
    expect(page.dishes).toMatchObject([{ name: "Short rib", reaction: "loved", last: { date: "2019-05" }, times: 1 }]);
  });
});

describe("narrowing down", () => {
  it("by kind, leaving out what was only mentioned", async () => {
    expect(titles(await search({ kind: "dish" }))).toEqual(["Lunch with Sam", "Dinner at Joe's"]);
    expect(titles(await search({ kind: "person", q: "grandma" }))).toEqual(["Called Grandma", "Went hiking up the ridge", "Dinner at Joe's"]);
    expect(titles(await search({ kind: "place", q: "grandma" }))).toEqual(["Dinner at Joe's"]);
  });

  it("by tag and by year", async () => {
    expect(titles(await search({ tag: "outside" }))).toEqual(["Went hiking up the ridge"]);
    expect(titles(await search({ year: "2026" }))).toEqual(["Lunch with Sam", "Called Grandma"]);
    expect(titles(await search({ year: "2026", tag: "birthday" }))).toEqual([]);
    expect(await search({ year: "2019", q: "grandma" })).toMatchObject({ things: [], entries: [{ title: "Dinner at Joe's" }] });
  });

  it("by days, where a month counts when all of it is asked for", async () => {
    const at = ["2017-06-30", "2017-07-01", "2017-07-14", "2017-07", "2017", "unknown"];
    const made = await Promise.all(at.map((date) => save({ date, title: `Sailing ${date}` }, strangerCookie)));
    const between = async (from?: string, to?: string) => titles(await search({ q: "sailing", ...(from ? { from } : {}), ...(to ? { to } : {}) }, strangerCookie)).map((title) => title?.replace("Sailing ", ""));
    expect(await between("2017-07-01", "2017-07-14")).toEqual(["2017-07-14", "2017-07-01"]);
    expect(await between("2017-07-01", "2017-07-31")).toEqual(["2017-07-14", "2017-07-01", "2017-07"]);
    expect(await between("2017-06-30", "2017-08-02")).toEqual(["2017-07-14", "2017-07-01", "2017-07", "2017-06-30"]);
    expect(await between("2017-01-01", "2017-12-31")).toEqual(["2017-07-14", "2017-07-01", "2017-07", "2017-06-30", "2017"]);
    expect(await between("2017-07-14", "2017-07-14")).toEqual(["2017-07-14"]);
    expect(await between("2017-07-02")).toEqual(["2017-07-14"]);
    expect(await between(undefined, "2017-07-13")).toEqual(["2017-07-01", "2017-06-30"]);
    for (const { id } of made) await ctx.app.request(`/api/entries/${id}`, { method: "DELETE", headers: { cookie: strangerCookie } });
    for (const from of ["2017-07", "2017-02-30", "x"]) expect((await ctx.get(`/api/log?from=${from}`, { cookie })).status, from).toBe(400);
    // Someone has no day of their own.
    expect(await search({ q: "grandma", from: "2026-12-01", to: "2026-12-01" })).toMatchObject({ things: [], lists: [], entries: [{ title: "Called Grandma" }] });
  });

  it("says everything that fits, also what is not on the first page", async () => {
    const all = async (query: Record<string, string>, as = strangerCookie) => (await (await ctx.get(`/api/log/all?${new URLSearchParams(query)}`, { cookie: as })).json()) as LogAllDTO;
    await ctx.pool.query("insert into entries (owner_id, day, date_precision, title) select owner_id, '2013-03-01'::date + n % 40, 'day', 'Rowing ' || n from entries, generate_series(1, 45) as n where title = 'Someone else''s Grandma'");
    const { entries, more } = await all({ q: "rowing" });
    expect([entries.length, more]).toEqual([45, false]);
    const pages = [await search({ q: "rowing" }, strangerCookie), await search({ q: "rowing", offset: "30" }, strangerCookie)];
    expect(entries).toEqual(pages.flatMap((page) => page.entries).map(({ id, date }) => ({ id, date })));
    expect((await all({ q: "rowing", from: "2013-03-01", to: "2013-03-03" })).entries.map(({ date }) => date)).toEqual(["2013-03-03", "2013-03-03", "2013-03-02", "2013-03-02", "2013-03-01"]);
    expect(await all({ q: "rowing" }, cookie)).toEqual({ entries: [], more: false });
    expect(await all({ q: "?!" })).toEqual({ entries: [], more: false });
    expect((await ctx.get("/api/log/all?from=x", { cookie })).status).toBe(400);
    await ctx.pool.query(`insert into entries (owner_id, day, date_precision, title) select owner_id, '2014-03-01', 'day', 'Rowing' from entries, generate_series(1, ${MOST_PICKED}) where title = 'Someone else''s Grandma'`);
    const many = await all({ q: "rowing" });
    expect([many.entries.length, many.more]).toEqual([MOST_PICKED, true]);
    await ctx.pool.query("delete from entries where title like 'Rowing%'");
  });

  it("says what there is to narrow down by", async () => {
    const filters = (await (await ctx.get("/api/log/filters", { cookie })).json()) as LogFiltersDTO;
    expect(filters).toEqual({
      kinds: { person: 2, place: 2, dish: 2, work: 2 },
      tags: [
        { name: "birthday", count: 1 },
        { name: "Outside", count: 1 },
      ],
      years: [2026, 2025, 2019],
      asks: false,
    });
  });

  it("gives a page at a time, with no entry twice and none left out", async () => {
    const saved = await Promise.all(Array.from({ length: 65 }, (_, index) => save({ date: `2010-01-${String((index % 28) + 1).padStart(2, "0")}`, title: `Walk ${index}` })));
    const pages = await Promise.all(["0", "30", "60"].map((offset) => search({ q: "walk", offset })));
    expect(pages.map((page) => [page.entries.length, page.more])).toEqual([[30, true], [30, true], [5, false]]);
    expect(new Set(pages.flatMap((page) => page.entries.map((entry) => entry.id)))).toEqual(new Set(saved.map((entry) => entry.id)));
    const dates = pages.flatMap((page) => page.entries.map((entry) => entry.date));
    expect(dates).toEqual([...dates].sort().reverse());
  });
});

describe("the page of somebody you have seen a lot", () => {
  it("has the last times, says that there were more, and the log has those a page at a time", async () => {
    const nell = randomUUID();
    const pageOf = async (id: string) => (await (await ctx.get(`/api/things/${id}`, { cookie })).json()) as ThingPageDTO;
    await save({ date: "2009-01-01", title: "Met Nell", newThings: [{ id: nell, kind: "person", name: "Nell Brandt" }], links: [{ thingId: nell, role: "with", detail: { medium: "in_person" } }] });
    expect(await pageOf(nell)).toMatchObject({ times: 1, entries: [{ title: "Met Nell" }], more: false });

    await ctx.pool.query("insert into entries (owner_id, day, date_precision, title) select $1, '2009-01-01'::date + n, 'day', 'Row ' || n from generate_series(1, 199) as n", [owner]);
    const tie = () => ctx.pool.query("insert into entry_links (entry_id, thing_id, role, detail) select id, $1, 'with', '{\"medium\": \"in_person\"}' from entries where title like 'Row %' and not exists (select 1 from entry_links where entry_id = entries.id)", [nell]);
    await tie();
    // Exactly as many as there is room for are all of them.
    expect(await pageOf(nell)).toMatchObject({ times: 200, entries: { length: 200 }, more: false });
    await ctx.pool.query("insert into entries (owner_id, day, date_precision, title) select $1, '2009-01-01'::date + n, 'day', 'Row ' || n from generate_series(200, 234) as n", [owner]);
    await tie();

    const page = await pageOf(nell);
    // An app from before shows what it always got: the last 200.
    expect([page.times, page.entries.length, page.more, page.entries[0]?.title, page.entries.at(-1)?.title]).toEqual([235, 200, true, "Row 234", "Row 35"]);
    const after = await search({ thing: nell, offset: "200" });
    expect([after.entries.length, after.more, after.things, after.lists, after.texts]).toEqual([30, true, [], [], []]);
    const last = await search({ thing: nell.toUpperCase(), offset: "230" });
    expect([titles(last), last.more]).toEqual([["Row 4", "Row 3", "Row 2", "Row 1", "Met Nell"], false]);
    expect(new Set([page, after, last].flatMap(({ entries }) => entries.map(({ id }) => id))).size).toBe(235);
    // Nobody else gets to see any of it.
    expect((await search({ thing: nell, offset: "200" }, strangerCookie)).entries).toEqual([]);
    expect((await ctx.get("/api/log?thing=nell", { cookie })).status).toBe(400);
    await ctx.pool.query("delete from entries where title like 'Row %' or title = 'Met Nell'");
    await ctx.pool.query("delete from things where id = $1", [nell]);
  });

  it("has the same entries as the log has of them, a mention and a present for them included", async () => {
    const present = await save({ date: "2026-12-02", title: "Knitted a hat", tags: ["gift"], tagValues: [{ tag: "gift", detail: "To", thingId: ids.grandma }] });
    const its = ["Knitted a hat", "Called Grandma", "Went hiking up the ridge", "Dinner at Joe's"];
    expect(titles(await search({ thing: ids.grandma }))).toEqual(its);
    expect(((await (await ctx.get(`/api/things/${ids.grandma}`, { cookie })).json()) as ThingPageDTO).entries.map(({ title }) => title)).toEqual(its);
    expect(titles(await search({ thing: ids.grandma, year: "2026" }))).toEqual(its.slice(0, 2));
    await ctx.app.request(`/api/entries/${present.id}`, { method: "DELETE", headers: { cookie } });
  });
});

describe("notes and what was told about a day", () => {
  beforeAll(async () => {
    await note("2026-11-02", "Try the dumplings at the new place on 5th, Sam says they are the best in town");
    await note("2026-11-03", null, { said: "remind me to buy dumplings again" });
    await note("2026-11-04", "Dumplings. No, never mind.", { status: "dismissed" });
    await ctx.db.insert(days).values({ ownerId: owner, day: "2026-11-05", journal: "Made dumplings with the kids. It took all afternoon." });
    // This day has an entry that says so already.
    await note("2026-11-06", "dumplings again!");
    await save({ date: "2026-11-06", title: "Leftover dumplings" });
  });

  it("finds them, with the words marked, unless an entry of that day says the same", async () => {
    const found = await search({ q: "dumpling" });
    expect(titles(found)).toEqual(["Leftover dumplings"]);
    expect(found.texts.map((hit) => [hit.date, hit.from, hit.parts.filter((part) => part.found).map((part) => part.text)])).toEqual([
      ["2026-11-05", "day", ["dumplings"]],
      ["2026-11-03", "note", ["dumplings"]],
      ["2026-11-02", "note", ["dumplings"]],
    ]);
    expect(found.texts[0]?.parts.map((part) => part.text).join("")).toBe("Made dumplings with the kids. It took all afternoon");
  });

  it("follows the year, and stays out of the way when only a kind or a tag is wanted", async () => {
    expect((await search({ q: "dumplings", year: "2025" })).texts).toEqual([]);
    expect((await search({ q: "dumplings", from: "2026-11-01", to: "2026-11-02" })).texts.map(({ date }) => date)).toEqual(["2026-11-02"]);
    expect((await search({ q: "dumplings", kind: "person" })).texts).toEqual([]);
    expect((await search({ q: "dumplings", offset: "30" })).texts).toEqual([]);
    expect((await search({ q: "dumplings" }, strangerCookie)).texts).toEqual([]);
    await ctx.db.delete(days).where(eq(days.day, "2026-11-05"));
  });
});

describe("on this day", () => {
  const onThisDay = async (date: string, as = cookie) => (await (await ctx.get(`/api/log/on-this-day?date=${date}`, { cookie: as })).json()) as EntryDTO[];

  it("shows what happened on the same date in earlier years", async () => {
    expect((await onThisDay("2026-12-22")).map((entry) => entry.title)).toEqual(["Went hiking up the ridge"]);
    // Not the day itself, and not what is only known by its month.
    expect(await onThisDay("2025-12-22")).toEqual([]);
    expect(await onThisDay("2026-05-01")).toEqual([]);
    expect(await onThisDay("2026-12-22", strangerCookie)).toEqual([]);
    expect((await ctx.get("/api/log/on-this-day?date=today", { cookie })).status).toBe(400);
  });
});

describe("words that stand for more than themselves", () => {
  let third: string;
  const found = async (q: string, more: Record<string, string> = {}) => titles(await search({ q, ...more }, third));

  beforeAll(async () => {
    await createUser(ctx.db, { email: "third@example.com", name: "Third" });
    third = await ctx.login("third@example.com");
    const book = randomUUID();
    await save({ date: "2024-12-14", title: "Wrapped the last of it", body: "On the eve of the school concert, and Christmas is done early for once." }, third);
    await save({ date: "2024-12-24", title: "Tamales at Marisol's" }, third);
    await save({ date: "2024-12-25", title: "Pancakes and a card game" }, third);
    await save({ date: "2024-12-25", title: "Finished Piranesi", newThings: [{ id: book, kind: "work", name: "Piranesi", data: { medium: "book" } }], links: [{ thingId: book, role: "read", detail: { progress: "finished" } }] }, third);
    await save({ date: "2024-12", title: "Snowed in for days" }, third);
    await save({ date: "2023-12-26", title: "Slept in" }, third);
    await save({ date: "2023-11-23", title: "Too much pie" }, third);
    await save({ date: "2025-01-01", title: "Jumped in the lake" }, third);
    await save({ date: "2022-12-12", title: "Hats for New Year's Eve" }, third);
    await save({ date: "2022-12-05", title: "A dress for new years eve" }, third);
    await save({ date: "2022-11-30", title: "Eve starts her new job next year" }, third);
    await save({ date: "2022-08-03", title: "Ran to the pier" }, third);
    await save({ date: "2022-08-05", title: "Morning run" }, third);
    await save({ date: "2022-08-06", title: "Swam across the bay" }, third);
    await save({ date: "2022-08-07", title: "The children caught a crab" }, third);
  });

  it("finds what was on a holiday, also where nobody wrote that it was one", async () => {
    const christmas = ["Pancakes and a card game", "Tamales at Marisol's", "Wrapped the last of it"];
    expect(await found("christmas")).toEqual(christmas);
    expect(await found("Xmas")).toEqual(christmas);
    // A book you finished that day is no Christmas, and half a word is no holiday yet.
    expect(await found("christm")).toEqual(["Wrapped the last of it"]);
    expect(await found("christmas eve")).toEqual(["Tamales at Marisol's"]);
    expect(await found("card christmas")).toEqual(["Pancakes and a card game"]);
    expect(await found("christmas", { year: "2023" })).toEqual([]);
    expect(await found("thanksgiving")).toEqual(["Too much pie"]);
    expect(await found("new year's day")).toEqual(["Jumped in the lake"]);
    expect((await (await ctx.get("/api/log/all?q=christmas", { cookie: third })).json()) as LogAllDTO).toMatchObject({ entries: [{ date: "2024-12-25" }, { date: "2024-12-24" }, { date: "2024-12-14" }] });
  });

  it("finds the name of one however it is written, with its words next to each other", async () => {
    const eve = ["Jumped in the lake", "Hats for New Year's Eve", "A dress for new years eve"];
    for (const q of ["New Year's Eve", "new years eve", "nye", "new year’s eve"]) expect([q, await found(q)]).toEqual([q, eve]);
    expect(await found("new year's")).toEqual(eve);
    expect(await found("hats new year's eve")).toEqual(["Hats for New Year's Eve"]);
  });

  it("knows the forms of a word that have other letters", async () => {
    for (const q of ["run", "ran", "running", "runs"]) expect([q, await found(q)]).toEqual([q, ["Morning run", "Ran to the pier"]]);
    for (const q of ["swim", "swimming", "swum"]) expect([q, await found(q)]).toEqual([q, ["Swam across the bay"]]);
    for (const q of ["child", "catch", "catching a crab"]) expect([q, await found(q)]).toEqual([q, ["The children caught a crab"]]);
  });
});
