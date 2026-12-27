// Two quick taps where one was meant: they answer one question, not the next one as well. In a real browser.
//   node taps.mjs <base> <email> <stack log> <shots folder>     (needs a fresh database)
import { execFileSync } from "node:child_process";
import { open } from "./session.mjs";
const [base, email, logFile, shots] = process.argv.slice(2);
const { browser, page } = await open({ base, email, logFile });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await page.setViewportSize({ width: 412, height: 915 });
let failed = 0;
const say = (what, ok, more = "") => { if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok || !more ? "" : `: ${more}`}`); };
const until = async (test, times = 80) => { for (let i = 0; i < times; i++) { if (await test()) return true; await page.waitForTimeout(50); } return false; };
const button = (name) => page.getByRole("button", { name, exact: true }).filter({ visible: true });
const api = (method, path, body) => page.evaluate(async ({ method, path, body }) => {
  const res = await fetch(path, { method, credentials: "include", headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null) };
}, { method, path, body });
const db = (sql) => execFileSync("docker", ["exec", "lml-dev-db-1", "psql", "-U", "lml", "-d", process.env.DB_NAME ?? "lml_e2e", "-qAt", "-c", sql], { encoding: "utf8" }).trim();
const centerOf = async (what) => { const { x, y, width, height } = await what.boundingBox(); return [x + width / 2, y + height / 2]; };
const twice = async (what, gap) => {
  const spot = await centerOf(what);
  await page.mouse.click(...spot);
  await page.waitForTimeout(gap);
  await page.mouse.click(...spot);
};

// ── Questions, one after the other in the same place ───────────────────────
const names = ["Priya", "Ronan", "Odile", "Tessa", "Greta", "Klara", "Casimir"];
for (const [i, name] of names.entries()) await api("PUT", `/api/notes/${crypto.randomUUID()}`, { capturedAt: `2025-10-${20 - i}T19:05:00-05:00`, timezone: "America/Chicago", text: `Lunch with ${name}` });
const open_ = async () => (await api("GET", "/api/questions")).json.questions.filter(({ text }) => names.some((name) => text === `Who is ${name}?`)).map(({ text }) => text.slice(7, -1));
await until(async () => (await open_()).length === names.length, 200);
say("there is a question about everybody", (await open_()).length === names.length, (await open_()).join());
await page.goto(`${base}/questions`, { waitUntil: "networkidle" });
const leaveOut = (name) => button(`Who is ${name}? Leave out "${name}" from now on`);
/** Whom the first question on the page is about. */
const first = async () => { for (const name of await page.getByText(/^Who is \w+\?$/).filter({ visible: true }).allInnerTexts()) return name.slice(7, -1); return null; };
let left = names.length;
for (const gap of [120, 250, 400]) {
  const name = await first();
  await twice(leaveOut(name), gap);
  await until(async () => (await open_()).length < left);
  await page.waitForTimeout(900);
  left -= 1;
  say(`two taps ${gap} ms apart answer one question`, (await open_()).length === left && (await first()) !== name, `${left - (await open_()).length} more`);
}
await page.screenshot({ path: `${shots}/taps-questions.png` });
await leaveOut(await first()).click();
left -= 1;
say("a tap after a moment answers the next one", await until(async () => (await open_()).length === left));

// ── The same with a slow connection: the next question comes up late, right under the finger ──
await page.waitForTimeout(600);
await page.route("**/api/**", async (route) => { await new Promise((then) => setTimeout(then, 300)); await route.continue().catch(() => undefined); });
const before = await first();
const spot = await centerOf(leaveOut(before));
const at = Date.now();
await page.mouse.click(...spot);
await until(async () => (await first()) !== before, 200);
const after = Date.now() - at;
await page.mouse.click(...spot);
await page.waitForTimeout(1500);
left -= 1;
say(`a second tap right when the next question comes up is not for that (after ${after} ms)`, (await open_()).length === left, `${left - (await open_()).length} more`);
await page.unroute("**/api/**");

// ── Days are pressed several times in a row, and so is what stays the same ──
await page.goto(`${base}/day/2025-10-20`, { waitUntil: "networkidle" });
await twice(page.getByRole("button", { name: /^‹ / }).filter({ visible: true }), 150);
say("two taps on the day before go two days back", await until(async () => page.url().endsWith("/day/2025-10-18")), page.url());

// ── Which was better? ──────────────────────────────────────────────────────
const list = crypto.randomUUID();
await api("PUT", `/api/lists/${list}`, { name: "Favorite cafes", ranked: true, suggests: { kind: "place", category: "cafe" } });
for (const name of ["Lula Cafe", "Floriole", "Time Out Market", "Bar Goto", "The Violet Hour"]) {
  const [thing, item] = [crypto.randomUUID(), crypto.randomUUID()];
  await api("PUT", `/api/lists/${list}/items/${item}`, { thingId: thing, newThings: [{ id: thing, kind: "place", name, data: { category: "cafe" } }], found: { reaction: "loved" } });
}
const cafe = crypto.randomUUID();
await api("PUT", `/api/entries/${crypto.randomUUID()}`, { date: "2025-10-02", title: "Coffee at Ichiran", newThings: [{ id: cafe, kind: "place", name: "Ichiran", data: { category: "cafe" } }], links: [{ thingId: cafe, role: "at", detail: { reaction: "loved" } }] });
await page.goto(`${base}/day/2025-10-02`, { waitUntil: "networkidle" });
await button("Loved it: Ichiran").click();
await button("Ichiran was better").waitFor();
await page.waitForTimeout(600);
const compared = () => Number(db("select count(*) from comparisons"));
const had = compared();
await twice(button("Ichiran was better"), 150);
await until(async () => compared() > had);
await page.waitForTimeout(900);
say("two taps on which was better compare it with one", compared() === had + 1, `${compared() - had}`);
await page.screenshot({ path: `${shots}/taps-ranking.png` });
const one = await page.getByRole("button", { name: / was better$/ }).filter({ visible: true }).count();
say("and the next two are there to compare", one === 2);

say(`no errors in the page${errors.length ? `: ${errors.join(" | ").slice(0, 300)}` : ""}`, errors.length === 0);
await browser.close();
process.exit(failed ? 1 : 0);
