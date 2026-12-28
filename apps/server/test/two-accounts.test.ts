import { createHash, randomUUID } from "node:crypto";
import {
  type ConnectionsDTO,
  type DayDTO,
  type DayEventsDTO,
  type EntryDTO,
  firstChoices,
  type ListPageDTO,
  type NoteUploadResult,
  type QuestionQueueDTO,
  type ShareDTO,
  type ShareLookDTO,
  type TagPageDTO,
  textInZip,
  type TripDTO,
  versionOf,
} from "@forget-me-not/schema";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { collectLog, linesOf } from "../src/export/log.ts";
import { importText } from "../src/import/load.ts";
import { findUserByEmail } from "../src/users.ts";
import { calendar, event, startFakeCalendar } from "./fake-calendar.ts";
import { startFakeImmich } from "./fake-immich.ts";
import { BASE_URL } from "./helpers.ts";
import { assistant, at, cookie, ctx, day, form, get, known, lined, other, ownerId, send, settings, write } from "./note-bench.ts";

/**
 * Every query takes the owner's id. Somebody with an account of their own tries
 * every address there is with the ids of somebody else's things. Nothing of that
 * log may come back, and nothing in it may change. A new address needs its line
 * in `tries`, and the test says so when it has none.
 */

const immich = await startFakeImmich();
const service = await startFakeCalendar();
Object.assign(settings, { IMMICH_URL: immich.url, SHARE_URL: "https://share.log.test", CALENDAR_LOCAL_HOSTS: service.host });
service.state.pages = {
  "/hers/basic.ics": calendar("Quillfeather calendar", event("dinner", "DTSTART:20260501T000000Z\nDTEND:20260501T020000Z\nSUMMARY:Quillfeather dinner")),
  "/theirs/basic.ics": calendar("Theirs", event("lunch", "DTSTART:20260501T170000Z\nDTEND:20260501T180000Z\nSUMMARY:Lunch with Mirela")),
};
afterAll(async () => {
  await immich.close();
  await service.close();
});

/** What is in everything of hers, and in nothing of theirs. */
const HERS = /Quillfeather|quilltag|Whitfield|Okafor|Reyes|Joe's Diner|Duluth|1999-09-0\d/g;
/** What somebody wrote themselves may be said again. */
const strange = (text: string, sent: string) => [...text.matchAll(HERS)].find(([word]) => !sent.toLowerCase().includes(word.toLowerCase()));
/** All that a model was asked since the last request. */
const toModel: string[] = [];
const DATE = "2026-05-01";
const TODAY = new Date().toISOString().slice(0, 10);
const NEW = () => randomUUID();
const PHOTO = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const file = (clientId: string, kind: "photo" | "audio") => ({ clientId, kind, mimeType: kind === "photo" ? "image/jpeg" : "audio/mp4", byteSize: PHOTO.length, sha256: createHash("sha256").update(PHOTO).digest("hex") });

/** What is kept the way it was sent. An id of somebody else's does nothing there: it is looked up among one's own things only. */
const KEPT_AS_SENT = /"(?:leave_out|not_by)": \[[^\]]*\]|"(?:name|answer)": "[^"]*"|"client_id": "[^"]+"/g;
/** Hers. */
const h = {
  person: NEW(), place: NEW(), dish: NEW(), work: NEW(), entry: NEW(), older: NEW(), detail: NEW(),
  list: NEW(), item: NEW(), line: NEW(), ranked: NEW(), first: NEW(), second: NEW(),
  noteClient: NEW(), photoClient: NEW(), soundClient: NEW(), note: "", photo: "", sound: "", entryOfNote: "",
  question: "", choice: "", birthday: "", leftOut: "", group: NEW(), face: NEW(), inImmich: "", alone: "", share: NEW(), batch: NEW(), calendar: "", filled: NEW(), giftShare: NEW(),
};
/** Theirs. */
const t = { person: NEW(), place: NEW(), nobody: NEW(), entry: NEW(), list: NEW(), item: NEW(), other: NEW(), ranked: NEW(), rankedItem: NEW(), note: "", entryOfNote: "", question: "", chosen: "", choice: "", typed: "", group: NEW(), detail: NEW(), batch: NEW(), calendar: "", id: "" };

/** What she imported. Somebody else may have the very same file. */
const HER_FILE = [
  { type: "header", format: 1, source: "sample" },
  { type: "thing", id: "p:21", kind: "person", name: "Imported Quillfeather" },
  { type: "entry", id: "e:21", date: "2015-05-05", title: "An imported Quillfeather day", links: [{ thing: "p:21", role: "with", detail: { medium: "in_person" } }] },
  { type: "entry", id: "e:22", date: "2015-05-05", title: "Another imported Quillfeather day" },
].map((record) => JSON.stringify(record)).join("\n");

/** Everything there is in the database, apart from who is logged in. One line for each row. */
async function everything(): Promise<Map<string, number>> {
  const { rows: tables } = await ctx.pool.query<{ name: string }>("select quote_ident(table_name) as name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' and table_name not in ('session', 'verification', 'user', 'account')");
  const lines = new Map<string, number>();
  for (const { name } of tables) {
    const { rows } = await ctx.pool.query<{ row: string }>(`select to_jsonb(it)::text as row from ${name} as it`);
    for (const { row } of rows) lines.set(`${name} ${row}`, (lines.get(`${name} ${row}`) ?? 0) + 1);
  }
  return lines;
}
const hersIn = (all: Map<string, number>) => new Map([...all].filter(([row]) => row.includes(ownerId) || hersIds.some((id) => row.includes(id))));
/** The ids of all that is hers, none of which anybody can guess. */
let hersIds: string[] = [];

beforeAll(async () => {
  t.id = (await findUserByEmail(ctx.db, "other@example.com"))?.id ?? "";
  // Both have the same photos, as two who share an account there do.
  h.inImmich = immich.add(`${DATE}T12:00:00`, { people: [{ id: h.face, name: "Mirela" }] }).id;
  h.alone = immich.add("2016-03-03T12:00:00").id;
  // The bench answers no questions about the log.
  const { extract } = assistant;
  assistant.extract = async (request) => {
    toModel.push(`${request.instructions}\n${request.text}`);
    return request.shape === "question" ? { value: { want: "last", show: "entries", did: "anything", names: [], workMedium: null, reaction: null, progress: null, from: null, to: null, words: [] }, model: null, usage: null } : extract(request);
  };

  // -- hers --
  // Trips that nobody was asked about yet, a holiday of last year, and a day that was told as a whole.
  await importText(ctx.db, ownerId, inDuluth());
  await send("PUT", `/api/entries/${NEW()}`, { date: "2025-07-04", title: "Quillfeather fireworks" }, 201);
  await ctx.pool.query("insert into days (owner_id, day, journal) values ($1, '2026-05-06', 'The secret of the Quillfeather family'), ($1, '1999-09-07', 'Quillfeather')", [ownerId]);
  await send("PUT", `/api/entries/${NEW()}`, { date: "1999-09-08", title: "Quillfeather was here" }, 201);
  await send("PUT", `/api/notes/${NEW()}`, { capturedAt: "1999-09-09T15:00:00Z", timezone: "UTC", text: "Quillfeather called" }, 201);
  await ctx.pool.query("update days set created_at = day where owner_id = $1 and day < '2000-01-01'", [ownerId]);
  await ctx.pool.query("update entries set created_at = day, updated_at = day where owner_id = $1 and day = '1999-09-08'", [ownerId]);
  await send("PUT", "/api/tags/quilltag", { about: "Quillfeather things", details: [{ id: h.detail, name: "Quillfeather who", kind: "person" }] });
  await send("PUT", `/api/entries/${h.entry}`, {
    date: DATE,
    title: "Quillfeather lunch",
    body: "Quillfeather told me a secret",
    tags: ["quilltag", "gift"],
    photos: [{ id: h.inImmich, kind: "photo", takenAt: `${DATE}T12:00:00Z`, latitude: null, longitude: null }],
    newThings: [
      { id: h.person, kind: "person", name: "Mirela Quillfeather", data: { birthday: "05-20" } },
      { id: h.place, kind: "place", name: "Quillfeather Cafe", data: { latitude: 41.9, longitude: -87.6 } },
      { id: h.dish, kind: "dish", name: "Quillfeather pie", placeId: h.place },
      { id: h.work, kind: "work", name: "The Quillfeather Book", data: { medium: "book", cover: "openlibrary:4242" }, catalog: { source: "openlibrary", id: "OL4242W" } },
    ],
    links: [
      { thingId: h.person, role: "with", detail: { medium: "in_person" } },
      { thingId: h.place, role: "at" },
      { thingId: h.dish, role: "ate" },
      { thingId: h.work, role: "read", detail: { progress: "finished" } },
    ],
    tagValues: [{ tag: "quilltag", detail: "Quillfeather who", thingId: h.person }, { tag: "gift", detail: "What it is", words: "Quillfeather teapot" }],
  }, 201);
  await send("PUT", "/api/tags/gift", { about: "Quillfeather presents" });
  await send("PUT", `/api/entries/${h.older}`, { date: "2020-02-02", title: "An older Quillfeather day", photos: [{ id: h.alone, kind: "photo", takenAt: "2016-03-03T12:00:00Z", latitude: null, longitude: null }] }, 201);
  lined.tags.set("An older Quillfeather day", ["quilltag"]);
  await send("PUT", "/api/tags/quilltag", { about: "All about Quillfeather", details: [{ id: h.detail, name: "Quillfeather who", kind: "person" }] });
  await ctx.settled();

  await send("PUT", `/api/lists/${h.list}`, { name: "Errands", description: "Quillfeather says", ticksOff: true, suggests: { kind: "work", tag: "gift" } });
  await send("PUT", `/api/lists/${h.list}/items/${h.item}`, { thingId: h.work, suggestedBy: h.person, note: "Quillfeather says so" });
  await send("PUT", `/api/lists/${h.list}/items/${h.line}`, { line: "Quillfeather milk for Kofi" });
  await send("PUT", `/api/lists/${h.filled}`, { name: "Quillfeather gifts", tag: "gift" });
  await send("PUT", `/api/lists/${h.ranked}`, { name: "Quillfeather ranks", ranked: true, suggests: { kind: "place", category: "restaurant" } });
  await send("PUT", `/api/lists/${h.ranked}/items/${h.first}`, { thingId: h.place });
  await send("PUT", `/api/lists/${h.ranked}/items/${h.second}`, { thingId: known["Joe's Diner"] });

  // Something that may be ticked off, and a place on a ranking that is only a guess.
  await send("PUT", `/api/entries/${NEW()}`, { date: DATE, title: "Quillfeather finished it", links: [{ thingId: h.work, role: "read", detail: { progress: "finished" } }] }, 201);
  await ctx.pool.query("update list_items set provisional = true, placed_at = now() - interval '2 days' where list_id = $1", [h.ranked]);
  // A place that Google knows, too.
  await ctx.pool.query("insert into thing_ids (thing_id, source, external_id) values ($1, 'google_place', 'google-cafe')", [h.place]);

  const sent = await send<NoteUploadResult>("PUT", `/api/notes/${h.noteClient}`, { capturedAt: `${DATE}T15:00:00Z`, timezone: "UTC", text: "Quillfeather came by", attachments: [file(h.photoClient, "photo"), file(h.soundClient, "audio")] }, 201);
  h.note = sent.note.id;
  for (const id of [h.photoClient, h.soundClient]) await ctx.app.request(`/api/media/${id}`, { method: "PUT", headers: { origin: BASE_URL, cookie, "content-type": "application/octet-stream" }, body: PHOTO });
  for (const { id, kind } of (await day(DATE)).notes[0]?.media ?? []) h[kind === "audio" ? "sound" : "photo"] = id;
  await ctx.pool.query("update media set transcript_state = 'failed', transcript = 'Quillfeather spoke', transcript_error = 'broken' where id = $1", [h.sound]);
  await ctx.settled();
  h.entryOfNote = (await day(DATE)).entries.find(({ sources }) => sources.notes.some(({ id }) => id === h.note))?.id ?? "";
  await send("POST", "/api/tags/gift/entries", { entries: [h.entryOfNote], on: true });

  lined.notes.set("Tea with Quillfeather", [form("", { people: ["Quillfeather"], how: "in_person" })]);
  lined.named.set("Tea with Quillfeather", { people: ["Quillfeather"] });
  await write("2026-05-03", "Tea with Quillfeather");
  const [question] = (await day("2026-05-03")).asked;
  h.question = question?.id ?? "";
  h.choice = question?.choices[0]?.value ?? "";
  // One she is asked about as well, and one she has answered.
  lined.notes.set("Tea with Amara", [form("", { people: ["Amara"], how: "in_person" })]);
  lined.named.set("Tea with Amara", { people: ["Amara"] });
  await write("2026-05-03", "Tea with Amara and a Quillfeather");
  lined.notes.set("Walk with Sam", [form("Walk", { people: ["Sam"], how: "in_person" })]);
  lined.named.set("Walk with Sam", { people: ["Sam"] });
  await write("2026-05-02", "Walk with Sam");
  const which = (await day("2026-05-02")).asked[0];
  if (which) await send("POST", `/api/questions/${which.id}`, { answer: known["Sam Okafor"] });
  lined.notes.set("Swim with Zoe", [form("Swim", { people: ["Zoe"], how: "in_person" })]);
  lined.named.set("Swim with Zoe", { people: ["Zoe"] });
  await write("2026-05-05", "Swim with Zoe");
  const zoe = (await day("2026-05-05")).asked[0];
  h.leftOut = zoe?.id ?? "";
  await send("POST", `/api/questions/${h.leftOut}`, { answer: "nobody" });
  await write("2026-05-04", "Dana Whitfield's birthday is March 14");
  h.birthday = (await day("2026-05-04")).notes.flatMap(({ birthdays }) => birthdays)[0]?.id ?? "";

  await send("PUT", "/api/connections/immich", { key: "stand-in-key" });
  await send("PUT", `/api/photo-people/${h.face}`, { personId: h.person });
  h.calendar = (await send<ConnectionsDTO>("POST", "/api/connections/calendars", { address: `http://${service.host}/hers/basic.ics`, timezone: "UTC" })).calendars[0]?.id ?? "";
  // "Who is this?", still open.
  await ctx.pool.query("insert into asked (owner_id, note_id, entry_id, kind, text, about) values ($1, $2, $3, 'face', 'Is that Mirela Quillfeather?', $4)", [ownerId, h.note, h.entryOfNote, JSON.stringify({ face: { immichId: h.face } })]);

  await send("PUT", `/api/imports/${h.batch}`, { format: "clio", filename: "quillfeather.jsonl", text: HER_FILE });

  for (const [id, of] of [[h.share, { entries: [h.entry, h.entryOfNote] }], [h.giftShare, { tag: "gift" }]] as const) {
    const its = await send<ShareLookDTO>("POST", "/api/shares/look", of);
    const first = firstChoices(its);
    const choices = { ...first, title: "The Quillfeather page", entries: first.entries.map((entry) => ({ ...entry, text: "Quillfeather came along", photos: [] })) };
    await send("PUT", `/api/shares/${id}`, { of, choices, seen: versionOf(choices, its) });
    await ctx.shares.idle();
  }
  // The assistant has nothing left to do for her, and her days are looked through.
  await ctx.settled();
  await ctx.pool.query("update days set looked_around_at = now(), gone_over_at = now() where owner_id = $1", [ownerId]);

  // -- theirs --
  const theirs = <T>(method: string, path: string, body?: unknown, status?: number) => send<T>(method, path, body, status, other);
  await theirs("PUT", `/api/tags/theirs`, { details: [{ id: t.detail, name: "Who", kind: "person" }] });
  await theirs("PUT", `/api/entries/${t.entry}`, { date: DATE, title: "Our own day", tags: ["theirs", "gift"], newThings: [{ id: t.person, kind: "person", name: "Kofi" }, { id: t.place, kind: "place", name: "The pier", data: { category: "restaurant" } }], links: [{ thingId: t.person, role: "mentioned" }, { thingId: t.place, role: "at" }] }, 201);
  await theirs("PUT", `/api/lists/${t.list}`, { name: "Our own list", ticksOff: true });
  await theirs("PUT", `/api/lists/${t.list}/items/${t.item}`, { thingId: t.place });
  await theirs("PUT", `/api/lists/${t.list}/items/${t.other}`, { line: "bread" });
  await theirs("PUT", `/api/lists/${t.ranked}`, { name: "Our own ranks", ranked: true });
  await theirs("PUT", `/api/lists/${t.ranked}/items/${t.rankedItem}`, { thingId: t.place });
  t.note = (await theirs<NoteUploadResult>("PUT", `/api/notes/${NEW()}`, { capturedAt: "2026-05-03T15:00:00Z", timezone: "UTC", text: "Tea with Amara" }, 201)).note.id;
  await ctx.settled();
  const theirDay = await theirs<DayDTO>("GET", "/api/days/2026-05-03");
  [t.question, t.entryOfNote] = [theirDay.asked[0]?.id ?? "", theirDay.entries[0]?.id ?? ""];
  // Two more questions of theirs, one to be answered with a choice and one with an id.
  for (const [date, who, field] of [["2026-05-04", "Omar", "typed"], ["2026-05-08", "Rosa", "chosen"]] as const) {
    lined.notes.set(`Walk with ${who}`, [form("Walk", { people: [who], how: "in_person" })]);
    lined.named.set(`Walk with ${who}`, { people: [who] });
    await theirs("PUT", `/api/notes/${NEW()}`, { capturedAt: `${date}T15:00:00Z`, timezone: "UTC", text: `Walk with ${who}` }, 201);
    await ctx.settled();
    const [its] = (await theirs<DayDTO>("GET", `/api/days/${date}`)).asked;
    t[field] = its?.id ?? "";
    if (field === "chosen") t.choice = its?.choices[0]?.value ?? "";
  }
  await theirs("PUT", `/api/entries/${NEW()}`, { date: "2026-05-06", title: "Met somebody", newThings: [{ id: t.nobody, kind: "person", name: "Kofi Mensah" }], links: [{ thingId: t.nobody, role: "mentioned" }] }, 201);
  await theirs("PUT", "/api/connections/immich", { key: "stand-in-key" });
  // Connecting takes out the groups there were, so these come after it.
  for (const [id, owner, name, photo] of [[h.group, ownerId, "Quillfeather", h.inImmich], [t.group, t.id, "Somebody", h.alone]] as const)
    await ctx.pool.query(
      "insert into photo_groups (id, owner_id, position, day, starts_local, ends_local, set, album, people, photos, lead, photo_ids, shown) values ($1, $2, 0, '2017-01-01', '2017-01-01T10:00:00', '2017-01-01T11:00:00', $3, $3, $4, $6, $5, array[$5]::uuid[], '{\"links\": [], \"tags\": [\"gift\"], \"photos\": []}')",
      [id, owner, `${name} album`, JSON.stringify([{ id: h.face, name }]), photo, JSON.stringify([{ id: photo, kind: "photo", takenAt: "2017-01-01T16:00:00.000Z", latitude: null, longitude: null }])],
    );
  t.calendar = (await theirs<ConnectionsDTO>("POST", "/api/connections/calendars", { address: `http://${service.host}/theirs/basic.ics`, timezone: "UTC" })).calendars[0]?.id ?? "";
  const shared = (await theirs<DayEventsDTO>("GET", `/api/days/${DATE}/events`)).events[0]?.id;
  await ctx.pool.query("insert into entry_events (entry_id, event_id, title) values ($1, $2, 'Quillfeather and them')", [h.entry, shared]);
  await theirs("PUT", `/api/imports/${t.batch}`, { format: "clio", text: [{ type: "header", format: 1, source: "sample" }, { type: "entry", id: "e:1", date: "2015-05-06", title: "A day that came in" }].map((record) => JSON.stringify(record)).join("\n") });
  await ctx.settled();

  const { rows } = await ctx.pool.query<{ id: string }>(
    `select id::text from entries where owner_id = $1 union select id::text from things where owner_id = $1 union select id::text from lists where owner_id = $1
      union select id::text from tags where owner_id = $1 union select id::text from notes where owner_id = $1 union select id::text from media where owner_id = $1
      union select id::text from asked where owner_id = $1 union select id::text from shares where owner_id = $1 union select id::text from import_batches where owner_id = $1
      union select id::text from photo_groups where owner_id = $1 union select id::text from connector_accounts where owner_id = $1
      union select i.id::text from list_items as i join lists as l on l.id = i.list_id where l.owner_id = $1
      union select d.id::text from tag_details as d join tags as g on g.id = d.tag_id where g.owner_id = $1`,
    [ownerId],
  );
  hersIds = rows.map(({ id }) => id);
});

/** The records of an export, and what its files are called. */
const allInZip = async (zip: Blob) => `${await textInZip(zip, "log.jsonl")}\n${Buffer.from(await zip.arrayBuffer()).toString("latin1")}`;

/** Some days in a town, the way years of photos come in. */
function inDuluth(): string {
  const spot = { latitude: 46.7833, longitude: -92.1066 };
  return [
    { type: "header", format: 1, source: "immich" },
    { type: "thing", id: "town", kind: "place", name: "Duluth", data: { category: "city", region: "Minnesota", country: "United States", ...spot } },
    ...["2018-11-03", "2018-11-04", "2018-11-05"].map((date) => ({ type: "entry", id: date, date, links: [{ thing: "town", role: "at" }], photos: [{ id: NEW(), kind: "photo", takenAt: `${date}T15:00:00Z`, ...spot }] })),
  ].map((record) => JSON.stringify(record)).join("\n");
}

/** What is sent, which statuses are right, what the answer has to say, and what another page says once it is done. */
type Try = [method: string, path: string, body: unknown, ...right: (number | RegExp | { then: string; says: RegExp })[]];

/** What was asked so far, as "GET /days". */
const asked = new Set<string>();
/** Nothing of anybody's is behind these, but for the last, which is asked while everything is set up. */
const NOT_TRIED = ["GET /lookup", "GET /lookup/media", "GET /covers/:ref", "GET /days/open", "POST /sessions/:id/answers", "PUT /proposals/:id", "POST /connections/calendars"];

/** Makes one request after the other as the second account, and says of each what is wrong with it. */
function look(start: Map<string, number>) {
  const before = hersIn(start);
  const seen = new Set<string>();
  return async ([method, path, body, ...right]: Try): Promise<string[]> => {
    const wrong: string[] = [];
    asked.add(`${method} ${path.split("?")[0]}`);
    const isBytes = body instanceof Uint8Array;
    const res = await ctx.app.request(`/api${path}`, {
      method,
      headers: { "content-type": isBytes ? "application/octet-stream" : "application/json", origin: BASE_URL, cookie: other },
      ...(body === undefined ? {} : { body: isBytes ? body : JSON.stringify(body) }),
    });
    const text = path === "/export" ? await allInZip(await res.blob()) : await res.text();
    const sent = `${path} ${body === undefined || isBytes ? "" : JSON.stringify(body)}`;
    const what = `${method} ${sent.slice(0, 200)}`;
    if (!right.includes(res.status) || right.some((says) => says instanceof RegExp && !says.test(text))) wrong.push(`${what}\n    answered ${res.status}: ${text.slice(0, 200)}`);
    const found = strange(text, sent);
    if (found) wrong.push(`${what}\n    has something of hers: …${text.slice(Math.max(0, found.index - 80), found.index + 60)}…`);
    const known = hersIds.filter((id) => text.includes(id) && !sent.includes(id));
    if (known.length > 0) wrong.push(`${what}\n    says an id of hers: …${text.slice(Math.max(0, text.indexOf(known[0]!) - 120), text.indexOf(known[0]!) + 50)}…`);
    await ctx.settled();
    await ctx.shares.idle();
    for (const after of right) {
      if (typeof after === "number" || after instanceof RegExp) continue;
      const page = await (await ctx.app.request(`/api${after.then}`, { headers: { cookie: other } })).text();
      if (!after.says.test(page)) wrong.push(`${what}\n    left ${after.then} saying ${page.slice(0, 200)}`);
    }
    for (const told of toModel.splice(0)) {
      const its = strange(told, sent);
      if (its) wrong.push(`${what}\n    sent something of hers to the model: …${told.slice(Math.max(0, its.index - 80), its.index + 60)}…`);
    }
    const now = await everything();
    // Whatever is there since then is theirs, and nothing of hers belongs in it.
    for (const [row] of now) {
      if (start.has(row) || seen.has(row)) continue;
      seen.add(row);
      const its = hersIds.filter((id) => row.replaceAll(KEPT_AS_SENT, "").includes(id));
      if (its.length > 0) wrong.push(`${what}\n    left something of hers with theirs: ${row.slice(0, 60)}… ${row.slice(Math.max(0, row.indexOf(its[0]!) - 60), row.indexOf(its[0]!) + 40)}`);
    }
    const changed = [...before].filter(([row, count]) => (now.get(row) ?? 0) < count).map(([row]) => row);
    if (changed.length > 0) {
      wrong.push(`${what}\n    changed: ${changed.map((row) => row.slice(0, 160)).join("\n             ")}`);
      // Each is told only once.
      for (const row of changed) before.delete(row);
    }
    return wrong;
  };
}

describe("somebody else's log", () => {
  it("is there, with one of everything", () => {
    for (const [name, id] of Object.entries(h)) expect(id, `hers: ${name}`).toMatch(/\S/);
    for (const [name, id] of Object.entries(t)) expect(id, `theirs: ${name}`).toMatch(/\S/);
  });

  it("can be neither read nor changed by its ids, whatever is asked", async () => {
    const link = (thingId: string | undefined, role = "mentioned") => ({ date: DATE, title: "Theirs", links: [{ thingId, role }] });
    const choices = { title: "Theirs now", intro: "", where: true, who: true, entries: [{ id: h.entry, text: "Theirs now", photos: [h.photo, h.inImmich] }], loose: [], inLink: true, days: null };
    const written = { capturedAt: "2026-05-05T15:00:00Z", timezone: "UTC", text: "Ours" };
    const visit = Date.UTC(2024, 4, 1, 15) / 1000;
    const timeline = {
      spots: [{ id: "spot-1", latitude: 41.9, longitude: -87.6, name: null, address: null, as: null }, { id: "google-cafe", latitude: 44.9, longitude: -93.2, name: null, address: null, as: null }],
      visits: [[0, visit, visit + 5400, -300], [1, visit + 86_400, visit + 91_800, -300]],
    };
    const records = [
      { type: "header", format: 1, source: "sample" },
      { type: "thing", id: "p:9", kind: "person", name: "Somebody new" },
      { type: "entry", id: "e:9", date: "2015-05-05", title: "Ours", links: [{ thing: "p:9", role: "with", detail: { medium: "in_person" } }] },
    ].map((record) => JSON.stringify(record)).join("\n");
    // An export of theirs, in which somebody put her ids.
    const theirsAsFile = linesOf((await collectLog(ctx.db, t.id, ctx.env.UPLOADS_DIR)).records)
      .replaceAll(t.entry, h.entry).replaceAll(t.person, h.person).replaceAll(t.list, h.list).replaceAll(t.item, h.item).replaceAll(t.note, h.note);

    // Notes of theirs that name what is in her log, read as well as can be.
    lined.notes.set("Lunch with Mirela", [form("Lunch", { people: ["Mirela"], how: "in_person", place: at("the cafe"), ate: [{ name: "pie", reaction: null }] })]);
    lined.named.set("Lunch with Mirela", { people: ["Mirela"] });
    lined.tags.set("Lunch with Mirela", ["gift"]);
    lined.notes.set("Tea with Dana and Sam", [form("Tea", { people: ["Dana", "Sam"], how: "in_person" })]);
    lined.named.set("Tea with Dana and Sam", { people: ["Dana", "Sam"] });
    lined.notes.set("Swim with Zoe", [form("Swim", { people: ["Zoe"], how: "in_person" })]);
    lined.named.set("Swim with Zoe", { people: ["Zoe"] });
    lined.lists.set("Add milk", [{ name: "milk", list: "Errands", kind: "other" }]);
    const gift = [{ type: "header", format: 1, source: "sample" }, { type: "entry", id: "e:7", date: DATE, title: "Unpacked it all", tags: ["gift"] }].map((record) => JSON.stringify(record)).join("\n");

    /** What is sent, and what may come back. */
    const tries: Try[] = [
      // Without an id: only ever one's own.
      ...["/about", "/me", "/things", "/birthdays", "/holidays?today=2026-07-01", "/entries", "/log", "/log?q=secret", "/log?tag=gift", "/log/all", "/log/all?q=secret", "/log/filters", "/log/on-this-day?date=2027-05-01", "/trips?today=2026-12-24", "/trips?from=2018-01-01&to=2018-12-31&today=2026-12-24", "/tags", "/tags/gift", "/tags/gift/older", "/lists", `/lists/${t.list}`, `/lists/${t.ranked}`, `/things/${t.person}`, `/things/${t.place}`, "/export", "/questions", "/left-out", "/days", `/days/${DATE}`, `/days/${DATE}/photos`, `/days/${DATE}/events`, "/days/2026-05-06", `/days/${TODAY}`, "/notes", "/shares", "/imports", "/imports/photos", "/imports/photos?from=2010", "/photo-groups", "/connections"].map((path): [string, string, unknown, number] => ["GET", path, undefined, 200]),
      ["POST", "/log/ask", { question: "When did I last see Mirela?", today: DATE }, 200],
      ["GET", "/reading", undefined, 200, /"waiting":0/],
      ["GET", "/log/filters", undefined, 200, /"years":\[2026,2015\]/, /"kinds":\{"person":5,"place":1,"dish":0,"work":0\}/],
      ["GET", "/days", undefined, 200, /"date":"2026-05-06","status":"open","notes":0,"waiting":0,"entries":1,"told":false/, /"date":"2026-05-03","status":"open","notes":1,"waiting":0,"entries":1,"told":false/],
      ["GET", "/photo-groups", undefined, 200, /"left":1/],
      ["POST", "/log/ask", { question: "What is on my errands list?", today: DATE }, 200],
      ["POST", "/log/ask", { question: "What gifts did I get?", today: DATE }, 200],
      ["POST", "/shares/photos", { days: [DATE] }, 200],
      ["POST", "/imports/notes/known", { keys: ["a"] }, 200, 400],
      ["POST", "/imports/notes/read", { date: "2015-05-05", text: "Lunch with Mirela at the cafe" }, 200],
      ["POST", "/imports/timeline", { timeline }, 200],
      ["POST", "/imports/photos", {}, 200],
      ["POST", "/photo-groups", {}, 200],
      ["GET", "/tags/quilltag", undefined, 404],
      ["DELETE", "/tags/quilltag", undefined, 404],
      ["GET", "/tags/quilltag/older", undefined, 404],
      ["POST", "/tags/quilltag/older/look", undefined, 404],

      ["GET", `/things/${h.person}`, undefined, 404],
      ["GET", `/things/${h.place}`, undefined, 404],
      ["GET", `/entries?thing=${h.person}`, undefined, 200],
      ["PUT", `/things/${h.person}`, { name: "Theirs now" }, 404],
      ["PUT", `/things/${h.work}/catalog`, { catalog: { source: "openlibrary", id: "OL1W" }, title: "Theirs now", medium: "book", creators: [], year: null, cover: null }, 404],
      ["DELETE", `/things/${h.work}/catalog`, undefined, 404],
      ["DELETE", `/birthdays/${h.birthday}`, undefined, 404],
      ["DELETE", `/left-out/${h.leftOut}`, undefined, 404],
      ["POST", `/things/${h.person}/same-as`, { id: t.person }, 404],
      ["POST", `/things/${t.person}/same-as`, { id: h.person }, 404],
      ["DELETE", `/things/${h.person}`, undefined, 404],

      ["GET", `/entries/${h.entry}`, undefined, 404],
      ["PUT", `/entries/${h.entry}`, { date: DATE, title: "Theirs now" }, 404],
      ["DELETE", `/entries/${h.entry}`, undefined, 404],
      ["POST", `/entries/${h.entryOfNote}/right`, undefined, 404],
      ["POST", `/entries/${h.entryOfNote}/apart`, undefined, 404],
      ["POST", `/entries/${h.entry}/tags/off`, { tag: "quilltag" }, 404],
      ["POST", `/entries/${h.entry}/tags/off`, { tag: "theirs" }, 404],
      ["POST", "/tags/theirs/entries", { entries: [h.entry], on: true }, 404],
      ["POST", "/tags/quilltag/entries", { entries: [h.entry], on: false }, 404],
      ["POST", "/tags/theirs/older", { put: [h.older], leave: [h.entry] }, 200],
      ["POST", "/tags/theirs/older", { back: [h.older, h.entry] }, 200],
      ["POST", "/trips", { answers: [{ from: DATE, to: DATE, tag: "their trip", entries: [h.entry], on: true }] }, 200, 404],
      ["POST", "/trips", { answers: [{ from: DATE, to: DATE, tag: "quilltag", entries: [h.entry], on: false }] }, 200, 404],

      // What both have by the same name: a tag, a list, days.
      ["PUT", `/entries/${t.entry}`, { date: DATE, title: "Our own day", tags: ["theirs", "gift"], links: [{ thingId: t.person, role: "mentioned" }, { thingId: t.place, role: "at" }], tagValues: [{ tag: "gift", detail: "From", thingId: t.person }] }, 200],
      ["PUT", `/lists/${NEW()}`, { name: "Errands" }, 200],
      ["PUT", `/lists/${NEW()}`, { name: "All of them", tag: "gift" }, 200],
      ["PUT", "/tags/gift", { name: "gift", about: "What somebody gave" }, 200],
      ["POST", "/tags/gift/entries", { entries: [t.entryOfNote], on: true }, 200],
      ["POST", `/entries/${t.entryOfNote}/tags/off`, { tag: "gift" }, 200],
      ["PUT", `/imports/${NEW()}`, { format: "clio", text: gift }, 200],
      ["DELETE", "/tags/gift", undefined, 200],
      ["PUT", "/tags/gift", { name: "gift" }, 200],
      ["PUT", "/tags/gift", { name: "present" }, 200],
      ["POST", "/trips", { answers: [{ from: "2018-11-03", to: "2018-11-05", on: true }] }, 200],
      ["POST", "/trips", { answers: [{ from: "2018-11-03", to: "2018-11-05", on: false }] }, 200],
      ["PUT", "/days/2026-05-06", { status: "reviewed" }, 200],
      ["PUT", "/days/2026-05-06/journal", { text: "Our own words about it" }, 200],
      ["POST", "/days/2026-05-06/suggest", {}, 202],
      ["PUT", `/days/${DATE}/photos`, { photos: [h.inImmich], off: true }, 200],
      ["PUT", `/days/${DATE}/photos`, { photos: [h.inImmich], off: false }, 200],

      // Something of hers in an entry of theirs.
      ["PUT", `/entries/${NEW()}`, link(h.person), 400],
      ["PUT", `/entries/${NEW()}`, link(h.place, "at"), 400],
      ["PUT", `/entries/${NEW()}`, { ...link(NEW()), links: [], noteIds: [h.note] }, 400],
      ["PUT", `/entries/${NEW()}`, { ...link(NEW()), links: [], mediaIds: [h.photo] }, 400],
      ["PUT", `/entries/${NEW()}`, { date: DATE, title: "x", newThings: [{ id: h.person, kind: "person", name: "Theirs now" }], links: [{ thingId: h.person, role: "mentioned" }] }, 400, 409],
      ["PUT", `/entries/${NEW()}`, { date: DATE, title: "x", newThings: [{ id: t.list, kind: "dish", name: "Pie", placeId: h.place }], links: [{ thingId: t.list, role: "ate" }] }, 400],
      ["PUT", `/entries/${NEW()}`, { date: DATE, title: "x", tags: ["theirs"], tagValues: [{ tag: "theirs", detail: "Who", thingId: h.person }] }, 400],
      ["PUT", `/entries/${NEW()}`, { date: DATE, title: "x", links: [{ thingId: t.person, role: "mentioned" }], photoPeople: [{ immichId: h.face, personId: h.person }] }, 400],
      ["PUT", "/tags/theirs", { details: [{ id: h.detail, name: "Theirs now", kind: "person" }] }, 400, 409, 404],

      ["GET", `/lists/${h.list}`, undefined, 404],
      ["PUT", `/lists/${h.list}`, { name: "Theirs now" }, 404],
      ["DELETE", `/lists/${h.list}`, undefined, 404],
      ["POST", `/lists/${h.list}/leave-out`, { thingId: t.person }, 404],
      ["POST", `/lists/${t.list}/leave-out`, { thingId: h.person }, 200, 400, 404],
      ["PUT", `/lists/${h.list}/items/${NEW()}`, { line: "Theirs now" }, 404],
      ["PUT", `/lists/${h.list}/items/${h.item}`, { line: "Theirs now" }, 404],
      ["PATCH", `/lists/${h.list}/items/${h.item}`, { note: "Theirs now" }, 404],
      ["DELETE", `/lists/${h.list}/items/${h.item}`, undefined, 404],
      ["PATCH", `/lists/${t.list}/items/${h.item}`, { note: "Theirs now" }, 404],
      ["DELETE", `/lists/${t.list}/items/${h.item}`, undefined, 200, 404],
      ["POST", `/lists/${h.list}/items/${h.line}/move`, { to: t.list }, 404],
      // One that is not on the list may have been moved by an earlier try, whose answer got lost.
      ["POST", `/lists/${t.list}/items/${h.line}/move`, { to: t.ranked }, 200, 404],
      ["POST", `/lists/${t.list}/items/${t.item}/move`, { to: h.ranked }, 404],
      ["PUT", `/lists/${t.list}/items/${h.item}`, { line: "Theirs now" }, 200, 400, 404, 409],
      ["PUT", `/lists/${t.list}/items/${NEW()}`, { thingId: h.work }, 400, 404],
      ["PUT", `/lists/${t.list}/items/${NEW()}`, { line: "x", suggestedBy: h.person }, 400, 404],
      ["PUT", `/lists/${t.list}/items/${NEW()}`, { line: "y", noteId: h.note }, 400, 404],
      ["PUT", `/lists/${t.list}/items/${NEW()}`, { line: "z", done: { entryId: h.entry } }, 400, 404],
      ["PUT", `/lists/${t.list}/items/${NEW()}`, { thingId: h.dish, newThings: [{ id: h.dish, kind: "dish", name: "Pie", placeId: h.place }] }, 400, 404, 409],
      ["PATCH", `/lists/${t.list}/items/${t.item}`, { suggestedBy: h.person }, 400, 404],
      ["PATCH", `/lists/${t.list}/items/${t.item}`, { done: { entryId: h.entry } }, 400, 404],
      ["PATCH", `/lists/${t.list}/items/${t.item}`, { before: h.item }, 409],
      ["PATCH", `/lists/${t.list}/items/${t.item}`, { notBy: h.entry }, 200, 400, 404],
      ["PATCH", `/lists/${t.ranked}/items/${t.rankedItem}`, { compared: { with: h.first, was: "better" } }, 409],
      ["PATCH", `/lists/${t.ranked}/items/${t.rankedItem}`, { found: { entryId: h.entry, reaction: "loved" } }, 400, 404],

      ["POST", `/questions/${h.question}`, { answer: h.choice }, 404],
      ["POST", `/questions/${h.question}`, { skip: true }, 404],

      // The phone makes up these ids, so somebody else may well have the same.
      ["PUT", `/notes/${h.noteClient}`, { ...written, attachments: [file(h.photoClient, "photo")] }, 201],
      ["PUT", `/notes/${NEW()}`, { ...written, photos: { group: h.group, people: [h.face], newPeople: [h.face], where: [h.place], tags: [] } }, 201],
      // Notes that name what is in her log. Whoever and whatever is meant, it is not that.
      ["PUT", `/notes/${NEW()}`, { ...written, text: "Lunch with Mirela at the cafe, she gave me a pie", location: { lat: 41.9, lng: -87.6, accuracyM: 5 } }, 201],
      ["PUT", `/notes/${NEW()}`, { ...written, text: "Tea with Dana and Sam" }, 201],
      ["PUT", `/notes/${NEW()}`, { ...written, text: "Add milk to my errands list" }, 201],
      ["PUT", `/notes/${NEW()}`, { ...written, text: "Swim with Zoe" }, 201, { then: "/days/2026-05-05", says: /"name":"Zoe"/ }],
      ["PUT", `/notes/${NEW()}`, { ...written, text: "Dana's birthday is March 15" }, 201],
      ["POST", `/entries/${t.entryOfNote}/right`, undefined, 200],
      ["POST", `/entries/${t.entryOfNote}/apart`, undefined, 200, 404, 409],
      ["PATCH", `/notes/${t.note}`, { text: "Tea with Amara, and Mirela came by" }, 200],
      ["POST", `/notes/${t.note}/own-words`, undefined, 200],
      ["POST", `/notes/${t.note}/read`, undefined, 200, 409],
      ["POST", `/things/${t.nobody}/same-as`, { id: t.person }, 200],
      ["PATCH", `/notes/${h.note}`, { text: "Theirs now" }, 404],
      ["PATCH", `/notes/${h.note}`, { status: "dismissed" }, 404],
      ["POST", `/notes/${h.note}/own-words`, undefined, 404],
      ["POST", `/notes/${h.note}/read`, undefined, 404, 409],
      ["PUT", `/media/${h.soundClient}`, PHOTO, 404],
      ["GET", `/media/${h.photo}/file`, undefined, 404],
      ["GET", `/media/${h.sound}/file`, undefined, 404],
      ["POST", `/media/${h.sound}/transcript/retry`, undefined, 409],
      // With the key of the second account, which opens the same photos here.
      ["GET", `/photos/${h.inImmich}/image`, undefined, 200],

      ["GET", `/shares/${h.share}`, undefined, 404],
      ["PUT", `/shares/${h.share}`, { of: { entries: [h.entry] }, choices, seen: "x" }, 400, 404, 409],
      ["PUT", `/shares/${NEW()}`, { of: { entries: [h.entry] }, choices, seen: "x" }, 400],
      ["POST", "/shares/look", { entries: [h.entry, h.entryOfNote] }, 200],
      ["POST", "/shares/look", { tag: "quilltag" }, 200],
      ["POST", `/shares/${h.share}/stop`, undefined, 404],
      ["DELETE", `/shares/${h.share}`, undefined, 200],

      ["PUT", `/photo-groups/${h.group}`, { state: "skipped", all: true }, 200, 404],
      // It says that it could not be saved, and nothing is.
      ["PUT", `/imports/${h.batch}`, { format: "clio", text: records }, 200, /"ok":false/],
      ["DELETE", `/imports/${h.batch}`, undefined, 404],
      ["POST", "/imports/look", { format: "clio", text: records, decisions: { "p:9": h.person } }, 200, 400],
      ["PUT", `/imports/${NEW()}`, { format: "clio", text: records, decisions: { "p:9": h.person } }, 200, 201, 400, 409],
      ["PUT", `/imports/${NEW()}`, { format: "clio", text: theirsAsFile }, 200, 201, 400, 409],
      ["PUT", `/imports/${NEW()}`, { format: "google-timeline", timeline, choices: { from: 2024, towns: [], places: [h.place], spots: [] }, decisions: {} }, 200, 201, 400],
      ["PUT", `/imports/${NEW()}`, { format: "google-timeline", timeline, choices: { from: 2024, towns: [], places: [], spots: [{ id: "spot-1", name: "Ours" }] }, decisions: { "spot-1": h.place } }, 200, 201, 400, 409],
      ["PUT", `/imports/${NEW()}`, { format: "immich", choices: { from: 2010, people: [h.person], towns: [], places: [h.place] }, decisions: {} }, 200, 400, 409],
      ["DELETE", `/imports/${t.batch}`, undefined, 200],
      ["DELETE", `/connections/calendars/${h.calendar}`, undefined, 200, 404],
      ["PUT", `/photo-people/${h.face}`, { personId: h.person }, 400],
      ["PUT", `/photo-people/${h.face}`, { personId: t.person }, 200],
      ["PUT", `/photo-people/${h.face}`, { leaveOut: true }, 200],
      ["DELETE", `/photo-people/${h.face}`, undefined, 200, 404],
      ["PUT", "/connections/immich", { key: "stand-in-key" }, 200],
      ["DELETE", `/entries/${t.entryOfNote}`, undefined, 200],
      ["DELETE", "/connections/immich", undefined, 200],
      ["POST", `/questions/${t.chosen}`, { answer: t.choice }, 200],
      // Last, since from then on somebody of theirs has the same name.
      ["PUT", `/entries/${NEW()}`, { date: DATE, title: "x", newThings: [{ id: NEW(), kind: "person", name: "Mirela Quillfeather" }], links: [] }, 201, 400],
      // An id counts as a name somebody typed.
      ["POST", `/questions/${t.typed}`, { answer: h.person }, 200],
      ["PUT", "/tags/theirs", { name: "quilltag" }, 200],
      ["PUT", `/imports/${NEW()}`, { format: "clio", text: HER_FILE }, 200, /"inserted":\{"things":1,"entries":2/],
    ];

    toModel.length = 0;
    const start = await everything();
    expect(hersIn(start).size).toBeGreaterThan(40);
    const attempt = look(start);
    const wrong: string[] = [];
    for (const one of tries) wrong.push(...(await attempt(one)));
    expect(wrong.join("\n\n")).toBe("");
  }, 120_000);

  it("is tried at every address there is", () => {
    const isAsked = (method: string, path: string) => [...asked].some((one) => new RegExp(`^${method} ${path.replace(/:\w+/g, "[^/]+")}$`).test(one));
    const left = ctx.app.routes.filter(({ method, path }) => method !== "ALL" && path.startsWith("/api/") && !isAsked(method, path.slice(4)));
    expect(left.map(({ method, path }) => `${method} ${path.slice(4)}`)).toEqual(NOT_TRIED);
  });

  it("is all still there for whom it belongs to", async () => {
    expect((await get<EntryDTO>(`/api/entries/${h.entry}`)).title).toBe("Quillfeather lunch");
    expect((await get<ListPageDTO>(`/api/lists/${h.list}`)).items).toHaveLength(2);
    expect((await get<TagPageDTO>("/api/tags/quilltag")).name).toBe("quilltag");
    expect((await get<QuestionQueueDTO>("/api/questions")).questions.map(({ id }) => id)).toContain(h.question);
    expect((await get<TripDTO[]>("/api/trips?today=2026-12-24")).map(({ name }) => name)).toContain("Duluth 2018");
    expect((await get<{ shares: ShareDTO[] }>("/api/shares")).shares.find(({ id }) => id === h.share)).toMatchObject({ making: null, url: expect.stringContaining("https://share.log.test/") });
    const picture = await ctx.app.request(`/api/media/${h.photo}/file`, { headers: { cookie } });
    expect([picture.status, Buffer.from(await picture.arrayBuffer())]).toEqual([200, PHOTO]);
  });

  it("answers nobody who is not logged in", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    for (const path of [`/entries/${h.entry}`, `/things/${h.person}`, `/lists/${h.list}`, `/media/${h.photo}/file`, `/shares/${h.share}`, "/export", "/notes", "/connections"]) {
      const res = await ctx.app.request(`/api${path}`);
      expect([path, res.status, HERS.test(await res.text())]).toEqual([path, 401, false]);
    }
    vi.restoreAllMocks();
  });
});
