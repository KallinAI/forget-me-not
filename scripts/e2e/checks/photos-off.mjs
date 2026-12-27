// Taking photos off a day that have nothing to do with it, and putting them back. In a real browser.
//   node photos-off.mjs <base> <email> <stack log> <shots folder>
import { open } from "./session.mjs";
const [base, email, logFile, shots] = process.argv.slice(2);
const { browser, page } = await open({ base, email, logFile });
const errors = [];
let cut = false;
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error" && !cut) errors.push(m.text()); });
let shotAt = 0;
const shot = async (name) => { await page.waitForTimeout(350); await page.screenshot({ path: `${shots}/${940 + shotAt++}-${name}.png`, fullPage: true }); };
let failed = 0;
const say = (what, ok, more = "") => { if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok || !more ? "" : `: ${more}`}`); };
const visible = (text, exact = false) => page.getByText(text, { exact }).filter({ visible: true });
const has = async (text, exact = false) => (await visible(text, exact).count()) > 0;
const until = async (test, times = 80) => { for (let i = 0; i < times; i++) { if (await test()) return true; await page.waitForTimeout(100); } return false; };
const seen = (text, exact = false) => until(() => has(text, exact));
const gone = (text, exact = false) => until(async () => !(await has(text, exact)));
const button = (name, exact = true) => page.getByRole("button", { name, exact }).filter({ visible: true });
const tick = (name) => page.getByRole("checkbox", { name, exact: true }).filter({ visible: true });
const ticks = () => page.getByRole("checkbox").filter({ visible: true }).count();
const api = (method, path, body) => page.evaluate(async ({ method, path, body }) => {
  const res = await fetch(path, { method, credentials: "include", headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null) };
}, { method, path, body });
const two = (v) => String(v).padStart(2, "0");
const ago = (days) => { const now = new Date(); const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days); return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`; };
const today = ago(0);
const photosOf = async (date = today) => (await api("GET", `/api/days/${date}/photos`)).json;
const onCards = async (date) => (await photosOf(date)).stops.map(({ photos }) => photos.length).join(" ");
const onEntry = async () => (await api("GET", `/api/days/${today}`)).json.entries.find(({ title }) => title === "Lunch with Grandma")?.sources.photos.length;

say("Immich is connected", (await api("PUT", "/api/connections/immich", { key: "stand-in-key" })).status === 200);
const lunch = (await photosOf()).stops[0];
await api("PUT", `/api/entries/${crypto.randomUUID()}`, { date: today, title: "Lunch with Grandma", body: null, tags: [], newThings: [], links: [], photos: lunch.photos });
say("the day has two groups of photos, and an entry has the first", (await onCards()) === "3 1" && (await onEntry()) === 3);

// ── One by itself ──────────────────────────────────────────────────────────
await page.goto(`${base}/day/${today}`, { waitUntil: "networkidle" });
say("each card has a way to take its photos off the day", (await seen("2 photos, 1 video", true)) && (await button("Remove the photos of 12:05 PM from this day").count()) === 1 && (await button("Remove the photo of 5:30 PM from this day").count()) === 1);
say("the one with a single photo speaks of one", await has("Remove photo", true));
await shot("day");
await button("Remove the photo of 5:30 PM from this day").click();
say("one by itself is gone at once, and says so in its place", (await seen("1 photo removed.", true)) && (await gone("5:30 PM", true)) && (await onCards()) === "3");
await shot("one-removed");
await button("Put 1 photo back on this day").click();
say("and is back with a tap", (await gone("1 photo removed.", true)) && (await seen("5:30 PM", true)) && (await onCards()) === "3 1");

// ── Some of several ────────────────────────────────────────────────────────
await button("Remove the photos of 12:05 PM from this day").click();
say("of several you pick, and it says what becomes of them", (await seen("Tap what does not belong to this day. It stays in Immich, but comes off your entry too.", true)) && (await ticks()) === 3);
say("nothing is picked yet, so there is nothing to press", (await button("Remove").getAttribute("aria-disabled")) === "true");
await tick("Photo 2 of 3").click();
say("one is picked", (await tick("Photo 2 of 3").getAttribute("aria-checked")) === "true" && (await button("Remove 1 photo").count()) === 1);
await button("All of them").click();
say("or all of them", (await button("Remove 2 photos, 1 video").count()) === 1 && (await has("None of them", true)));
await button("Cancel").click();
say("without pressing it everything stays", (await gone("Tap what does not belong")) && (await onCards()) === "3 1" && (await ticks()) === 0);
await button("Remove the photos of 12:05 PM from this day").click();
await tick("Photo 2 of 3").click();
await tick("Video 3 of 3").click();
await shot("picking");
await button("Remove 1 photo, 1 video").click();
say("two are gone, and one is left on the card", (await seen("1 photo, 1 video removed.", true)) && (await onCards()) === "1 1" && (await gone("Tap what does not belong")));
say("the entry has only that one, too", (await onEntry()) === 1 && (await until(async () => (await page.getByLabel(/^(Photo|Video)\. Tap/).filter({ visible: true }).count()) === 3)));
await shot("two-removed");

// ── Later ──────────────────────────────────────────────────────────────────
await button("Remove the photo of 5:30 PM from this day").click();
await seen("1 photo removed.", true);
await page.reload({ waitUntil: "networkidle" });
say("the next time there is one line at the end", (await seen("2 photos, 1 video removed from this day.", true)) && !(await has("Undo", true)));
await button("Show what you removed from this day").click();
say("which has them all", (await seen("2 photos, 1 video removed from this day. Tap what you want back.", true)) && (await ticks()) === 3);
await shot("shown");
await tick("Video 2 of 3").click();
await button("Put back 1 video").click();
say("one is back on its card and on the entry", (await seen("2 photos removed from this day.", true)) && (await onCards()) === "2" && (await onEntry()) === 2);

// ── While you write ────────────────────────────────────────────────────────
await button("Make an entry from the photos of 12:05 PM").click();
await seen("Cancel", true);
say("while an entry is written no photo can be taken away under it", (await until(async () => (await button("Take out of the entry").count()) === 1)) && (await page.getByText(/^Remove (photo|video)/).filter({ visible: true }).count()) === 0);
await button("Cancel").first().click();

// ── Everything ─────────────────────────────────────────────────────────────
await button("Remove the photos of 12:05 PM from this day").click();
await button("All of them").click();
await button("Remove 1 photo, 1 video").click();
say("with nothing left the page does not say there never was any", (await seen("1 photo, 1 video removed.", true)) && !(await has("No photos")) && (await onCards()) === "");
await button("Show what you removed from this day").click();
await button("All of them").click();
await button("Put back 2 photos").click();
await button("Put 1 photo, 1 video back on this day").click();
say("and all of it can come back", (await gone("removed")) && (await onCards()) === "3 1" && (await onEntry()) === 3 && (await photosOf()).removed.length === 0);

// ── When it does not work ──────────────────────────────────────────────────
cut = true;
await page.route("**/api/days/*/photos", (route) => (route.request().method() === "PUT" ? route.abort() : route.continue()));
await button("Remove the photo of 5:30 PM from this day").click();
say("without a connection the photo stays, and it says why", (await until(async () => /reach|connection/i.test(await page.evaluate(() => document.body.innerText)))) && (await has("5:30 PM", true)) && (await onCards()) === "3 1");
await shot("no-connection");
await page.unroute("**/api/days/*/photos");
cut = false;

// ── On a phone, in the dark ────────────────────────────────────────────────
await page.setViewportSize({ width: 390, height: 844 });
await page.emulateMedia({ colorScheme: "dark" });
await page.goto(`${base}/day/${ago(12)}`, { waitUntil: "networkidle" });
say("screenshots are called that", (await seen("Remove screenshot", true)) && (await onCards(ago(12))) === "1 1");
await button("Remove the screenshot of 8:20 PM from this day").click();
say("and go the same way", (await seen("1 screenshot removed.", true)) && (await onCards(ago(12))) === "1");
await shot("phone-dark");
await page.setViewportSize({ width: 390, height: 640 });
await page.reload({ waitUntil: "networkidle" });
await seen("1 screenshot removed from this day.", true);
await page.mouse.move(200, 400);
await page.mouse.wheel(0, 5000);
await page.waitForTimeout(400);
await button("Show what you removed from this day").click();
const inSight = (its) => its.evaluate((one) => { const { x, y, width, height } = one.getBoundingClientRect(); return one.contains(document.elementFromPoint(x + width / 2, y + height / 2)); });
say("at the end of the page, what you removed comes into sight", await until(async () => (await inSight(tick("Screenshot 1 of 1"))) && (await inSight(button("Put back"))), 20));
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(`${base}/day/${today}`, { waitUntil: "networkidle" });
await button("Remove the photos of 12:05 PM from this day").click();
await tick("Photo 1 of 3").click();
await shot("phone-dark-picking");
const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
say("nothing is wider than the phone", !wide);

say("no errors in the browser", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(failed ? 1 : 0);
