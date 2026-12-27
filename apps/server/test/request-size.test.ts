import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BASE_URL, createTestContext, type TestContext } from "./helpers.ts";
import { person, type Person } from "./person.ts";

/**
 * What is sent has a limit in size, and that is looked at before it is read into
 * memory. It comes in pieces of a megabyte here, and what counts is how many of
 * them the server takes before it says no.
 */
const MB = 1024 * 1024;
const TOO_MUCH = { error: "That is more than can be sent at once." };

let ctx: TestContext;
let dana: Person;

beforeAll(async () => {
  ctx = await createTestContext();
  dana = await person(ctx, "dana@example.com");
});
afterAll(() => ctx.cleanup());

/** Sends `start`, then as many megabytes of the letter a, then `end`, and says how many of them were taken. */
async function pour(method: string, path: string, { start, megabytes, end, headers = {} }: { start: string; megabytes: number; end: string; headers?: Record<string, string> }) {
  const piece = new TextEncoder().encode("a".repeat(MB));
  let taken = 0;
  const body = new ReadableStream<Uint8Array>(
    {
      start: (to) => to.enqueue(new TextEncoder().encode(start)),
      pull: (to) => {
        if (taken < megabytes) {
          taken += 1;
          to.enqueue(piece);
          return;
        }
        to.enqueue(new TextEncoder().encode(end));
        to.close();
      },
    },
    { highWaterMark: 0 },
  );
  const res = await ctx.app.request(path, {
    method,
    headers: { "content-type": "application/json", origin: BASE_URL, ...headers },
    body,
    // Node asks for this with a body that comes in pieces.
    duplex: "half",
  } as RequestInit);
  return { taken, status: res.status, answer: (await res.json().catch(() => null)) as unknown };
}

describe("a request that is far too large", () => {
  it("to the login, from somebody without one, is not taken in", async () => {
    const { taken, status } = await pour("POST", "/api/auth/sign-in/email-otp", { start: '{"email":"dana@example.com","otp":"', megabytes: 64, end: '"}' });
    expect(status).toBeGreaterThanOrEqual(400);
    expect(taken, "megabytes read").toBeLessThanOrEqual(2);
  });

  it("asking for a login code is not taken in either", async () => {
    const { taken } = await pour("POST", "/api/auth/email-otp/send-verification-otp", { start: '{"type":"sign-in","email":"', megabytes: 64, end: '@example.com"}' });
    expect(taken, "megabytes read").toBeLessThanOrEqual(2);
  });

  // Twenty million characters are allowed. Even with six bytes for each, that is less than 115 MB.
  it("with a file to import is turned down before all of it is read", async () => {
    const { taken, status, answer } = await pour("POST", "/api/imports/look", { start: '{"format":"goodreads","text":"', megabytes: 200, end: '"}', headers: { cookie: dana.cookie } });
    expect({ status, answer }).toEqual({ status: 413, answer: TOO_MUCH });
    expect(taken, "megabytes read").toBeLessThanOrEqual(116);
  });

  // Whatever is no import is smaller. The most that may be sent is a page to share with all the words it can have, or what you say about hundreds of trips.
  it("with a note is turned down before all of it is read", async () => {
    const { taken, status, answer } = await pour("PUT", `/api/notes/${randomUUID()}`, { start: '{"kind":"text","text":"', megabytes: 64, end: '"}', headers: { cookie: dana.cookie } });
    expect({ status, answer }).toEqual({ status: 413, answer: TOO_MUCH });
    expect(taken, "megabytes read").toBeLessThanOrEqual(21);
  });
});

it("from somebody who is not logged in is not taken in at all", async () => {
  const { taken, status } = await pour("POST", "/api/imports/look", { start: '{"format":"goodreads","text":"', megabytes: 8, end: '"}' });
  expect(status).toBe(401);
  expect(taken, "megabytes read").toBeLessThanOrEqual(1);
});

/** Files go to the disk as they come, and have a limit of their own. */
describe("a file of a note", () => {
  it("that says it is too large is turned down without reading any of it", async () => {
    const { taken, status } = await pour("PUT", `/api/media/${randomUUID()}`, { start: "", megabytes: 8, end: "", headers: { cookie: dana.cookie, "content-type": "image/jpeg", "content-length": String(600 * MB) } });
    expect(status).toBeGreaterThanOrEqual(400);
    expect(taken, "megabytes read").toBeLessThanOrEqual(1);
  });
});
