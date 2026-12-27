// "Cancel" stands right beside "Save". It throws away nothing that was typed without asking, and neither does the way back. In a real browser.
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

// ── The way back ──────────────────────────────────────────────────────────
// On a phone, where the end of a form is out of sight while you write at its beginning.
await page.setViewportSize({ width: 412, height: 700 });
const at = (path) => new URL(page.url()).pathname === path;
/** The browser's Back, pressed no quicker than a hand does it, and long enough for a page to go that should not. */
const back = async () => { await page.waitForTimeout(250); await page.goBack(); await page.waitForTimeout(400); };
/** Whether you see it: it is not further down, and nothing lies over it. */
const inSight = (its) => its.evaluate((one) => { const { x, y, width, height } = one.getBoundingClientRect(); return one.contains(document.elementFromPoint(x + width / 2, y + height / 2)); });
const WORDS = "Something I thought about for a while";
const person = (await api("GET", "/api/things")).find(({ kind }) => kind === "person").id;
/** Goes on to a page from the one before it, opens its form and writes something at its beginning. */
async function writes(from, path, form, name) {
  await page.goto(`${base}${from}`, { waitUntil: "networkidle" });
  await page.locator(`a[href="${path}"]`).filter({ visible: true }).first().click();
  if (path === "/import") {
    await box("Your note").fill("Books to read:\n- Piranesi\n- The Overstory");
    await button("Read it").click();
  }
  await page.getByRole("button", { name: form }).filter({ visible: true }).click();
  await box(name).fill(WORDS);
}
/** Presses Back, which has to ask, then again, which goes on, and then gives it up after all. Says what was wrong with any of that. */
async function comesBack(question, name, from, path, picture) {
  await back();
  if (!at(path) || !(await seen(question))) return `it did not ask, and went to ${page.url()}`;
  if (!(await until(() => inSight(button("Go on with it")), 10))) return "it asks out of sight";
  if (picture) await shot(picture);
  await back();
  if (!at(path) || (await visible(question).count()) > 0 || (await says(name)) !== WORDS) return `pressed again, it is at ${page.url()} and says ${await says(name)}`;
  await back();
  if (!(await seen(question))) return `pressed a third time it went to ${page.url()}`;
  await button("Throw it away").click();
  await until(async () => (await box(name).count()) === 0);
  await back();
  return at(from) ? "" : `with that thrown away it went to ${page.url()}`;
}
for (const [what, from, path, form, name, question, picture] of [
  ["a new list", "/", "/lists", /^Make a list/, "Name", WROTE],
  ["a list you have", "/lists", `/list/${list}`, "Change this list", "What it is for (optional)", CHANGED],
  ["a new tag", "/", "/tags", "Make a tag", "What it is for", WROTE],
  ["a tag you have", "/tags", "/tag/autumn", "Change the tag autumn", "What it is for", CHANGED],
  ["a person", "/log", `/thing/${person}`, /^Change what is known about /, "Also called, with commas between", CHANGED, "back-person"],
  ["a line of a pasted note", "/", "/import", "Change Piranesi", "By", CHANGED],
]) {
  await writes(from, path, form, name);
  const its = await comesBack(question, name, from, path, picture);
  say(`Back asks about ${what} too, where you see it: pressed again you go on writing, and thrown away it leads on`, its === "", its);
}
// Of the steps before the page was loaded the router knows nothing.
await page.goto(base, { waitUntil: "networkidle" });
await page.locator('a[href="/lists"]').filter({ visible: true }).first().click();
await page.locator(`a[href="/list/${list}"]`).filter({ visible: true }).first().click();
await button("Change this list").waitFor();
await page.reload({ waitUntil: "networkidle" });
await button("Change this list").click();
await box("What it is for (optional)").fill(WORDS);
const anew = await comesBack(CHANGED, "What it is for (optional)", "/lists", `/list/${list}`);
if (anew === "") await back();
say("it is the same after the page was loaded anew, and every step of the way back is still there", anew === "" && at("/"), anew || page.url());
await writes("/lists", `/list/${list}`, "Change this list", "What it is for (optional)");
await page.getByRole("link", { name: /, back$/ }).filter({ visible: true }).click();
say("so does the arrow at the top", (await seen(CHANGED)) && at(`/list/${list}`), page.url());
await button("Go on with it").click();
await button("Delete").click();
await button("Yes, delete it").waitFor();
await back();
say("Back closes the question whether to delete it, and what you wrote is still there", at(`/list/${list}`) && (await button("Yes, delete it").count()) === 0 && (await says("What it is for (optional)")) === WORDS, page.url());
await button("Delete").click();
await button("Yes, delete it").click();
say("deleted after all, it is gone without another question", (await until(() => at("/lists"))) && (await visible(CHANGED).count()) === 0, page.url());
await page.goto(`${base}/tags`, { waitUntil: "networkidle" });
await page.locator('a[href="/tag/autumn"]').filter({ visible: true }).first().click();
await button("Make a list that fills itself from the tag autumn").click();
await box("Name").fill("Every autumn");
await button("Make the list").click();
await until(() => page.url().includes("/list/"));
await back();
const closed = at("/tag/autumn") && (await box("Name").count()) === 0;
await back();
say("what is saved is asked about no more: one press leads from the new list to its tag, and one on to all tags", closed && at("/tags"), page.url());

// ── While it is being saved ───────────────────────────────────────────────
const packing = randomUUID();
await api("PUT", `/api/lists/${packing}`, { name: "To pack", ticksOff: true });
for (const [what, from, path, form, name, save] of [
  ["a list", "/lists", `/list/${packing}`, "Change this list", "What it is for (optional)", `/api/lists/${packing}`],
  ["a tag", "/tags", "/tag/autumn", "Change the tag autumn", "What it is for", "/api/tags/autumn"],
  ["a person", "/log", `/thing/${person}`, /^Change what is known about /, "Notes", `/api/things/${person}`],
]) {
  let isHeldUp = 0;
  /** Presses "Save", and Back while the server takes its time. Then it gets there or not. */
  const leaves = async (getsThere) => {
    let goOn;
    const inAWhile = new Promise((resolve) => { goOn = resolve; });
    const holdUp = async (route) => {
      if (route.request().method() === "GET") return route.fallback();
      isHeldUp++;
      await inAWhile;
      return getsThere ? route.fallback() : route.abort();
    };
    await page.route(`${base}${save}`, holdUp);
    await button("Save").click();
    await until(() => isHeldUp > 0);
    await back();
    const stayed = at(path) && (await says(name)) === WORDS;
    goOn();
    await page.waitForTimeout(500);
    await page.unroute(`${base}${save}`, holdUp);
    return stayed;
  };
  await writes(from, path, form, name);
  const first = await leaves(false);
  const isStillThere = at(path) && (await says(name)) === WORDS && (await seen("Could not reach the server. Check your connection and try again."));
  say(`leaving while ${what} is being saved waits for that: when it goes wrong, all you wrote is still there and it says so`, first && isStillThere, `it stayed: ${first}, it is at ${page.url()} and says ${await says(name)}`);
  if (!at(path)) await writes(from, path, form, name);
  isHeldUp = 0;
  const second = await leaves(true);
  const isGone = await until(() => at(from));
  await page.goto(`${base}${path}`, { waitUntil: "networkidle" });
  say("and once it is saved, the page is left", second && isGone && (await until(async () => (await page.getByText(WORDS).filter({ visible: true }).count()) > 0)), `it stayed: ${second}, left: ${isGone}`);
}

// ── Closing the tab ───────────────────────────────────────────────────────
const tab = await page.context().newPage();
let asked = 0;
// Whoever is asked stays.
tab.on("dialog", async (dialog) => { if (dialog.type() === "beforeunload") asked++; await dialog.dismiss(); });
const closes = async () => { await tab.close({ runBeforeUnload: true }); await new Promise((resolve) => setTimeout(resolve, 700)); };
const its = (role, name) => tab.getByRole(role, { name }).filter({ visible: true });
await tab.goto(`${base}/lists`, { waitUntil: "networkidle" });
await its("button", /^Make a list/).click();
await its("textbox", /^Name$/).fill(WORDS);
await closes();
say("the browser asks before it closes a tab with a form that has something in it", asked === 1 && !tab.isClosed(), `asked ${asked} times`);
await tab.locator('a[href="/tags"]').filter({ visible: true }).first().click();
await its("button", /^Make a tag$/).waitFor();
await closes();
say("also when you went on to another page meanwhile", asked === 2 && !tab.isClosed(), `asked ${asked} times`);
if (!tab.isClosed()) {
  await tab.goBack();
  const there = await its("textbox", /^Name$/).inputValue();
  await its("button", /^Cancel$/).click();
  await its("button", /^Throw it away$/).click();
  await its("button", /^Make a list/).waitFor();
  await closes();
  say("staying, it is all still there, and thrown away the tab closes at once", there === WORDS && asked === 2 && tab.isClosed(), `it says ${there}, asked ${asked} times`);
}

say(`no errors in the browser${errors.length ? ": " + errors[0] : ""}`, errors.length === 0);
await browser.close();
console.log(failed ? `${failed} failed` : "all ok");
process.exit(failed ? 1 : 0);
