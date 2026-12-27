import { randomBytes, randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { format } from "node:util";
import type { NoteUploadResult } from "@forget-me-not/schema";
import { DrizzleQueryError, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createAssistant } from "../src/assist/provider.ts";
import { loadEnv } from "../src/env.ts";
import { faultOf, kindOf } from "../src/faults.ts";
import { createTranscriber, startTranscriptionWorker } from "../src/transcribe.ts";
import { BASE_URL, createTestContext, type TestContext } from "./helpers.ts";
import { person, type Person } from "./person.ts";

/** What somebody writes, asks or looks for is never in the server's log, also not when something goes wrong. */

const SECRET = "the letter from the landlord";
let t: TestContext;
let me: Person;
let model: { server: Server; url: string };
let logged: string[];

/**
 * A service on this machine that turns down whatever it is asked and says what
 * that was: a question with a refusal in words, as OpenAI's does, and anything
 * else with status 400, as services built with FastAPI do.
 */
async function parrot(): Promise<{ server: Server; url: string }> {
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      const asked = (JSON.parse(body) as { messages: { content: string }[] }).messages.at(-1)?.content ?? "";
      const question = /<question>\n([\s\S]*?)\n<\/question>/.exec(asked)?.[1];
      if (question) {
        response.writeHead(200, { "content-type": "application/json" });
        response.end(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: null, refusal: `I'm sorry, but I can't help with "${question}"` } }] }));
        return;
      }
      response.writeHead(400, { "content-type": "application/json" });
      response.end(JSON.stringify({ detail: [{ type: "value_error", loc: ["body", "messages", 1], msg: "not supported", input: asked }] }));
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return { server, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1` };
}

beforeAll(async () => {
  model = await parrot();
  const assistant = createAssistant({ MODEL_URL: model.url, MODEL_NAME: "stand-in" } as never);
  t = await createTestContext({ SHARE_URL: "https://share.test" }, { assistant: assistant as NonNullable<typeof assistant> });
  me = await person(t, "owner@example.com");
});
afterAll(async () => {
  await t.cleanup();
  await new Promise((done) => model.server.close(done));
});
beforeEach(() => {
  logged = [];
  for (const how of ["error", "warn", "log", "info"] as const) vi.spyOn(console, how).mockImplementation((...said: unknown[]) => void logged.push(format(...said)));
});
afterEach(() => void vi.restoreAllMocks());

const ask = (method: string, path: string, body?: unknown) =>
  t.app.request(path, { method, headers: { "content-type": "application/json", origin: BASE_URL, cookie: me.cookie }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
/** Does something while the database cannot save anything in a table, as when its disk is full. */
async function whileFull(table: string, work: () => Promise<unknown>): Promise<void> {
  await t.db.execute(sql.raw(`alter table ${table} add constraint disk_is_full check (false) not valid`));
  try {
    await work();
  } finally {
    await t.db.execute(sql.raw(`alter table ${table} drop constraint disk_is_full`));
  }
}
/** The lines of the log that have it, cut short. */
const having = (words: string) => logged.filter((line) => line.includes(words)).map((line) => `${line.replace(/\s+/g, " ").slice(0, 30)}… ${line.slice(Math.max(0, line.indexOf(words) - 20), line.indexOf(words) + words.length)}`);

describe("when the database cannot save or find something", () => {
  it("the words of an entry are not in the log", async () => {
    await whileFull("entries", async () => expect((await ask("PUT", `/api/entries/${randomUUID()}`, { date: "2026-12-01", title: "Home", body: SECRET })).status).toBe(500));
    // What helps to put it right is: which request, what the database said no to, and where in the code.
    expect(logged).toEqual([expect.stringMatching(/^PUT \/api\/entries\/:id: DrizzleQueryError, because of error 23514 entries disk_is_full\n\s+at .*src\/entries\.ts:\d+:\d+/s)]);
    expect(having(SECRET)).toEqual([]);
  });

  it("the words of a note are not in the log", async () => {
    await whileFull("notes", async () => expect((await ask("PUT", `/api/notes/${randomUUID()}`, { capturedAt: "2026-12-01T18:00:00Z", timezone: "UTC", text: SECRET })).status).toBe(500));
    expect(having(SECRET)).toEqual([]);
  });

  it("the title of a page to share is not in the log", async () => {
    const entry = await me.entry({ date: "2026-12-02", title: "A walk" });
    const of = { entries: [entry.id] };
    const look = (await (await ask("POST", "/api/shares/look", of)).json()) as object;
    expect(look).toBeTruthy();
    const { versionOf } = await import("@forget-me-not/schema");
    const choices = { title: SECRET, intro: "", where: false, who: false, inLink: false, days: null, entries: [{ id: entry.id, text: "A walk", photos: [] }], loose: [] };
    await whileFull("shares", async () => {
      const res = await ask("PUT", `/api/shares/${randomUUID()}`, { of, choices, seen: versionOf(choices as never, look as never) });
      expect(res.status, await res.text()).toBe(500);
    });
    expect(having(SECRET)).toEqual([]);
  });

  it("what is looked for is not in the log", async () => {
    await t.db.execute(sql.raw("alter table entries rename to entries_away"));
    try {
      expect((await ask("GET", `/api/log?q=${encodeURIComponent(SECRET)}`)).status).toBe(500);
    } finally {
      await t.db.execute(sql.raw("alter table entries_away rename to entries"));
    }
    expect(having("landlord")).toEqual([]);
  });

  it("the places of a Timeline are not in the log", async () => {
    const at = Date.UTC(2024, 4, 1, 15) / 1000;
    const timeline = { spots: [{ id: "spot-1", latitude: 41.9, longitude: -87.6, name: SECRET, address: null, as: null }], visits: [[0, at, at + 90 * 60, -300]] };
    await whileFull("things", async () => {
      const res = await ask("PUT", `/api/imports/${randomUUID()}`, { format: "google-timeline", timeline, choices: { from: 2024, towns: [], places: [], spots: [{ id: "spot-1", name: SECRET }] }, decisions: {} });
      expect(res.status, await res.text()).toBe(500);
    });
    expect(having(SECRET)).toEqual([]);
  });
});

describe("when somebody logs in and that cannot be saved", () => {
  it("neither the login nor the code is in the log", async () => {
    const email = "owner@example.com";
    await whileFull("verification", async () => expect((await ask("POST", "/api/auth/email-otp/send-verification-otp", { email, type: "sign-in" })).status).toBeGreaterThanOrEqual(400));
    const before = t.mailer.sent.length;
    await ask("POST", "/api/auth/email-otp/send-verification-otp", { email, type: "sign-in" });
    await expect.poll(() => t.mailer.sent.length).toBeGreaterThan(before);
    const otp = /\b\d{6}\b/.exec(t.mailer.sent.at(-1)?.text ?? "")?.[0] ?? "";
    await whileFull("session", async () => expect((await ask("POST", "/api/auth/sign-in/email-otp", { email, otp })).status).toBeGreaterThanOrEqual(400));
    expect(logged.map((line) => line.split("\n")[0])).toEqual([expect.stringMatching(/^POST \/api\/auth\/\*: .*23514 verification disk_is_full$/), expect.stringMatching(/^POST \/api\/auth\/\*: .*23514 session disk_is_full$/)]);
    expect([...having("params"), ...having("Failed query"), ...having(otp)]).toEqual([]);
  });
});

describe("what went wrong", () => {
  const where = expect.stringMatching(/^\s+at .*server-log\.test\.ts:\d+:\d+/);

  it("is said without the message, also where that looks like a place in the code", () => {
    const words = `Supper\n    at Joe's (12:30:15)\n    at home/table.ts:1:2`;
    const said = faultOf(new DrizzleQueryError("insert into notes", [words], Object.assign(new Error(words), { code: "23505", table: "notes", constraint: "notes_client_id_key", detail: words })));
    expect(said.split("\n")).toEqual(expect.arrayContaining(["DrizzleQueryError, because of Error 23505 notes notes_client_id_key", where]));
    expect(said).not.toMatch(/Joe|table\.ts|Supper/);
  });

  it("is said for whatever is thrown", () => {
    expect(kindOf(new TypeError("fetch failed", { cause: Object.assign(new Error("connect"), { code: "ECONNREFUSED" }) }))).toBe("TypeError, because of Error ECONNREFUSED");
    expect(kindOf(AbortSignal.abort().reason)).toMatch(/^AbortError/);
    expect(faultOf(SECRET)).toBe("something that is no error");
    expect(faultOf(Object.assign(new RangeError(SECRET), { code: SECRET, table: 7 })).split("\n")[0]).toBe("RangeError");
  });
});

describe("when the model service turns something down and says what it was asked", () => {
  it("the question is not in the log", async () => {
    const res = await ask("POST", "/api/log/ask", { question: `When did I get ${SECRET}?`, today: "2026-12-24" });
    expect(res.status, await res.text()).toBe(502);
    expect(logged.length).toBeGreaterThan(0);
    expect(having(SECRET)).toEqual([]);
  });

  it("a part of an old note is not in the log", async () => {
    const res = await ask("POST", "/api/imports/notes/read", { date: "2019-05-12", text: `Went to see Dana about ${SECRET}` });
    expect(res.status, await res.text()).toBe(502);
    expect(having(SECRET)).toEqual([]);
  });
});

describe("when the speech service answers in plain text", () => {
  it("the words of a recording are not in the log", async () => {
    const service = createServer((request, response) => {
      request.resume();
      request.on("end", () => response.writeHead(200, { "content-type": "text/plain" }).end(`Dana read ${SECRET}, they want an answer by Monday.`));
    });
    await new Promise<void>((done) => service.listen(0, "127.0.0.1", done));
    const url = `http://127.0.0.1:${(service.address() as AddressInfo).port}/v1`;
    const transcriber = createTranscriber(loadEnv({ NODE_ENV: "test", DATABASE_URL: t.env.DATABASE_URL, BASE_URL, AUTH_SECRET: randomBytes(32).toString("hex"), TRANSCRIBE_URL: url }));
    const bytes = randomBytes(32);
    const clientId = randomUUID();
    const sent = await ask("PUT", `/api/notes/${randomUUID()}`, { capturedAt: "2026-12-03T18:00:00Z", timezone: "UTC", attachments: [{ clientId, kind: "audio", mimeType: "audio/mp4", byteSize: bytes.length }] });
    expect(((await sent.json()) as NoteUploadResult).created).toBe(true);
    expect((await t.app.request(`/api/media/${clientId}`, { method: "PUT", headers: { origin: BASE_URL, cookie: me.cookie }, body: bytes })).status).toBe(200);
    const lines: string[] = [];
    if (!transcriber) throw new Error("no transcriber");
    const worker = startTranscriptionWorker({ db: t.db, uploadsDir: t.env.UPLOADS_DIR, transcriber, everyMs: 600_000, log: (line) => lines.push(line) });
    await expect.poll(() => lines.length).toBeGreaterThan(0);
    await worker.stop();
    await new Promise((done) => service.close(done));
    logged.push(...lines);
    expect(having(SECRET)).toEqual([]);
  });
});
