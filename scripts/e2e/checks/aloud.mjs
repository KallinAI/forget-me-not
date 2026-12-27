// What somebody hears who has the pages read to them: headings, which part is the menu, names that differ, and what a search found. In a real browser.
//   node aloud.mjs <base> <email> <stack log> <shots folder>
import { randomUUID } from "node:crypto";
import { open } from "./session.mjs";
const [base, email, logFile] = process.argv.slice(2);
const { browser, page } = await open({ base, email, logFile, viewport: { width: 1280, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
let failed = 0;
const say = (what, ok, more = "") => { if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok || !more ? "" : `: ${more}`}`); };
const until = async (test, times = 80) => { for (let i = 0; i < times; i++) { if (await test()) return true; await page.waitForTimeout(100); } return false; };
const by = (role, name) => page.getByRole(role, { name, exact: true }).filter({ visible: true });
const api = (method, path, body) => page.evaluate(async ({ method, path, body }) => {
  const res = await fetch(path, { method, credentials: "include", headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  return res.json();
}, { method, path, body });
const save = (title, date, its = {}) => api("PUT", `/api/entries/${randomUUID()}`, { date, title, body: null, newThings: [], links: [], tags: [], noteIds: [], mediaIds: [], ...its });

const [nell, toPack] = [randomUUID(), randomUUID()];
const withNell = [{ thingId: nell, role: "with", detail: { medium: "in_person" } }];
await save("Dinner with Nell", "2018-12-30", { tags: ["lake trip"], newThings: [{ id: nell, kind: "person", name: "Nell Brandt" }], links: withNell });
await save(null, "2018-12-29", { body: "Walked along the river until it got dark" });
await save(null, "2018-12", { links: withNell });
for (const date of ["2018-11-04", "2018-11-05"]) await save("Chicago", date, { tags: ["lake trip"] });
await api("PUT", `/api/lists/${toPack}`, { name: "To pack", ticksOff: true });
await api("PUT", `/api/lists/${toPack}/items/${randomUUID()}`, { line: "Something for Nell" });
await api("PUT", "/api/connections/immich", { key: "stand-in-key" });
const two = (n) => String(n).padStart(2, "0");
const now = new Date();
const today = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
const go = (path) => page.goto(`${base}${path}`, { waitUntil: "networkidle" });

// ── Headings ──────────────────────────────────────────────────────────────
const headings = (level) => page.getByRole("heading", { level }).filter({ visible: true }).allTextContents();
/** What is set like the heading of a part of a page, and is none for whoever cannot see that. */
const onlyLook = () => page.evaluate(() => [...document.querySelectorAll("*")].filter((its) => {
  const { fontFamily, fontSize } = getComputedStyle(its);
  return its.getClientRects().length > 0 && [...its.childNodes].some(({ nodeType }) => nodeType === Node.TEXT_NODE) && fontFamily.includes("Fraunces") && fontSize === "23px" && !its.closest("h1, h2, h3");
}).map((its) => its.textContent));
for (const [path, first, parts] of [
  ["/", now.toLocaleDateString("en-US", { month: "long", day: "numeric" }), ["In your log", "New entry", "Recent", "Lists", "Days"]],
  ["/log", "Your log", ["December 2018", "November 2018"]],
  ["/log?q=nell", "Your log", ["Names", "Lists", "December 2018"]],
  [`/thing/${nell}`, "Nell Brandt", ["On your lists", "In your log"]],
  ["/day/2018-12-30", "Sun, Dec 30, 2018", ["What happened"]],
  [`/day/${today}`, "Today", ["From your photos"]],
  ["/connections", "Connections", ["Photos from Immich", "Calendar"]],
  ["/import", "Import and export", ["Goodreads", "Your notes", "Take it with you"]],
  ["/shared/new?tag=lake+trip", "Share", ["On the page"]],
]) {
  await go(path);
  const isThere = await until(async () => { const its = await headings(2); return parts.every((part) => its.includes(part)); }, 30);
  const [top, its, missed] = [await headings(1), await headings(2), await onlyLook()];
  say(`${path.replace(nell, "somebody").replace(today, "today")}: ${first}, and under it ${parts.join(", ")}`, isThere && top.join() === first && missed.length === 0, `${top.join(" | ")} / ${its.join(" | ")} / only looks like one: ${missed.join(" | ")}`);
}

// ── The menu, and the page ────────────────────────────────────────────────
const menu = page.getByRole("navigation");
const inMenu = async (name) => (await menu.getByRole("link", { name, exact: true }).count()) === 1;
const inPage = async (name) => (await page.getByRole("main").getByRole("link", { name, exact: true }).filter({ visible: true }).count()) === 1;
await go("/log");
say("on a computer the menu says that it is one, and so does the page", (await menu.count()) === 1 && (await inMenu("Journal")) && (await inMenu("Open connections")) && (await inPage("Edit Dinner with Nell")) && !(await inPage("Journal")));
await page.setViewportSize({ width: 412, height: 915 });
say("so does the bar at the bottom of a phone", await until(async () => (await menu.count()) === 1 && (await inMenu("Your tags")) && !(await inMenu("Open connections")) && (await inPage("Edit Dinner with Nell")), 20));
await page.setViewportSize({ width: 1280, height: 900 });

// ── Names that differ ─────────────────────────────────────────────────────
say("an entry without a title is named by how it starts, or by who was there", (await by("link", "Edit Walked along the river until it got dark").count()) === 1 && (await by("link", "Edit Nell Brandt").count()) === 1);
const names = (role, start) => page.getByRole(role, { name: start }).filter({ visible: true }).evaluateAll((all) => all.map((its) => its.getAttribute("aria-label")));
await go(`/day/${today}`);
const photos = () => names("button", /^(?:Photo|Video)\b/);
await until(async () => (await photos()).length === 4);
say("photos that belong together are counted", (await photos()).join(" ") === "Photo 1 of 3. Tap to see it larger. Photo 2 of 3. Tap to see it larger. Video 3 of 3. Tap to see a larger picture of it. Photo. Tap to see it larger.", (await photos()).join(" "));
await go("/shared/new?tag=lake+trip");
const boxes = () => names("textbox", /^What it says about/);
await until(async () => (await boxes()).length === 3);
say("entries that start the same way are told apart on a page to share", (await boxes()).join(" ") === "What it says about “Chicago”, 1 of 2, Nov 4, 2018 What it says about “Chicago”, 2 of 2, Nov 5, 2018 What it says about “Dinner with Nell”", (await boxes()).join(" "));

// ── What a search found ───────────────────────────────────────────────────
await go("/log");
const said = () => page.locator("main [aria-live=polite]").filter({ visible: true }).allInnerTexts().then((all) => all.join(""));
const says = (words) => until(async () => (await said()) === words, 40);
say("the log says nothing by itself when it is opened", await says(""), await said());
await by("textbox", "Search your log").fill("nell");
say("a search says how much there is", await says("Found: 1 name, 1 list and 2 entries."), await said());
await by("textbox", "Search your log").fill("zebra");
say("and when there is nothing", await says("Nothing found."), await said());
await by("button", "Clear the search").click();
say("cleared, it has nothing to say", await says(""), await said());
await by("button", "People").click();
say("what is left when you narrow it down is said too", await until(async () => /^Found: \d+ names?\b/.test(await said()), 40), await said());

say(`no errors in the browser${errors.length ? ": " + errors[0] : ""}`, errors.length === 0);
await browser.close();
console.log(failed ? `${failed} failed` : "all ok");
process.exit(failed ? 1 : 0);
