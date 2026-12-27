// "Cancel" stands right beside "Save". It throws away nothing that was typed without asking. In a real browser.
//   node cancel.mjs <base> <email> <stack log> <shots folder>
import { randomUUID } from "node:crypto";
import { open } from "./session.mjs";
const [base, email, logFile, shots] = process.argv.slice(2);
const { browser, page } = await open({ base, email, logFile, viewport: { width: 1280, height: 1000 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
const shot = (name) => page.screenshot({ path: `${shots}/${name}.png` });
let failed = 0;
const say = (what, ok, more = "") => { if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok || !more ? "" : `: ${more}`}`); };
const until = async (test, times = 40) => { for (let i = 0; i < times; i++) { if (await test()) return true; await page.waitForTimeout(100); } return false; };
const visible = (text) => page.getByText(text, { exact: true }).filter({ visible: true });
const seen = (text) => until(async () => (await visible(text).count()) > 0);
const button = (name) => page.getByRole("button", { name, exact: true }).filter({ visible: true });
const box = (name) => page.getByRole("textbox", { name, exact: true }).filter({ visible: true });
const says = async (name) => ((await box(name).count()) === 1 ? box(name).inputValue() : null);
const api = (method, path, body) => page.evaluate(async ({ method, path, body }) => {
  const res = await fetch(path, { method, credentials: "include", headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  return res.json();
}, { method, path, body });
const [WROTE, CHANGED, CHOSE] = ["What you wrote is not saved.", "What you changed is not saved.", "What you wrote and chose is not saved."];
/** Presses "Cancel", which may ask, goes on, and then gives it up after all. Says what was wrong with any of that. */
async function givesUp(question, name, isGone, picture = null) {
  const before = await says(name);
  await button("Cancel").last().click();
  if (!(await seen(question))) return "it did not ask";
  if (picture) await shot(picture);
  await button("Go on with it").click();
  await button("Cancel").last().waitFor();
  if ((await visible(question).count()) > 0 || (await says(name)) !== before) return `going on, it says ${await says(name)}`;
  await button("Cancel").last().click();
  await button("Throw it away").click();
  return (await until(isGone)) ? "" : "it is still open";
}

// ── An entry ──────────────────────────────────────────────────────────────
const day = "2018-11-09";
const entry = randomUUID();
await api("PUT", `/api/entries/${entry}`, { date: day, title: "Fish fry", body: null, newThings: [], links: [], tags: ["autumn"], noteIds: [], mediaIds: [] });
await page.goto(`${base}/day/${day}`, { waitUntil: "networkidle" });
const isClosed = async () => (await box("Title").count()) === 0;
await button("Write an entry by hand").click();
await button("Cancel").click();
say("a new entry with nothing in it is closed at once", (await until(isClosed)) && (await visible(WROTE).count()) === 0);
await button("Write an entry by hand").click();
await box("More about it").fill("Two paragraphs that nobody has seen yet.");
const wrong = await givesUp(WROTE, "More about it", isClosed, "cancel-entry");
say("one with words asks first, and has them all when you go on", wrong === "", wrong);
await button("Write an entry by hand").click();
await button("Add: With someone").click();
await box("Who were you with?").fill("Theodo");
await button("Cancel").last().click();
say("a name that is typed and not picked counts too", await seen(WROTE));
await button("Go on with it").click();
say("and is still in its box", (await says("Who were you with?")) === "Theodo");
await button("Cancel").last().click();
await button("Throw it away").click();
await until(isClosed);

await button("Edit Fish fry").click();
await button("Cancel").click();
say("an entry that was only looked at is closed at once", (await until(isClosed)) && (await visible(CHANGED).count()) === 0);
await button("Edit Fish fry").click();
await box("Title").fill("Fish fry with the whole street");
await page.keyboard.press("Escape");
await page.waitForTimeout(300);
say("Escape does nothing to one that you changed", (await says("Title")) === "Fish fry with the whole street");
const lost = await givesUp(CHANGED, "Title", isClosed);
say("one that you changed asks", lost === "", lost);
say("and is what it was when you give that up", (await button("Edit Fish fry").count()) === 1 && (await api("GET", `/api/entries/${entry}`)).title === "Fish fry");
await button("Edit Fish fry").click();
await box("Title").waitFor();
await page.keyboard.press("Escape");
say("Escape closes one that was only looked at", await until(isClosed));

// ── A list, a tag and a person ────────────────────────────────────────────
const list = randomUUID();
await api("PUT", `/api/lists/${list}`, { name: "To pack", ticksOff: true });
for (const [what, path, open, name] of [
  ["a list", `/list/${list}`, "Change this list", "What it is for (optional)"],
  ["a tag", "/tag/autumn", "Change the tag autumn", "What it is for"],
  ["a person", `/thing/${(await api("GET", "/api/things")).find(({ kind }) => kind === "person").id}`, null, "Notes"],
]) {
  await page.goto(`${base}${path}`, { waitUntil: "networkidle" });
  const change = open ? button(open) : page.getByRole("button", { name: /^Change what is known about / }).filter({ visible: true });
  const isShut = async () => (await box(name).count()) === 0;
  await change.click();
  await button("Cancel").click();
  const atOnce = await until(isShut);
  await change.click();
  await box(name).fill("Something I thought about for a while");
  const its = await givesUp(CHANGED, name, isShut);
  say(`${what} is the same: closed at once, or asked about`, atOnce && its === "", atOnce ? its : "it did not close");
}
await page.getByRole("button", { name: /^Change what is known about / }).filter({ visible: true }).click();
await box("Notes").fill("Still thinking");
await button("Cancel").click();
await seen(CHANGED);
await button("Log out").click();
say("logging out asks as well, while it is not answered", await seen("Something you wrote or changed is not saved yet. It is gone when you log out."));
await button("Stay logged in").click();

// ── A page to share ───────────────────────────────────────────────────────
await page.goto(`${base}/day/${day}`, { waitUntil: "networkidle" });
await page.goto(`${base}/shared/new?tag=autumn`, { waitUntil: "networkidle" });
const words = "A few words at the top, if you like";
await box(words).fill("Our street, every year.");
const page1 = await givesUp(CHOSE, words, async () => (await box(words).count()) === 0, "cancel-page");
say("a page to share asks", page1 === "", page1);
await page.goto(`${base}/shared/new?tag=autumn`, { waitUntil: "networkidle" });
say("and begins anew the next time", (await until(async () => (await says(words)) === "")));
await button("Cancel").click();
say("where nothing was written, it is left at once", await until(async () => (await box(words).count()) === 0));

// ── A line of a pasted note ───────────────────────────────────────────────
await page.goto(`${base}/import`, { waitUntil: "networkidle" });
await box("Your note").fill("Books to read:\n- Piranesi\n- The Overstory");
await button("Read it").click();
await button("Change Piranesi").click();
await box("By").fill("Susanna Clarke");
const paste = await givesUp(CHANGED, "By", async () => (await box("By").count()) === 0);
say("so does a line of a pasted note", paste === "", paste);

say(`no errors in the browser${errors.length ? ": " + errors[0] : ""}`, errors.length === 0);
await browser.close();
console.log(failed ? `${failed} failed` : "all ok");
process.exit(failed ? 1 : 0);
