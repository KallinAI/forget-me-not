import { createHash } from "node:crypto";
import { format } from "node:util";
import { runInNewContext } from "node:vm";
import type { AboutDTO } from "@forget-me-not/schema";
import { sql } from "drizzle-orm";
import { generateKeyPair, type JWTPayload, SignJWT, UnsecuredJWT } from "jose";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createUser } from "../src/users.ts";
import { CLIENT_ID, startFakeGoogle } from "./fake-google.ts";
import { BASE_URL, createTestContext, type TestContext } from "./helpers.ts";

/**
 * Login with a Google account. The login page is on the internet, so what counts here is who
 * does not get in: whoever has no account, and whoever comes with something that Google did not
 * say, did not say to us, or said to somebody else.
 */

const google = await startFakeGoogle();
const OWNER = "tessa.holm@gmail.com";
const AT_WORK = "priya@example.com";
const ELSEWHERE = "anselm@example.org";
/** What a device thinks up, and what it tells Google of it. */
const SECRET = "5f".repeat(32);
const nonce = createHash("sha256").update(SECRET).digest("hex");
const minutesAgo = (minutes: number) => Math.floor(Date.now() / 1000) - minutes * 60;

let t: TestContext;
let logged: string[];

beforeAll(async () => {
  t = await createTestContext({ GOOGLE_CLIENT_ID: CLIENT_ID, GOOGLE_STAND_IN: google.url });
  for (const email of [OWNER, AT_WORK, ELSEWHERE]) await createUser(t.db, { email, name: "Somebody" });
});
afterAll(async () => {
  await t.cleanup();
  await google.close();
});
beforeEach(() => {
  logged = [];
  for (const how of ["error", "warn", "log", "info"] as const) vi.spyOn(console, how).mockImplementation((...said: unknown[]) => void logged.push(format(...said)));
});
afterEach(() => void vi.restoreAllMocks());

async function logIn(token: string, secret = SECRET, its = t) {
  const res = await its.post("/api/auth/sign-in/google", { token, secret });
  const cookie = res.headers.getSetCookie().map((one) => one.split(";")[0]).join("; ");
  return { status: res.status, cookie, said: ((await res.json().catch(() => ({}))) as { message?: string }).message ?? "" };
}
const comeAs = async (different: JWTPayload) => logIn(await google.says({ nonce, email: OWNER, ...different }));
const rows = async (table: string) => Number((await t.db.execute(sql.raw(`select count(*) from "${table}"`))).rows[0]?.count);
const whoIs = async (cookie: string) => ((await (await t.get("/api/me", { cookie })).json()) as { email?: string }).email;

describe("login with a Google account", () => {
  it("lets in whoever has an account under that address", async () => {
    const { status, cookie } = await comeAs({});
    expect([status, await whoIs(cookie)]).toEqual([200, OWNER]);
    // A company or a school has Google look after its addresses. Then Google says for which one.
    const atWork = await comeAs({ email: AT_WORK.toUpperCase(), hd: "example.com" });
    expect([atWork.status, await whoIs(atWork.cookie)]).toEqual([200, AT_WORK]);
    expect(logged).toEqual([]);
  });

  it("knows an address of Gmail with other dots in it, since that is the same inbox", async () => {
    const { status, cookie } = await comeAs({ email: "TessaHolm@gmail.com" });
    expect([status, await whoIs(cookie)]).toEqual([200, OWNER]);
    // Anywhere else that is another address.
    expect((await comeAs({ email: "p.riya@example.com", hd: "example.com" })).status).toBe(403);
  });

  it("does not guess between two accounts with one inbox", async () => {
    for (const email of ["ronan.b@gmail.com", "r.onanb@gmail.com"]) await createUser(t.db, { email, name: "Ronan" });
    expect((await comeAs({ email: "ronanb@gmail.com" })).status).toBe(403);
    const exactly = await comeAs({ email: "ronan.b@gmail.com" });
    expect(await whoIs(exactly.cookie)).toBe("ronan.b@gmail.com");
  });

  it("makes no account, and says which address has none", async () => {
    const before = [await rows("user"), await rows("account"), await rows("session")];
    const { status, cookie, said } = await comeAs({ email: "odette@gmail.com" });
    expect([status, cookie]).toEqual([403, ""]);
    expect(said).toBe("There is no account here for odette@gmail.com. Pick another Google account, or have a code emailed to the address you log in with.");
    expect([await rows("user"), await rows("account"), await rows("session")]).toEqual(before);
  });

  it("does not take Google's word for an address that is not from Google", async () => {
    // It was theirs when they made their account at Google. Whose it is by now, only a mail to it can say.
    const { status, cookie, said } = await comeAs({ email: ELSEWHERE });
    expect([status, cookie]).toEqual([403, ""]);
    expect(said).toContain("Have a code emailed to it instead.");
  });

  it("takes nothing that Google did not say, or not to whoever brings it", async () => {
    const somebody = await generateKeyPair("RS256");
    const saying = { nonce, email: OWNER, email_verified: true, iss: "https://accounts.google.com", aud: CLIENT_ID, iat: minutesAgo(0), exp: minutesAgo(-60) };
    const tokens: Record<string, string> = {
      "was made for another app": await google.says({ nonce, email: OWNER, aud: "another.apps.googleusercontent.com" }),
      "says it is from somebody else": await google.says({ nonce, email: OWNER, iss: "https://accounts.example.com" }),
      "was signed by somebody else": await google.says({ nonce, email: OWNER }, somebody.privateKey),
      "is not signed at all": new UnsecuredJWT(saying).encode(),
      "is signed with what everybody knows": await new SignJWT(saying).setProtectedHeader({ alg: "HS256", kid: "a-key" }).sign(new TextEncoder().encode(CLIENT_ID)),
      "is over": await google.says({ nonce, email: OWNER, iat: minutesAgo(9), exp: minutesAgo(2) }),
      "is a quarter of an hour old": await google.says({ nonce, email: OWNER, iat: minutesAgo(15) }),
      "is from days to come": await google.says({ nonce, email: OWNER, iat: minutesAgo(-30) }),
      "says nothing of when it was made": await google.says({ nonce, email: OWNER, iat: undefined }),
      "was begun by somebody else": await google.says({ nonce: createHash("sha256").update("ab".repeat(32)).digest("hex"), email: OWNER }),
      "was begun without a secret": await google.says({ email: OWNER }),
      "has the secret itself in it": await google.says({ nonce: SECRET, email: OWNER }),
      "has an address that Google has not checked": await google.says({ nonce, email: OWNER, email_verified: false }),
      "says that in a way Google does not": await google.says({ nonce, email: OWNER, email_verified: "true" }),
      "has no address": await google.says({ nonce }),
      "is no token": "not.a.token",
      "is empty": "",
    };
    const before = await rows("session");
    for (const [what, token] of Object.entries(tokens)) {
      expect(await logIn(token), what).toEqual({ status: 401, cookie: "", said: "That login with Google did not work. Try again, or have a code emailed to you." });
    }
    // What was signed properly, brought by whoever caught it on the way.
    expect((await logIn(await google.says({ nonce, email: OWNER }), "cd".repeat(32))).status).toBe(401);
    expect(await rows("session")).toBe(before);
    // The log says what was wrong with each, and not whose login it was.
    expect(logged).toHaveLength(Object.keys(tokens).length + 1);
    expect(logged.filter((line) => !/^A login with Google was turned down: [\w ,]+\.$/.test(line))).toEqual([]);
  });

  it("cannot be made to take something else than words", async () => {
    for (const body of [{}, { token: 1, secret: SECRET }, { token: "x", secret: "short" }, { token: "x".repeat(20_000), secret: SECRET }]) {
      expect((await t.post("/api/auth/sign-in/google", body)).status).toBe(400);
    }
  });

  it("says so when Google cannot be reached, and goes on once it can", async () => {
    const afresh = await createTestContext({ GOOGLE_CLIENT_ID: CLIENT_ID, GOOGLE_STAND_IN: google.url });
    try {
      await createUser(afresh.db, { email: OWNER, name: "Somebody" });
      google.state.hasKeys = false;
      const token = await google.says({ nonce, email: OWNER });
      const { status, cookie, said } = await logIn(token, SECRET, afresh);
      expect([status, cookie]).toEqual([503, ""]);
      expect(said).toContain("could not reach Google just now");
      expect(logged.join()).toMatch(/^Google's keys could not be loaded: \w+( \w+)*\.$/);
      google.state.hasKeys = true;
      expect((await logIn(token, SECRET, afresh)).status).toBe(200);
      // They are kept, and not asked for at each login.
      const asked = google.state.keysAsked;
      expect((await logIn(token, SECRET, afresh)).status).toBe(200);
      expect(google.state.keysAsked).toBe(asked);
    } finally {
      google.state.hasKeys = true;
      await afresh.cleanup();
    }
  });

  it("leaves nobody's address in the log when a login cannot be saved", async () => {
    await t.db.execute(sql.raw("alter table session add constraint disk_is_full check (false) not valid"));
    try {
      expect((await comeAs({})).status).toBe(500);
    } finally {
      await t.db.execute(sql.raw("alter table session drop constraint disk_is_full"));
    }
    expect(logged.join("\n")).toMatch(/23514 session disk_is_full/);
    expect(logged.join("\n")).not.toMatch(/gmail|eyJ|params/);
  });
});

describe("the way to Google and back", () => {
  const about = async (its: TestContext) => ((await (await its.get("/api/about")).json()) as AboutDTO).google;

  it("is offered only where it is set up", async () => {
    const without = await createTestContext();
    try {
      expect(await about(without)).toBeNull();
      expect((await without.get("/auth/google")).status).toBe(404);
      expect((await logIn(await google.says({ nonce, email: OWNER }), SECRET, without)).status).toBe(404);
    } finally {
      await without.cleanup();
    }
  });

  it("asks the real Google for an address and nothing more", async () => {
    const real = await createTestContext({ GOOGLE_CLIENT_ID: CLIENT_ID });
    try {
      const page = new URL((await about(real)) ?? "");
      expect(page.origin + page.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
      expect(Object.fromEntries(page.searchParams)).toEqual({ client_id: CLIENT_ID, redirect_uri: `${BASE_URL}/auth/google`, response_type: "id_token", scope: "openid email", prompt: "select_account" });
    } finally {
      await real.cleanup();
    }
  });

  it("comes back to a page that hands on what Google said, and keeps it out of the history", async () => {
    const res = await t.get("/auth/google");
    const html = await res.text();
    expect([res.status, res.headers.get("cache-control"), res.headers.get("x-frame-options")]).toEqual([200, "no-store", "DENY"]);
    // Nothing runs there but its own script.
    const [, script = ""] = /<script>([\s\S]*?)<\/script>/.exec(html) ?? [];
    expect(res.headers.get("content-security-policy")).toContain(`script-src 'sha256-${createHash("sha256").update(script).digest("base64")}'`);

    /** Runs it in a page of its own, and says where that led. */
    const open = (hash: string) => {
      const kept: Record<string, string> = {};
      const steps: string[] = [];
      const button = { href: "", hidden: true };
      runInNewContext(script, {
        URLSearchParams,
        location: { hash, pathname: "/auth/google", replace: (to: string) => steps.push(to) },
        history: { replaceState: (_state: null, _title: string, to: string) => steps.push(to) },
        sessionStorage: { setItem: (name: string, value: string) => void (kept[name] = value) },
        document: { getElementById: (id: string) => (id === "back" ? button : {}) },
      });
      return { kept, steps, button };
    };
    const inBrowser = open("#state=browser&id_token=a.b.c");
    expect(inBrowser).toEqual({ kept: { "forget-me-not.googleSaid": "state=browser&id_token=a.b.c" }, steps: ["/auth/google", "/login"], button: { href: "", hidden: true } });
    const inApp = open("#state=app&id_token=a.b.c");
    expect(inApp).toEqual({ kept: {}, steps: ["/auth/google", "forgetmenot://login#state=app&id_token=a.b.c"], button: { href: "forgetmenot://login#state=app&id_token=a.b.c", hidden: false } });
    // Whoever opens it by itself finds the login page.
    expect(open("").steps).toEqual(["/auth/google", "/login"]);
  });
});
