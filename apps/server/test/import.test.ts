import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { type EntryDTO, type ImportBatchDTO, type ImportReport, type ImportUndoneDTO, type ListDTO, type ListPageDTO, pastedFile, readPasted, type ThingDTO, type ThingPageDTO } from "@forget-me-not/schema";
import { count, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { entries, entryLinks, importBatches, things } from "../src/db/schema.ts";
import { importText } from "../src/import/load.ts";
import { mergePeople } from "../src/people.ts";
import { createUser } from "../src/users.ts";
import { goodreadsFile } from "./goodreads-file.ts";
import { createTestContext, type TestContext } from "./helpers.ts";
import { person } from "./person.ts";

let t: TestContext;
let ownerId: string;
let otherId: string;
const OWNER = "owner@example.com";
const OTHER = "other@example.com";
const SAMPLE = readFileSync(new URL("../../../fixtures/sample.jsonl", import.meta.url), "utf8");

const counts = async () => ({
  things: (await t.db.select({ n: count() }).from(things))[0]?.n ?? 0,
  entries: (await t.db.select({ n: count() }).from(entries))[0]?.n ?? 0,
  links: (await t.db.select({ n: count() }).from(entryLinks))[0]?.n ?? 0,
});

beforeAll(async () => {
  t = await createTestContext();
  ownerId = (await createUser(t.db, { email: OWNER, name: "Owner" })).id;
  otherId = (await createUser(t.db, { email: OTHER, name: "Other" })).id;
});
afterAll(async () => {
  await t.cleanup();
});

describe("loading the fixture", () => {
  it("changes nothing on a dry run", async () => {
    const summary = await importText(t.db, ownerId, SAMPLE, { dryRun: true });
    expect(summary).toMatchObject({ ok: true, dryRun: true, inserted: { things: 6, entries: 3 }, batchId: null });
    expect(await counts()).toEqual({ things: 0, entries: 0, links: 0 });
  });

  it("inserts every record", async () => {
    const summary = await importText(t.db, ownerId, SAMPLE);
    expect(summary).toMatchObject({ ok: true, errors: [], inserted: { things: 6, entries: 3 }, skipped: { things: 0, entries: 0 } });
    expect(await counts()).toEqual({ things: 6, entries: 3, links: 5 });
  });

  it("creates no duplicates when the same file is loaded again", async () => {
    const summary = await importText(t.db, ownerId, SAMPLE);
    expect(summary).toMatchObject({ ok: true, inserted: { things: 0, entries: 0 }, skipped: { things: 6, entries: 3 } });
    expect(await counts()).toEqual({ things: 6, entries: 3, links: 5 });
  });

  it("shows the records to their owner", async () => {
    const cookie = await t.login(OWNER);
    const thingList = (await (await t.get("/api/things", { cookie })).json()) as ThingDTO[];
    expect(thingList.map((x) => x.name).sort()).toEqual(["Grandma Jo", "Home", "Joe's Diner", "Medium Raw", "Sam Rivera", "Short rib"]);
    const dish = thingList.find((x) => x.kind === "dish");
    expect(dish?.place?.name).toBe("Joe's Diner");

    const entryList = (await (await t.get("/api/entries", { cookie })).json()) as EntryDTO[];
    expect(entryList.map((e) => e.date)).toEqual(["2026-12-01", "2026-12", "2019-05"]);
    const dinner = entryList.find((e) => e.title === "Dinner at Joe's");
    expect(dinner?.precision).toBe("month");
    expect(dinner?.tags).toEqual(["birthday"]);
    expect(dinner?.links.map((l) => `${l.role}:${l.thing.name}`)).toEqual(["at:Joe's Diner", "with:Grandma Jo", "ate:Short rib"]);
    expect(dinner?.links.find((l) => l.role === "with")?.detail.medium).toBe("in_person");
    expect(dinner?.links.find((l) => l.role === "ate")?.detail.reaction).toBe("loved");
  });

  it("finds the dinner under both Grandma and Joe's", async () => {
    const cookie = await t.login(OWNER);
    const thingList = (await (await t.get("/api/things", { cookie })).json()) as ThingDTO[];
    const grandma = thingList.find((x) => x.name === "Grandma Jo");
    const joes = thingList.find((x) => x.name === "Joe's Diner");
    const underGrandma = (await (await t.get(`/api/entries?thing=${grandma?.id}`, { cookie })).json()) as EntryDTO[];
    const underJoes = (await (await t.get(`/api/entries?thing=${joes?.id}`, { cookie })).json()) as EntryDTO[];
    expect(underGrandma.map((e) => e.title)).toEqual(["Called Grandma", "Dinner at Joe's"]);
    expect(underJoes.map((e) => e.title)).toEqual(["Dinner at Joe's"]);
  });

  it("shows nothing to another account", async () => {
    const cookie = await t.login(OTHER);
    expect(await (await t.get("/api/things", { cookie })).json()).toEqual([]);
    expect(await (await t.get("/api/entries", { cookie })).json()).toEqual([]);
    const thingList = await t.db.select({ id: things.id }).from(things).limit(1);
    expect(await (await t.get(`/api/entries?thing=${thingList[0]?.id}`, { cookie })).json()).toEqual([]);
  });
});

describe("import rules", () => {
  const header = (source: string) => `{"type":"header","format":1,"source":"${source}"}`;

  it("lists a same-named thing as a candidate and does not merge or duplicate it", async () => {
    const text = [header("second"), '{"type":"thing","id":"x:g","kind":"person","name":"Grandma"}'].join("\n");
    const before = await counts();
    const summary = await importText(t.db, ownerId, text);
    expect(summary.ok).toBe(false);
    expect(summary.candidates).toHaveLength(1);
    expect(summary.candidates[0]?.existing.map((e) => e.name)).toEqual(["Grandma Jo"]);
    expect(await counts()).toEqual(before);
  });

  it("creates the same-named thing only when told to", async () => {
    const text = [header("third"), '{"type":"thing","id":"x:g","kind":"person","name":"Grandma"}'].join("\n");
    const summary = await importText(t.db, otherId, text, { allowNameMatches: true });
    expect(summary).toMatchObject({ ok: true, inserted: { things: 1 } });
  });

  it("treats a same-named dish at another place as a different dish", async () => {
    const text = [
      header("fourth"),
      '{"type":"thing","id":"pl:other","kind":"place","name":"The Other Place"}',
      '{"type":"thing","id":"d:sr","kind":"dish","name":"Short rib","data":{"place":"pl:other"}}',
    ].join("\n");
    const summary = await importText(t.db, ownerId, text, { dryRun: true });
    expect(summary.candidates).toEqual([]);
    expect(summary.inserted.things).toBe(2);
  });

  it("matches by an outside id without duplicating", async () => {
    const text = [
      header("fifth"),
      '{"type":"thing","id":"b:mr","kind":"work","name":"Medium Raw (paperback)","data":{"medium":"book"},"ids":{"isbn13":"9780000000000"}}',
      '{"type":"entry","id":"e:finished","date":"2027-01-10","links":[{"thing":"b:mr","role":"read","detail":{"progress":"finished"}}]}',
    ].join("\n");
    const before = await counts();
    const summary = await importText(t.db, ownerId, text);
    expect(summary).toMatchObject({ ok: true, matched: { things: 1 }, inserted: { things: 0, entries: 1 } });
    expect((await counts()).things).toBe(before.things);
  });

  it("rejects a link to something that does not exist, and writes nothing", async () => {
    const text = [header("sixth"), '{"type":"entry","id":"e:1","date":"2020","links":[{"thing":"nope","role":"at"}]}'].join("\n");
    const before = await counts();
    const summary = await importText(t.db, ownerId, text);
    expect(summary.ok).toBe(false);
    expect(summary.errors[0]).toMatchObject({ line: 2 });
    expect(await counts()).toEqual(before);
  });

  it("rejects a role that cannot point at that kind of thing", async () => {
    const text = [
      header("seventh"),
      '{"type":"thing","id":"pl:x","kind":"place","name":"Somewhere Else"}',
      '{"type":"entry","id":"e:1","date":"2020","links":[{"thing":"pl:x","role":"ate"}]}',
    ].join("\n");
    const summary = await importText(t.db, ownerId, text);
    expect(summary.ok).toBe(false);
    expect(summary.errors[0]?.message).toContain('role "ate" cannot point at a place');
  });

  it("refuses, at the database, a with link that does not say how", async () => {
    const [entry] = await t.db.insert(entries).values({ ownerId, day: "2020-01-01" }).returning({ id: entries.id });
    const [grandma] = await t.db.select({ id: things.id }).from(things).limit(1);
    await expect(
      t.db.insert(entryLinks).values({ entryId: entry?.id as string, thingId: grandma?.id as string, role: "with", detail: {} }),
    ).rejects.toThrow();
  });
});

describe("lists in a file", () => {
  let mine: string;
  let cookie: string;
  const FILE = [
    '{"type":"header","format":1,"source":"lists"}',
    '{"type":"thing","id":"p:g","kind":"person","name":"Grandma Jo"}',
    '{"type":"thing","id":"pl:joes","kind":"place","name":"Joe\'s Diner","data":{"category":"restaurant"},"tags":["cheap","late night"]}',
    '{"type":"thing","id":"w:a","kind":"work","name":"Emma","data":{"medium":"book"}}',
    '{"type":"thing","id":"w:b","kind":"work","name":"Persuasion","data":{"medium":"book"}}',
    '{"type":"list","id":"l:books","name":"Favorite books","ranked":true,"items":["w:b","w:a"]}',
    '{"type":"list","id":"l:try","name":"Restaurants to try","description":"In town","ticksOff":true,"suggests":{"kind":"place","category":"restaurant"},"items":[{"thing":"pl:joes","note":"Get the short rib","suggestedBy":"p:g","done":"2019-05","added":"2019-01-31","reaction":"loved"}]}',
  ].join("\n");
  const page = async (name: string) => {
    const all = (await (await t.get("/api/lists", { cookie })).json()) as ListDTO[];
    const list = all.find((one) => one.name === name);
    return list ? ((await (await t.get(`/api/lists/${list.id}`, { cookie })).json()) as ListPageDTO) : null;
  };

  beforeAll(async () => {
    mine = (await createUser(t.db, { email: "lists@example.com", name: "Lists" })).id;
    cookie = await t.login("lists@example.com");
  });

  it("come in with their order, notes, who suggested what, and what is done", async () => {
    const report = await importText(t.db, mine, FILE);
    expect(report).toMatchObject({ ok: true, errors: [], inserted: { things: 4, entries: 0, lists: 2, items: 3 }, kinds: [{ kind: "work", medium: "book", count: 2 }, { kind: "person" }, { kind: "place" }] });
    expect(report.lists).toEqual([
      { name: "Favorite books", made: true, tag: null, added: 2, there: 0, gone: 0 },
      { name: "Restaurants to try", made: true, tag: null, added: 1, there: 0, gone: 0 },
    ]);
    const books = await page("Favorite books");
    expect(books).toMatchObject({ ranked: true, ticksOff: false, suggests: null });
    expect(books?.items.map(({ thing }) => thing.name)).toEqual(["Persuasion", "Emma"]);
    const toTry = await page("Restaurants to try");
    expect(toTry).toMatchObject({ description: "In town", ticksOff: true, suggests: { kind: "place", category: "restaurant" }, count: 0, done: 1 });
    expect(toTry?.items[0]).toMatchObject({
      thing: { name: "Joe's Diner" },
      tags: ["cheap", "late night"],
      note: "Get the short rib",
      suggestedBy: { name: "Grandma Jo" },
      done: { date: "2019-05", entryId: null },
      reaction: "loved",
      addedAt: "2019-01-31T12:00:00.000Z",
    });
  });

  it("do not double when the file is loaded again, and grow by what is new in it", async () => {
    expect(await importText(t.db, mine, FILE)).toMatchObject({ ok: true, inserted: { things: 0, lists: 0, items: 0 }, skipped: { things: 4, lists: 2, items: 3 }, conflicts: [] });
    const more = FILE.replace('"items":["w:b","w:a"]', '"items":["w:c","w:a"]').replace('{"type":"list","id":"l:books"', '{"type":"thing","id":"w:c","kind":"work","name":"Mansfield Park","data":{"medium":"book"}}\n{"type":"list","id":"l:books"');
    const report = await importText(t.db, mine, more);
    expect(report.lists[0]).toEqual({ name: "Favorite books", made: false, tag: null, added: 1, there: 1, gone: 1 });
    expect((await page("Favorite books"))?.items.map(({ thing }) => thing.name)).toEqual(["Persuasion", "Emma", "Mansfield Park"]);
  });

  it("go on a list of that name you have already, after what is on it", async () => {
    const text = [
      '{"type":"header","format":1,"source":"other-lists"}',
      '{"type":"thing","id":"x","kind":"work","name":"Lady Susan","data":{"medium":"book"}}',
      '{"type":"thing","id":"y","kind":"work","name":"Emma","data":{"medium":"book"}}',
      '{"type":"list","id":"l","name":"favorite BOOKS","items":["y","x"]}',
    ].join("\n");
    const emma = (await page("Favorite books"))?.items.find(({ thing }) => thing.name === "Emma")?.thing.id as string;
    const report = await importText(t.db, mine, text, { decisions: { y: emma } });
    expect(report).toMatchObject({ ok: true, matched: { things: 1 }, lists: [{ name: "Favorite books", made: false, added: 1, there: 1, gone: 0 }] });
    expect((await page("Favorite books"))?.items.map(({ thing }) => thing.name)).toEqual(["Persuasion", "Emma", "Mansfield Park", "Lady Susan"]);
  });

  it("are refused when something on them is not there, is there twice, or was suggested by a place", async () => {
    const file = (list: string) => ['{"type":"header","format":1,"source":"bad"}', '{"type":"thing","id":"pl","kind":"place","name":"A Bar"}', list].join("\n");
    const problems = async (list: string) => (await importText(t.db, mine, file(list))).errors;
    expect(await problems('{"type":"list","id":"l","name":"L","items":["nope"]}')).toEqual([{ line: 3, message: 'items.0: nothing with id "nope"' }]);
    expect(await problems('{"type":"list","id":"l","name":"L","items":["pl",{"thing":"pl"}]}')).toEqual([{ line: 3, message: 'items.1: "pl" is on this list twice' }]);
    expect(await problems('{"type":"list","id":"l","name":"L","items":[{"thing":"pl","suggestedBy":"pl"}]}')).toEqual([{ line: 3, message: 'items.0.suggestedBy: no person with id "pl"' }]);
    expect(await problems('{"type":"list","id":"l","name":"L","items":[{"thing":"pl","stars":3}]}')).toHaveLength(1);
  });

  it("can have plain words on them, known again by what they say", async () => {
    const file = (items: string) => ['{"type":"header","format":1,"source":"packing"}', `{"type":"list","id":"l","name":"Packing","ticksOff":true,"items":[${items}]}`].join("\n");
    const FIRST = file('{"line":"Passport","note":"Blue folder"},{"line":"Charger"}');
    expect(await importText(t.db, mine, FIRST)).toMatchObject({ ok: true, inserted: { things: 0, lists: 1, items: 2 } });
    expect((await page("Packing"))?.items).toMatchObject([{ line: "Passport", note: "Blue folder" }, { line: "Charger", note: null }]);
    expect(await importText(t.db, mine, FIRST)).toMatchObject({ ok: true, inserted: { items: 0 }, skipped: { items: 2 }, conflicts: [] });
    const later = await importText(t.db, mine, file('{"line":"passport","note":"Red folder"},{"line":"Socks"}'));
    expect(later).toMatchObject({ ok: true, inserted: { items: 1 }, lists: [{ name: "Packing", made: false, added: 1, there: 1, gone: 1 }] });
    expect(later.conflicts).toMatchObject([{ name: "passport on Packing", changes: [{ what: "Note", was: "Blue folder", is: "Red folder" }] }]);

    const problems = async (items: string) => (await importText(t.db, mine, file(items))).errors.map(({ message }) => message);
    expect(await problems('{"line":"Socks"},{"line":"SOCKS"}')).toEqual(['items.1: "SOCKS" is on this list twice']);
    expect(await problems('{"note":"Nothing"}')).toHaveLength(1);
    expect(await problems('{"thing":"w:a","line":"Both"}')).toHaveLength(1);
  });

  it("stay away once you deleted them", async () => {
    const list = await page("Restaurants to try");
    await t.app.request(`/api/lists/${list?.id}`, { method: "DELETE", headers: { cookie, origin: "https://log.test" } });
    expect(await importText(t.db, mine, FILE)).toMatchObject({ ok: true, inserted: { lists: 0, items: 0 } });
    expect(await page("Restaurants to try")).toBeNull();
  });
});

describe("a file that says something else than before", () => {
  let mine: string;
  const file = (...lines: string[]) => ['{"type":"header","format":1,"source":"changing"}', ...lines].join("\n");
  const BOOK = '{"type":"thing","id":"w","kind":"work","name":"Emma","data":{"medium":"book","year":1815}}';
  const READ = '{"type":"entry","id":"e","date":"2019-05","title":"Read Emma","links":[{"thing":"w","role":"read","detail":{"progress":"finished","reaction":"loved"}}]}';
  const LIST = '{"type":"list","id":"l","name":"Classics","items":[{"thing":"w","note":"Again"}]}';

  beforeAll(async () => {
    mine = (await createUser(t.db, { email: "changing@example.com", name: "Changing" })).id;
    expect((await importText(t.db, mine, file(BOOK, READ, LIST))).ok).toBe(true);
  });

  it("is reported with what was and what is, and nothing is overwritten", async () => {
    const changed = file(
      BOOK.replace("1815", "1816"),
      READ.replace('"2019-05"', '"2019-06-02"').replace('"loved"', '"fine"'),
      LIST.replace("Classics", "Old books").replace("Again", "Once more"),
    );
    const report = await importText(t.db, mine, changed);
    expect(report).toMatchObject({ ok: true, inserted: { things: 0, entries: 0, lists: 0, items: 0 }, skipped: { things: 0, entries: 0, lists: 0, items: 0, days: 0 } });
    expect(report.conflicts.map(({ line, type, name, changes }) => ({ line, type, name, changes }))).toEqual([
      { line: 2, type: "thing", name: "Emma", changes: [{ what: "Year", was: "1815", is: "1816" }] },
      {
        line: 3,
        type: "entry",
        name: "Read Emma",
        changes: [
          { what: "Date", was: "2019-05", is: "2019-06-02" },
          { what: "What", was: "read Emma (finished, loved it)", is: "read Emma (finished, it was fine)" },
        ],
      },
      { line: 4, type: "list", name: "Old books", changes: [{ what: "Name", was: "Classics", is: "Old books" }] },
      { line: 4, type: "item", name: "Emma on Classics", changes: [{ what: "Note", was: "Again", is: "Once more" }] },
    ]);
    const [entry] = await t.db.select().from(entries).where(eq(entries.ownerId, mine));
    expect(entry).toMatchObject({ day: "2019-05-01", datePrecision: "month" });
  });

  it("is no change when only the order of the words in it is another", async () => {
    const report = await importText(t.db, mine, file('{"name":"Emma","id":"w","data":{"year":1815,"medium":"book"},"kind":"work","type":"thing"}', READ, LIST));
    expect(report).toMatchObject({ ok: true, conflicts: [], skipped: { things: 1, entries: 1, lists: 1, items: 1 } });
  });

  it("leads to the page where each of it is by now, and says nothing of what you deleted since", async () => {
    const me = await person(t, "where-it-is@example.com");
    const TAG = '{"type":"tag","id":"t","name":"rereading","about":"Books I know"}';
    const DAY = '{"type":"day","id":"2019-05-04","status":"reviewed","told":"Rain, and Emma"}';
    expect(await me.bring(file(TAG, BOOK, READ, LIST, DAY))).toMatchObject({ ok: true, inserted: { things: 1, entries: 1, lists: 1, items: 1, days: 1, tags: 1 } });
    const [book, read, classics] = [(await me.get<ThingDTO[]>("/api/things"))[0]?.id, (await me.get<EntryDTO[]>("/api/entries"))[0]?.id, (await me.get<ListDTO[]>("/api/lists"))[0]?.id ?? ""];
    // The book goes to another list, and the tag gets another name.
    const winter = await me.list({ name: "For the winter" });
    await me.move({ id: classics }, "Emma", winter);
    await me.tag("rereading", { name: "again" });

    const later = file(TAG.replace("I know", "I love"), BOOK.replace("1815", "1816"), READ.replace("loved", "fine"), LIST.replace("Classics", "Old books").replace("Again", "Once more"), DAY.replace("Rain", "Sun"));
    expect((await me.look(later)).conflicts.map(({ type, page }) => [type, page])).toEqual([["tag", "again"], ["thing", book], ["entry", read], ["list", classics], ["item", winter.id], ["day", "2019-05-04"]]);

    for (const path of ["tags/again", `entries/${read}`, `lists/${classics}`, `lists/${winter.id}`]) await me.send("DELETE", `/api/${path}`);
    const look = await me.look(later);
    expect(look.conflicts.map(({ type }) => type)).toEqual(["thing", "day"]);
    expect(look).toMatchObject({ inserted: { entries: 0, lists: 0, items: 0, tags: 0 }, skipped: { entries: 1, lists: 1, items: 1, tags: 1 } });
  });

  it("does not bring back an entry you deleted", async () => {
    await t.db.delete(entries).where(eq(entries.ownerId, mine));
    expect(await importText(t.db, mine, file(BOOK, READ, LIST))).toMatchObject({ ok: true, inserted: { entries: 0 }, skipped: { entries: 1 } });
  });
});

describe("names that are in the log already", () => {
  let mine: string;
  const HAVE = [
    '{"type":"header","format":1,"source":"have"}',
    '{"type":"thing","id":"dune-book","kind":"work","name":"Dune","data":{"medium":"book","creators":["Frank Herbert"]}}',
    '{"type":"thing","id":"dune-film","kind":"work","name":"Dune","data":{"medium":"movie"}}',
    '{"type":"thing","id":"sam","kind":"person","name":"Sam Rivera","aliases":["Sam"]}',
    '{"type":"thing","id":"raw","kind":"work","name":"Medium Raw","data":{"medium":"book"}}',
    '{"type":"entry","id":"read-raw","date":"2026-12-20","title":"Finished it","links":[{"thing":"raw","role":"read","detail":{"progress":"finished"}}]}',
  ].join("\n");
  const file = (source: string) =>
    [
      `{"type":"header","format":1,"source":"${source}"}`,
      '{"type":"thing","id":"b1","kind":"work","name":"Dune","data":{"medium":"book","creators":["Herbert, Frank"]}}',
      '{"type":"thing","id":"b2","kind":"work","name":"Dune","data":{"medium":"game"}}',
      '{"type":"thing","id":"p1","kind":"person","name":"Sam"}',
      '{"type":"thing","id":"b3","kind":"work","name":"Medium Raw","data":{"medium":"book"}}',
      '{"type":"entry","id":"r3","date":"2026-12-20","title":"Read Medium Raw","links":[{"thing":"b3","role":"read"}]}',
      '{"type":"entry","id":"r4","date":"2026-12-21","title":"Read Medium Raw","links":[{"thing":"b3","role":"read"}]}',
    ].join("\n");
  const idOf = async (name: string, medium?: string) => {
    const rows = await t.db.select().from(things).where(eq(things.ownerId, mine));
    return rows.find((thing) => thing.name === name && (!medium || thing.data.medium === medium))?.id as string;
  };

  beforeAll(async () => {
    mine = (await createUser(t.db, { email: "names@example.com", name: "Names" })).id;
    expect((await importText(t.db, mine, HAVE)).ok).toBe(true);
  });

  it("come with what they most likely are, and a look counts that", async () => {
    const report = await importText(t.db, mine, file("asks"), { dryRun: true });
    expect(report.candidates.map(({ id, likely, decided, existing }) => ({ id, likely, decided, existing: existing.map(({ name, hint }) => `${name}, ${hint}`) }))).toEqual([
      { id: "b1", likely: await idOf("Dune", "book"), decided: null, existing: ["Dune, book", "Dune, movie"].sort() },
      { id: "b2", likely: "new", decided: null, existing: ["Dune, book", "Dune, movie"].sort() },
      { id: "p1", likely: null, decided: null, existing: ["Sam Rivera, null"] },
      { id: "b3", likely: await idOf("Medium Raw"), decided: null, existing: ["Medium Raw, book"] },
    ].map((one) => ({ ...one, existing: expect.arrayContaining(one.existing) as string[] })));
    expect(report).toMatchObject({ ok: true, matched: { things: 2 }, inserted: { things: 2, entries: 1 }, skipped: { entries: 1 } });
  });

  it("hold the import back until you said it about each", async () => {
    const report = await importText(t.db, mine, file("asks"), { decisions: { b1: await idOf("Dune", "book"), b2: "new", p1: "new" } });
    expect(report).toMatchObject({ ok: false, errors: [], batchId: null });
    expect(report.candidates.map(({ decided }) => decided)).toEqual([await idOf("Dune", "book"), "new", "new", null]);
    const wrong = await importText(t.db, mine, file("asks"), { decisions: { b1: await idOf("Sam Rivera") } });
    expect(wrong.errors[0]?.message).toContain("is not a book, film or show in your log");
    // Somebody or something can be gone from the log by the time you import. Then it is asked again.
    const gone = await importText(t.db, mine, file("asks"), { decisions: { b1: randomUUID(), b2: "new", p1: "new", b3: await idOf("Medium Raw") } });
    expect(gone).toMatchObject({ ok: false, errors: [], batchId: null });
    expect(gone.candidates.map(({ decided }) => decided)).toEqual([null, "new", "new", await idOf("Medium Raw")]);
  });

  it("are not asked about again, and what you wrote down by hand is not doubled", async () => {
    const decisions = { b1: await idOf("Dune", "book"), b2: "new", p1: await idOf("Sam Rivera"), b3: await idOf("Medium Raw") };
    const report = await importText(t.db, mine, file("asks"), { decisions });
    expect(report).toMatchObject({ ok: true, matched: { things: 3 }, inserted: { things: 1, entries: 1 }, skipped: { entries: 1 } });
    expect(await importText(t.db, mine, file("asks"))).toMatchObject({ ok: true, candidates: [], inserted: { things: 0, entries: 0 }, skipped: { things: 4, entries: 2 } });
  });
});

describe("birthdays of people who are in the log already", () => {
  const NOTE = "Birthdays\nDana: May 6, 1988\nTheo - Oct 2";
  let count = 0;
  /** Somebody with these people in their log, who pastes notes the way the page does it, with what it picks beforehand. */
  async function knowing(people: Record<string, string | null>) {
    const me = await person(t, `birthdays-${(count += 1)}@example.com`);
    const ids = new Map(Object.keys(people).map((name) => [name, randomUUID()]));
    await me.entry({
      date: "2026-12-01",
      title: "Dinner with everybody",
      newThings: Object.entries(people).map(([name, birthday]) => ({ id: ids.get(name) ?? "", kind: "person" as const, name, data: birthday ? { birthday } : {} })),
      links: [...ids.values()].map((thingId) => ({ thingId, role: "with" as const, detail: { medium: "in_person" as const } })),
    });
    const file = (note: string) => ({ format: "clio", text: note.startsWith("{") ? note : pastedFile(readPasted(note)) });
    const look = (note: string, said: Record<string, string | undefined> = {}) => me.send<ImportReport>("POST", "/api/imports/look", { ...file(note), decisions: said });
    const bring = async (note: string, batch: string = randomUUID(), said: Record<string, string | undefined> = {}) => {
      const { candidates } = await look(note);
      return me.send<ImportReport>("PUT", `/api/imports/${batch}`, { ...file(note), decisions: { ...Object.fromEntries(candidates.map(({ id, likely }) => [id, likely ?? "new"])), ...said } });
    };
    const everybody = async () => Object.fromEntries((await me.get<ThingDTO[]>("/api/things")).map(({ name, data }) => [name, data.birthday ?? null]));
    const say = (name: string, birthday: string | null) => me.send("PUT", `/api/things/${ids.get(name)}`, { name, data: birthday ? { birthday } : {} });
    return { ...me, ids, look, bring, everybody, say };
  }

  it("are put on their pages, and taken off again with the import", async () => {
    const me = await knowing({ Dana: null, Theo: null });
    const look = await me.look(NOTE);
    expect(look).toMatchObject({ ok: true, matched: { things: 2 }, inserted: { things: 0, birthdays: 2 }, birthdays: [{ name: "Dana", birthday: "1988-05-06" }, { name: "Theo", birthday: "10-02" }], conflicts: [] });
    expect(await me.everybody()).toEqual({ Dana: null, Theo: null });

    const batch = randomUUID();
    expect(await me.bring(NOTE, batch)).toMatchObject({ ok: true, batchId: batch, inserted: { things: 0, birthdays: 2 } });
    expect(await me.everybody()).toEqual({ Dana: "1988-05-06", Theo: "10-02" });
    // Sent again because the answer got lost, and pasted again.
    expect(await me.bring(NOTE, batch)).toMatchObject({ ok: true, batchId: batch, inserted: { birthdays: 2 } });
    expect(await me.look(NOTE)).toMatchObject({ ok: true, inserted: { things: 0, birthdays: 0 }, birthdays: [], conflicts: [], skipped: { things: 2 } });
    expect((await me.get<ImportBatchDTO[]>("/api/imports"))[0]).toMatchObject({ id: batch, inserted: { things: 0, birthdays: 2 } });

    expect(await me.undo(batch)).toMatchObject({ removed: { things: 0, birthdays: 2 }, kept: [], imports: [] });
    expect(await me.everybody()).toEqual({ Dana: null, Theo: null });
    expect(await me.look(NOTE)).toMatchObject({ inserted: { birthdays: 2 } });
  });

  it("stay as they are when there is another one, and that is said", async () => {
    const me = await knowing({ Dana: "1988-05-07", Theo: "10-02" });
    // Two people of one name have birthdays of their own, so the question says which is whose.
    const dana = me.ids.get("Dana");
    expect((await me.look(NOTE)).candidates).toMatchObject([
      { name: "Dana", hint: "May 6, 1988", existing: [{ id: dana, hint: "May 7, 1988" }], likely: "new" },
      { name: "Theo", hint: "October 2", existing: [{ hint: "October 2" }], likely: me.ids.get("Theo") },
    ]);
    const said = { "person:dana": dana };
    const look = await me.look(NOTE, said);
    expect(look).toMatchObject({ inserted: { things: 0, birthdays: 0 }, birthdays: [], matched: { things: 2 } });
    expect(look.conflicts).toEqual([{ line: 2, type: "thing", name: "Dana", inLog: true, changes: [{ what: "Birthday", was: "May 7, 1988", is: "May 6, 1988" }], page: dana }]);
    const batch = randomUUID();
    await me.bring(`${NOTE}\nNell: Jan 3`, batch, said);
    expect(await me.everybody()).toEqual({ Dana: "1988-05-07", Theo: "10-02", Nell: "01-03" });
    expect(await me.undo(batch)).toMatchObject({ removed: { things: 1, birthdays: 0 }, kept: [] });
    expect(await me.everybody()).toEqual({ Dana: "1988-05-07", Theo: "10-02" });
  });

  it("stay when you changed them since, and do not come back when you took them off", async () => {
    const me = await knowing({ Dana: null, Theo: null, Nell: null });
    const [batch, note] = [randomUUID(), `${NOTE}\nNell: Jan 3`];
    await me.bring(note, batch);
    await me.say("Dana", "1988-05-08");
    await me.say("Theo", null);
    expect(await me.look(note)).toMatchObject({ inserted: { birthdays: 0 }, birthdays: [] });
    expect(await me.undo(batch)).toMatchObject({ removed: { birthdays: 1 }, kept: [], imports: [] });
    expect(await me.everybody()).toEqual({ Dana: "1988-05-08", Theo: null, Nell: null });
  });

  it("are filled in for whoever came in from your notes before", async () => {
    const me = await knowing({});
    const [first, second] = [randomUUID(), randomUUID()];
    await me.bring('{"type":"header","format":1,"source":"notes"}\n{"type":"thing","id":"person:dana","kind":"person","name":"Dana"}', first);
    expect(await me.look(NOTE)).toMatchObject({ inserted: { things: 1, birthdays: 1 }, matched: { things: 1 }, skipped: { things: 0 }, birthdays: [{ name: "Dana", birthday: "1988-05-06" }], conflicts: [] });
    await me.bring(NOTE, second);
    expect(await me.everybody()).toEqual({ Dana: "1988-05-06", Theo: "10-02" });
    // Taken back, Dana is as she came in, and goes with the import that brought her.
    expect(await me.undo(second)).toMatchObject({ removed: { things: 1, birthdays: 1 }, kept: [] });
    expect(await me.everybody()).toEqual({ Dana: null });
    expect(await me.undo(first)).toMatchObject({ removed: { things: 1 }, kept: [], imports: [] });
  });

  it("are filled in as well when an import before dropped them without a word", async () => {
    const me = await knowing({ Dana: null });
    const batch = randomUUID();
    await me.bring(NOTE, batch);
    // The way it was up to 2026-12-26: the record was kept, and her page stayed empty.
    await t.db.update(importBatches).set({ counts: sql`${importBatches.counts} - 'birthdays'` }).where(eq(importBatches.id, batch));
    await me.say("Dana", null);
    expect(await me.look(NOTE)).toMatchObject({ inserted: { things: 0, birthdays: 1 }, birthdays: [{ name: "Dana" }] });
    // What it had put on the page of somebody it made itself was taken off by hand.
    await me.send("PUT", `/api/things/${(await me.get<ThingDTO[]>("/api/things")).find(({ name }) => name === "Theo")?.id}`, { name: "Theo", data: {} });
    expect(await me.look(NOTE)).toMatchObject({ birthdays: [{ name: "Dana" }] });
  });

  it("get their year when the day is the same, and lose nothing when the note knows less", async () => {
    const me = await knowing({ "Grandma Jo": "03-14", Dana: "1988-05-06" });
    const note = "Birthdays\nGrandma Jo: March 14, 1941\nDana - May 6";
    expect(await me.look(note)).toMatchObject({ inserted: { things: 0, birthdays: 1 }, birthdays: [{ name: "Grandma Jo", birthday: "1941-03-14" }], conflicts: [] });
    const batch = randomUUID();
    await me.bring(note, batch);
    expect(await me.everybody()).toEqual({ "Grandma Jo": "1941-03-14", Dana: "1988-05-06" });
    expect(await me.undo(batch)).toMatchObject({ removed: { birthdays: 1 } });
    expect(await me.everybody()).toEqual({ "Grandma Jo": "03-14", Dana: "1988-05-06" });
  });

  it("say who is meant, with the year or without it", async () => {
    const me = await knowing({ "Grandma Jo": "03-14", Dana: "1988-05-06", Theo: "1990-10-02", Nell: "01-03" });
    const { candidates } = await me.look("Birthdays\nGrandma Jo: March 14, 1941\nDana - May 6\nTheo: October 2, 1991\nNell: Jan 4");
    // Another year or another day is another person.
    expect(candidates.map(({ name, likely }) => [name, likely])).toEqual([["Grandma Jo", me.ids.get("Grandma Jo")], ["Dana", me.ids.get("Dana")], ["Theo", "new"], ["Nell", "new"]]);
  });

  it("are taken off again when two people became one since", async () => {
    const me = await knowing({ Dana: null, "Dana Smith": null });
    const batch = randomUUID();
    await me.bring("Birthdays\nDana: May 6, 1988", batch, { "person:dana": me.ids.get("Dana") });
    await t.db.transaction((tx) => mergePeople(tx, me.id, me.ids.get("Dana") ?? "", me.ids.get("Dana Smith") ?? ""));
    expect(await me.everybody()).toEqual({ "Dana Smith": "1988-05-06" });
    expect(await me.undo(batch)).toMatchObject({ removed: { birthdays: 1 } });
    expect(await me.everybody()).toEqual({ "Dana Smith": null });
  });
});

describe("somebody an import made, and who turned out to be somebody you had", () => {
  const FILE = [
    { type: "header", format: 1, source: "old-log" },
    { type: "thing", id: "p:odile", kind: "person", name: "Odile" },
    { type: "thing", id: "p:ivo", kind: "person", name: "Ivo" },
    { type: "entry", id: "e:1", date: "2017-04-02", title: "Raked the yard", links: [{ thing: "p:odile", role: "with", detail: { medium: "in_person" } }] },
  ];
  const text = (...more: object[]) => [...FILE, ...more].map((record) => JSON.stringify(record)).join("\n");

  it("is known by the same file, and stays when it is undone", async () => {
    const me = await person(t, "one-of-two@example.com");
    const people = async () => (await me.get<ThingDTO[]>("/api/things")).map(({ name }) => name).sort();
    const mine = randomUUID();
    await me.send("PUT", `/api/entries/${randomUUID()}`, { date: "2017-05-01", title: "Tea", body: null, newThings: [{ id: mine, kind: "person", name: "Odile Moll" }], links: [{ thingId: mine, role: "with", detail: { medium: "in_person" } }], tags: [], noteIds: [], mediaIds: [] });
    const batchId = randomUUID();
    await importText(t.db, me.id, text(), { batchId });
    const made = (await me.get<ThingDTO[]>("/api/things")).find(({ name }) => name === "Odile")?.id ?? "";
    await t.db.transaction((tx) => mergePeople(tx, me.id, made, mine));
    expect(await people()).toEqual(["Ivo", "Odile Moll"]);

    // A longer version of the file brings what is new, about whom it is by now.
    const again = await importText(t.db, me.id, text({ type: "entry", id: "e:2", date: "2017-04-09", title: "Burned the leaves", links: [{ thing: "p:odile", role: "with", detail: { medium: "in_person" } }] }));
    expect(again).toMatchObject({ ok: true, inserted: { things: 0, entries: 1 } });
    expect(await people()).toEqual(["Ivo", "Odile Moll"]);
    expect((await me.get<ThingPageDTO>(`/api/things/${mine}`)).entries.map(({ title }) => title).sort()).toEqual(["Burned the leaves", "Raked the yard", "Tea"]);

    await me.send("DELETE", `/api/imports/${batchId}`);
    expect(await people()).toEqual(["Odile Moll"]);
  });
});

describe("importing from the app", () => {
  let mine: string;
  let cookie: string;
  const send = (method: string, path: string, body?: unknown) =>
    t.app.request(path, { method, headers: { cookie, origin: "https://log.test", "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const BOOKS = goodreadsFile([
    { id: 1, title: "Dune (Dune, #1)", author: "Frank Herbert", read: "2019/05/14", rating: 5, shelves: "favorites" },
    { id: 2, title: "Emma", author: "Jane Austen", rating: 4 },
    { id: 3, title: "Persuasion", author: "Jane Austen", shelf: "to-read", shelves: "to-read, classics" },
  ]);
  const everything = async () => {
    const [mineThings, mineEntries, mineLists] = await Promise.all(["/api/things", "/api/entries", "/api/lists"].map(async (path) => (await (await t.get(path, { cookie })).json()) as { name?: string; title?: string }[]));
    return { things: mineThings?.map(({ name }) => name), entries: mineEntries?.map(({ title }) => title), lists: mineLists?.map(({ name }) => name) };
  };

  beforeAll(async () => {
    mine = (await createUser(t.db, { email: "app@example.com", name: "App" })).id;
    cookie = await t.login("app@example.com");
    await importText(t.db, mine, '{"type":"header","format":1,"source":"mine"}\n{"type":"thing","id":"d","kind":"work","name":"Dune","data":{"medium":"movie"}}\n{"type":"list","id":"l","name":"To read","ticksOff":true}');
  });

  it("looks first, goes in once, and can be sent again", async () => {
    const before = await everything();
    const look = (await (await send("POST", "/api/imports/look", { format: "goodreads", filename: "library.csv", text: BOOKS })).json()) as ImportReport;
    expect(look).toMatchObject({
      ok: true,
      dryRun: true,
      batchId: null,
      source: "goodreads",
      inserted: { things: 3, entries: 2, lists: 1, items: 2 },
      kinds: [{ kind: "work", medium: "book", count: 3 }],
      entries: { dated: { first: "2019-05-14", last: "2019-05-14" }, undated: 1, latest: [{ date: "2019-05-14", title: "Read Dune" }, { date: "unknown", title: "Read Emma" }] },
      candidates: [{ id: "book:1", likely: "new" }],
    });
    expect(look.lists).toEqual([
      { name: "Favorite books", made: true, tag: null, added: 1, there: 0, gone: 0 },
      { name: "To read", made: false, tag: null, added: 1, there: 0, gone: 0 },
    ]);
    expect(await everything()).toEqual(before);

    const id = "11111111-1111-4111-8111-111111111111";
    const body = { format: "goodreads", filename: "library.csv", text: BOOKS, decisions: { "book:1": "new" } };
    const done = (await (await send("PUT", `/api/imports/${id}`, body)).json()) as ImportReport;
    expect(done).toMatchObject({ ok: true, dryRun: false, batchId: id, inserted: { things: 3, entries: 2, lists: 1, items: 2 } });
    const again = (await (await send("PUT", `/api/imports/${id}`, body)).json()) as ImportReport;
    expect(again).toMatchObject({ ok: true, batchId: id, inserted: { things: 3, entries: 2, lists: 1, items: 2 } });
    expect(await everything()).toEqual({ things: ["Dune", "Dune", "Emma", "Persuasion"], entries: ["Read Dune", "Read Emma"], lists: ["Favorite books", "To read"] });
    const [latest] = (await (await send("GET", "/api/imports")).json()) as ImportBatchDTO[];
    expect(latest).toMatchObject({ id, source: "goodreads", filename: "library.csv", inserted: { things: 3 }, undoneAt: null });
  });

  it("is undone without a trace, and can come in again", async () => {
    const [latest] = (await (await send("GET", "/api/imports")).json()) as ImportBatchDTO[];
    const undone = (await (await send("DELETE", `/api/imports/${latest?.id}`)).json()) as ImportUndoneDTO;
    // The shelf "classics" had become a tag.
    expect(undone).toMatchObject({ removed: { things: 3, entries: 2, lists: 1, items: 2, tags: 1 }, kept: [] });
    expect(undone.imports.map(({ source }) => source)).toEqual(["mine"]);
    expect(await everything()).toEqual({ things: ["Dune"], entries: [], lists: ["To read"] });
    const left = await t.db.execute<{ n: number }>(sql`select count(*)::int as n from taggings where target_id not in (select id from things union select id from entries)`);
    expect(left.rows[0]?.n).toBe(0);
    expect((await send("DELETE", `/api/imports/${latest?.id}`)).status).toBe(404);

    const again = (await (await send("PUT", "/api/imports/22222222-2222-4222-8222-222222222222", { format: "goodreads", text: BOOKS, decisions: { "book:1": "new" } })).json()) as ImportReport;
    expect(again).toMatchObject({ ok: true, inserted: { things: 3, entries: 2, lists: 1, items: 2 } });
  });

  it("leaves what you changed or used since when it is undone, and says so", async () => {
    const mineThings = (await (await t.get("/api/things", { cookie })).json()) as ThingDTO[];
    const emma = mineThings.find(({ name }) => name === "Emma")?.id;
    const [entry] = (await (await t.get("/api/entries", { cookie })).json()) as EntryDTO[];
    // Dune's entry gets other words, and Emma is read again in an entry of its own.
    await send("PUT", `/api/entries/${entry?.id}`, { date: entry?.date, title: "Read Dune on the beach", links: entry?.links.map(({ role, detail, thing }) => ({ role, detail, thingId: thing.id })) });
    await send("PUT", "/api/entries/33333333-3333-4333-8333-333333333333", { date: "2026-12-22", title: "Emma again", links: [{ role: "read", thingId: emma, detail: {} }] });

    const undone = (await (await send("DELETE", "/api/imports/22222222-2222-4222-8222-222222222222")).json()) as ImportUndoneDTO;
    expect(undone.removed).toEqual({ things: 1, entries: 1, lists: 1, items: 2, days: 0, tags: 1, birthdays: 0 });
    expect(undone.kept.map(({ type, name }) => `${type} ${name}`)).toEqual(["entry Read Dune on the beach", "thing Dune", "thing Emma"]);
    expect(undone.imports[0]).toMatchObject({ source: "goodreads" });
    expect(undone.imports[0]?.undoneAt).not.toBeNull();
    expect(await everything()).toEqual({ things: ["Dune", "Dune", "Emma"], entries: ["Emma again", "Read Dune on the beach"], lists: ["To read"] });

    // What stayed is not doubled when the file comes in once more. That Emma was read, sometime, the log knows by now.
    const again = (await (await send("PUT", "/api/imports/44444444-4444-4444-8444-444444444444", { format: "goodreads", text: BOOKS })).json()) as ImportReport;
    expect(again).toMatchObject({ ok: true, candidates: [], inserted: { things: 1, entries: 0, lists: 1, items: 2 }, skipped: { things: 2, entries: 2 } });
  });

  it("can be undone once more only when something of it is free by now, and says the same when it is asked twice", async () => {
    const me = await person(t, "twice@example.com");
    const batch = randomUUID();
    await me.send("PUT", `/api/imports/${batch}`, { format: "goodreads", text: BOOKS });
    const called = async (path: string, name: string) => (await me.get<(ThingDTO & EntryDTO)[]>(path)).find((one) => (one.name ?? one.title) === name)?.id ?? "";
    const [dune, emma, read] = [await called("/api/things", "Dune"), await called("/api/things", "Emma"), await called("/api/entries", "Read Dune")];
    await me.entry({ date: "2019-05-14", title: "Read Dune on the beach", links: [{ role: "read", thingId: dune }] }, read);
    const again = await me.entry({ date: "2026-12-22", title: "Emma again", links: [{ role: "read", thingId: emma }] });
    const says = ({ removed, kept, imports }: ImportUndoneDTO) => ({ removed, kept: kept.map(({ name }) => name), canUndo: imports.map(({ canUndo }) => canUndo) });
    const nothing = { things: 0, entries: 0, lists: 0, items: 0, days: 0, tags: 0, birthdays: 0 };
    expect((await me.get<ImportBatchDTO[]>("/api/imports")).map(({ canUndo }) => canUndo)).toEqual([true]);

    const first = await me.undo(batch);
    expect(says(first)).toEqual({ removed: { ...nothing, things: 1, entries: 1, lists: 2, items: 2, tags: 1 }, kept: ["Read Dune on the beach", "Dune", "Emma"], canUndo: [false] });
    // Its answer got lost on the way, so the page asks once more.
    expect(await me.undo(batch)).toEqual(first);

    // What it had to leave because you used it is free once you do not.
    await me.send("DELETE", `/api/entries/${again.id}`);
    expect((await me.get<ImportBatchDTO[]>("/api/imports")).map(({ canUndo }) => canUndo)).toEqual([true]);
    const rest = await me.undo(batch);
    expect(says(rest)).toEqual({ removed: { ...nothing, things: 1 }, kept: ["Read Dune on the beach", "Dune"], canUndo: [false] });
    expect(await me.undo(batch)).toEqual(rest);

    // The last of it you delete yourself. Then only the import is left to be forgotten, and the file comes in as if it had never been there.
    await me.send("DELETE", `/api/entries/${read}`);
    await me.send("DELETE", `/api/things/${dune}`);
    expect((await me.get<ImportBatchDTO[]>("/api/imports")).map(({ canUndo }) => canUndo)).toEqual([true]);
    expect(says(await me.undo(batch))).toEqual({ removed: nothing, kept: [], canUndo: [] });
    expect(await me.send<ImportReport>("POST", "/api/imports/look", { format: "goodreads", text: BOOKS })).toMatchObject({ inserted: { things: 3, entries: 2 }, skipped: nothing });
  });

  it("says of what stayed what it is, when it has no title", async () => {
    const me = await person(t, "wordless@example.com");
    const mine = await me.list({ name: "To read", ticksOff: true });
    const lines = [
      { type: "header", format: 1, source: "mine" },
      { type: "thing", id: "chicago", kind: "place", name: "Chicago" },
      { type: "thing", id: "dana", kind: "person", name: "Dana" },
      { type: "thing", id: "theo", kind: "person", name: "Theo" },
      { type: "thing", id: "kasama", kind: "place", name: "Kasama" },
      { type: "entry", id: "who", date: "2018-09-13", links: [{ role: "at", thing: "chicago" }, ...["dana", "theo"].map((thing) => ({ role: "with", thing, detail: { medium: "in_person" } }))] },
      { type: "entry", id: "words", date: "2018-09", body: "The long way around the lake,\nand then back again before it got dark and cold and late." },
      { type: "entry", id: "none", date: "2017" },
      { type: "entry", id: "undated", date: "unknown", links: [{ role: "at", thing: "kasama" }] },
      { type: "list", id: "mine", name: "To read", ticksOff: true, items: [{ line: "Whatever Dana said" }] },
    ];
    const { batchId } = await me.bring(lines.map((line) => JSON.stringify(line)).join("\n"));
    // Something is done with each of them since.
    await t.db.execute(sql`update entries set updated_at = now() + interval '1 second' where owner_id = ${me.id}`);
    const line = (await me.get<ListPageDTO>(`/api/lists/${mine.id}`)).items.find((item) => item.line)?.id ?? "";
    await me.change(mine, line, { done: { date: "2026-12-24" } });

    const { removed, kept } = await me.undo(batchId ?? "");
    expect(removed).toMatchObject({ entries: 0, items: 0 });
    expect(kept.filter(({ type }) => type === "entry" || type === "item").map(({ type, name, date }) => [type, name, date])).toEqual([
      ["item", "Whatever Dana said on “To read”", undefined],
      ["entry", "Chicago, with Dana and Theo", "2018-09-13"],
      ["entry", "The long way around the lake, and then back again before it…", "2018-09"],
      ["entry", "An entry without words", "2017"],
      ["entry", "Kasama", undefined],
    ]);
  });

  it("knows what you moved to another list, and leaves it there", async () => {
    const reader = await person(t, "reader@example.com");
    const bring = (text: string) => reader.send<ImportReport>("PUT", `/api/imports/${randomUUID()}`, { format: "goodreads", text });
    const on = async (name: string) => {
      const list = (await reader.get<ListDTO[]>("/api/lists")).find((one) => one.name === name);
      return list && (await reader.get<ListPageDTO>(`/api/lists/${list.id}`));
    };
    const names = async (name: string) => (await on(name))?.items.map(({ thing }) => thing.name).sort();
    const library = (shelfOfDune: string) =>
      goodreadsFile([{ id: 1, title: "Dune", shelf: shelfOfDune }, { id: 2, title: "Emma", shelf: "to-read" }, { id: 3, title: "Persuasion", shelf: "to-read" }, { id: 4, title: "Babel", shelf: "currently-reading" }]);

    const first = await bring(library("to-read"));
    const read = await reader.list({ name: "Read" });
    const [wish, now] = [await on("To read"), await on("Reading now")] as [ListPageDTO, ListPageDTO];
    await reader.move(wish, "Dune", now);
    // Emma is there already, so the two become one.
    await reader.put(read, { thingId: wish.items.find(({ thing }) => thing.name === "Emma")?.thing.id ?? "" });
    await reader.move(wish, "Emma", read);

    // Goodreads may have heard of it by now, or not.
    for (const shelf of ["to-read", "currently-reading"]) {
      expect(await bring(library(shelf))).toMatchObject({ ok: true, conflicts: [], inserted: { things: 0, lists: 0, items: 0 } });
      expect([await names("To read"), await names("Reading now"), await names("Read")]).toEqual([["Persuasion"], ["Babel", "Dune"], ["Emma"]]);
    }

    // Undone, it takes along what nobody touched, and only that. Then the file knows the rest again.
    const { removed } = await reader.undo(first.batchId ?? "");
    expect(removed).toMatchObject({ items: 2, lists: 1 });
    expect([await names("To read"), await names("Reading now"), await names("Read")]).toEqual([undefined, ["Dune"], ["Emma"]]);
    expect(await bring(library("to-read"))).toMatchObject({ ok: true, inserted: { lists: 1, items: 2 } });
    expect([await names("To read"), await names("Reading now"), await names("Read")]).toEqual([["Persuasion"], ["Babel", "Dune"], ["Emma"]]);
  });

  it("takes a pasted note: goes in, is known again, and comes out again", async () => {
    const NOTE = `Books to read
- Middlemarch by George Eliot (rec by Priya)
- [x] Circe - Madeline Miller, May 2023, loved it
- [x] Dune

Best ramen
1. Kasama, Chicago
2. Ramen Tatsu-Ya`;
    const file = (note: string) => ({ format: "clio", filename: "Books to read, Best ramen", text: pastedFile(readPasted(note)) });
    const before = await everything();
    const look = (await (await send("POST", "/api/imports/look", file(NOTE))).json()) as ImportReport;
    expect(look).toMatchObject({ ok: true, source: "notes", inserted: { things: 5, entries: 1, lists: 2, items: 3 }, skipped: { entries: 1 } });
    // There is a film and a book of that name in the log already, and the book is the likely one.
    const [dune] = look.candidates;
    expect(look.candidates).toHaveLength(1);
    expect(dune?.existing.map(({ hint }) => hint).sort()).toEqual(["book", "movie"]);
    expect(dune?.existing.find((one) => one.id === dune.likely)?.hint).toBe("book");
    expect(look.entries?.latest).toEqual([{ date: "2023-05", title: "Read Circe" }]);
    expect(look.lists.map(({ name, made, added }) => ({ name, made, added }))).toEqual([
      { name: "Books to read", made: true, added: 1 },
      { name: "Best ramen", made: true, added: 2 },
    ]);
    expect(await everything()).toEqual(before);

    const id = "55555555-5555-4555-8555-555555555555";
    expect(await (await send("PUT", `/api/imports/${id}`, file(NOTE))).json()).toMatchObject({ ok: false, batchId: null });
    expect(await (await send("PUT", `/api/imports/${id}`, { ...file(NOTE), decisions: { "book:dune": dune?.likely } })).json()).toMatchObject({ ok: true, batchId: id });
    const priya = ((await (await t.get("/api/things", { cookie })).json()) as ThingDTO[]).find(({ name }) => name === "Priya");
    expect(priya?.kind).toBe("person");

    // The same note later, with one more line on it: only that line is new.
    const more = (await (await send("POST", "/api/imports/look", file(NOTE.replace("\n\nBest", "\n- The Overstory\n\nBest")))).json()) as ImportReport;
    expect(more).toMatchObject({ ok: true, inserted: { things: 1, entries: 0, lists: 0, items: 1 }, conflicts: [] });

    const undone = (await (await send("DELETE", `/api/imports/${id}`)).json()) as ImportUndoneDTO;
    expect(undone.kept).toEqual([]);
    expect(await everything()).toEqual(before);
  });

  it("is refused in plain words when the file is not one of these", async () => {
    const said = async (body: unknown) => ((await (await send("POST", "/api/imports/look", body)).json()) as { error: string }).error;
    expect(await said({ format: "goodreads", text: "" })).toContain("That file cannot be read");
    expect(await said({ format: "goodreads", text: "a\u0000b" })).toContain("does not look like a text file");
    expect(await said({ format: "excel", text: "x" })).toContain("That file cannot be read");
    const report = (await (await send("POST", "/api/imports/look", { format: "goodreads", text: "a,b\n1,2" })).json()) as ImportReport;
    expect(report).toMatchObject({ ok: false, errors: [{ line: 1, message: expect.stringContaining("not a Goodreads library export") as string }] });
  });

  it("belongs to who did it", async () => {
    const other = await t.login(OTHER);
    expect(await (await t.get("/api/imports", { cookie: other })).json()).not.toContainEqual(expect.objectContaining({ source: "goodreads" }));
    const headers = { cookie: other, origin: "https://log.test", "content-type": "application/json" };
    expect((await t.app.request("/api/imports/44444444-4444-4444-8444-444444444444", { method: "DELETE", headers })).status).toBe(404);
    const taken = await t.app.request("/api/imports/44444444-4444-4444-8444-444444444444", { method: "PUT", headers, body: JSON.stringify({ format: "goodreads", text: BOOKS }) });
    expect(await taken.json()).toMatchObject({ ok: false, inserted: { things: 0 } });
    expect((await t.get("/api/imports")).status).toBe(401);
  });
});
