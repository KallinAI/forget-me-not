// Moving something from one list to another in a real browser: two taps from its list, back again, onto a list where it is already, plain words, what is done, and from a thing's own page.
//   node moving.mjs <base> <email> <stack log> <shots folder>
import { randomUUID } from "node:crypto";
import { open } from "./session.mjs";
const [base, email, logFile, shots] = process.argv.slice(2);
const { browser, page } = await open({ base, email, logFile });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await page.setViewportSize({ width: 412, height: 915 });
let shotAt = 0;
const shot = async (name) => { await page.waitForTimeout(150); await page.screenshot({ path: `${shots}/${1300 + shotAt++}-moving-${name}.png` }); };
let failed = 0;
const say = (what, ok, more = "") => { if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok || !more ? "" : `: ${more}`}`); };
const visible = (text, exact = true) => page.getByText(text, { exact }).filter({ visible: true });
const has = async (text, exact = true) => (await visible(text, exact).count()) > 0;
const until = async (test) => { for (let i = 0; i < 50; i++) { if (await test()) return true; await page.waitForTimeout(100); } return false; };
const seen = (text, exact = true) => until(() => has(text, exact));
const button = (name) => page.getByRole("button", { name, exact: true }).filter({ visible: true });
const link = (name) => page.getByRole("link", { name, exact: true }).filter({ visible: true });
const api = (method, path, body) => page.evaluate(async ({ method, path, body }) => {
  const res = await fetch(path, { method, credentials: "include", headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null) };
}, { method, path, body });
const go = (path) => page.goto(`${base}${path}`, { waitUntil: "networkidle" });
/** What a list has on the page, top to bottom: the names, and between them what is said about one that was moved. */
const rows = () => page.evaluate(() => [...document.querySelectorAll('[aria-label], [aria-live="polite"]')].filter((one) => one.offsetParent).flatMap((one) =>
  one.getAttribute("aria-live") ? [one.innerText.replace(/\s*Undo\s*$/, "")] : (/^(?:Change (.+) on this list|Close the choices for (.+))$/.exec(one.getAttribute("aria-label")) ?? []).slice(1).filter(Boolean)));
const reads = async (...names) => { let now = []; const ok = await until(async () => (now = await rows()).join(" | ") === names.join(" | ")); return [ok, now.join(" | ")]; };
/** The lists that are offered for something, as a screen reader says them. */
const offered = (name) => page.evaluate((start) => [...document.querySelectorAll('[role="button"]')].filter((one) => one.offsetParent).map((one) => one.getAttribute("aria-label") ?? "").filter((label) => label.startsWith(start)).map((label) => label.slice(start.length)).join(), `Move ${name} to the list `);
/** Opens what can be done with something. After an undo that is open already, to pick another list. */
const dots = async (name) => { if (!(await button(`Close the choices for ${name}`).count())) await button(`Change ${name} on this list`).click(); };
const inSight = (which) => which.evaluate((one) => { const { top, bottom, left, right } = one.getBoundingClientRect(); return top >= 0 && left >= 0 && bottom <= innerHeight && right <= innerWidth; });

// ── One list, and nowhere to go from it ────────────────────────
await go("/");
const lists = new Map();
const makeList = async (name, more) => { lists.set(name, randomUUID()); await api("PUT", `/api/lists/${lists.get(name)}`, { name, ...more }); };
const on = async (name) => (await api("GET", `/api/lists/${lists.get(name)}`)).json.items;
const named = async (list, name) => (await on(list)).find(({ thing }) => thing.name === name);
const names = async (list) => (await on(list)).map(({ thing }) => thing.name).join();
const books = new Map();
/** Puts a book on the end of a list, as an import does. */
const put = async (list, name, more = {}) => {
  const item = randomUUID();
  const id = books.get(name) ?? randomUUID();
  const newThings = books.has(name) ? [] : [{ id, kind: "work", name, data: { medium: "book" }, allowSameName: true }];
  books.set(name, id);
  const { status, json } = await api("PUT", `/api/lists/${lists.get(list)}/items/${item}`, { thingId: id, newThings, ...more });
  if (status >= 300) throw new Error(`“${name}” is not on “${list}”: ${json?.error}`);
  await api("PATCH", `/api/lists/${lists.get(list)}/items/${item}`, { before: null });
};
const write = (list, line, more = {}) => api("PUT", `/api/lists/${lists.get(list)}/items/${randomUUID()}`, { line, ...more });
const BOOKS = { suggests: { kind: "work", medium: "book" } };
await makeList("To read", { ...BOOKS, ticksOff: true });
const friend = (await api("GET", "/api/things")).json.find(({ kind }) => kind === "person");
await put("To read", "Medium Raw");
await put("To read", "Babel", { note: "The hardcover is at the library" });
await put("To read", "Dune", { note: "The long one, for the summer", suggestedBy: friend.id });
for (const name of ["Emma", "Circe", "Piranesi", "Middlemarch"]) await put("To read", name);
await go(`/list/${lists.get("To read")}`);
await dots("Dune");
say("with one list there is nowhere to move it, and nothing says so", (await seen("Someone else suggested it")) && !(await has("Move to another list")));

// ── Like after an import from Goodreads ────────────────────────
await makeList("Reading now", { ...BOOKS, ticksOff: true });
await makeList("Read", BOOKS);
await makeList("Did not finish", BOOKS);
await makeList("Restaurants to try", { ticksOff: true, suggests: { kind: "place", category: "restaurant" } });
await makeList("For the cabin", { ticksOff: true });
await makeList("Packing", { ticksOff: true });
await makeList("Gifts", { tag: "gift" });
await put("Read", "Kindred");
await put("Read", "Babel", { note: "Loved the footnotes" });
await put("Reading now", "The Road");
await put("Did not finish", "Beloved");

await go(`/list/${lists.get("To read")}`);
await dots("Dune");
say("the dots offer the other lists by name", await seen("Move to another list"));
say("the ones for books and for anything, not this one", (await offered("Dune")) === "Did not finish,For the cabin,Packing,Read,Reading now", await offered("Dune"));
say("they are in sight, so that it takes two taps", await inSight(button("Move Dune to the list Reading now")) && await inSight(button("Move Dune to the list Did not finish")));
await shot("dots");
await button("Other lists").click();
say("the others are one tap further, and none that fills itself", await until(async () => (await offered("Dune")) === "Did not finish,For the cabin,Packing,Read,Reading now,Restaurants to try"), await offered("Dune"));

const before = await named("To read", "Dune");
await button("Move Dune to the list Reading now").click();
say("the list says where it is now, right where it was", ...(await reads("Medium Raw", "Babel", "“Dune” is on “Reading now” now.", "Emma", "Circe", "Piranesi", "Middlemarch")));
await shot("moved");
const there = await named("Reading now", "Dune");
say("it is on top there, with all that was said about it", (await names("Reading now")) === "Dune,The Road" && there.id === before.id && there.note === before.note && there.suggestedBy?.id === friend.id && there.addedAt === before.addedAt);

await button("Put Dune back on To read").click();
say("undo puts it back where it was", ...(await reads("Medium Raw", "Babel", "Dune", "Emma", "Circe", "Piranesi", "Middlemarch")));
say("with everything it had", JSON.stringify(await named("To read", "Dune")) === JSON.stringify(before) && (await names("Reading now")) === "The Road");

// ── All the way, from list to list ─────────────────────────────
await dots("Dune");
await button("Move Dune to the list Reading now").click();
await link("Reading now").click();
say("the name of the list leads there, and it is there already", ...(await reads("Dune", "The Road")));
await dots("Dune");
await button("Move Dune to the list To read").click();
await reads("“Dune” is on “To read” now.", "The Road");
await page.goBack();
say("moved back from there, the first list has it and says nothing more", ...(await reads("Dune", "Medium Raw", "Babel", "Emma", "Circe", "Piranesi", "Middlemarch")));
await dots("Dune");
await button("Move Dune to the list Reading now").click();
await link("Reading now").click();
await dots("Dune");
await button("Move Dune to the list Read").click();
say("from list to list it goes on to the next", ...(await reads("“Dune” is on “Read” now.", "The Road")));
await page.goBack();
say("back on the first list it is still said", ...(await reads("“Dune” is on “Reading now” now.", "Medium Raw", "Babel", "Emma", "Circe", "Piranesi", "Middlemarch")));
await button("Put Dune back on To read").click();
say("and what can no longer be taken back says why", await seen("That is not on this list any more."));

// ── Where it is already ────────────────────────────────────────
await go(`/list/${lists.get("To read")}`);
await dots("Babel");
await button("Move Babel to the list Read").click();
say("one that is there already is moved like any other", ...(await reads("Medium Raw", "“Babel” is on “Read” now.", "Emma", "Circe", "Piranesi", "Middlemarch")));
say("it is there once, in its place, with both notes", (await names("Read")) === "Dune,Kindred,Babel" && (await named("Read", "Babel")).note === "Loved the footnotes\nThe hardcover is at the library", (await named("Read", "Babel"))?.note);
await button("Put Babel back on To read").click();
say("undo puts it back there too", ...(await reads("Medium Raw", "Babel", "Emma", "Circe", "Piranesi", "Middlemarch")));
say("with its own note, and the other one stays", (await named("To read", "Babel")).note === "The hardcover is at the library" && (await names("Read")) === "Dune,Kindred,Babel");

// ── What the server turns down, and an answer that gets lost ───
await put("Read", "Emma", { note: "a".repeat(1500) });
await api("PATCH", `/api/lists/${lists.get("To read")}/items/${(await named("To read", "Emma")).id}`, { note: "b".repeat(1500) });
await dots("Emma");
await button("Move Emma to the list Read").click();
say("what does not work is said there, with what to do", await seen("Shorten one of them first.", false) && (await rows()).includes("Emma"));
await button("Close the choices for Emma").click();
await api("PATCH", `/api/lists/${lists.get("To read")}/items/${(await named("To read", "Emma")).id}`, { note: null });
// The server has done it, and the page never hears of it.
await page.route("**/move", async (route) => { await route.fetch(); await route.abort(); }, { times: 1 });
await dots("Circe");
await button("Move Circe to the list Read").click();
say("without an answer it does not say that it is there", (await seen("Could not reach the server", false)) && (await named("Read", "Circe")) !== undefined && !(await has("“Circe” is on “Read” now.")));
await button("Move Circe to the list Read").click();
say("a second tap gets the answer", ...(await reads("Medium Raw", "Babel", "Emma", "“Circe” is on “Read” now.", "Piranesi", "Middlemarch")));
say("and it is there once", (await names("Read")) === "Circe,Dune,Kindred,Babel,Emma", await names("Read"));
await dots("Middlemarch");
await api("DELETE", `/api/lists/${lists.get("To read")}/items/${(await named("To read", "Middlemarch")).id}`);
await button("Move Middlemarch to the list Read").click();
say("one that was taken off elsewhere is gone, and nothing says it is on the other list", ...(await reads("Medium Raw", "Babel", "Emma", "Piranesi")));
await put("To read", "Middlemarch");

// ── What is done, and the last one on a list ───────────────────
await api("PATCH", `/api/lists/${lists.get("To read")}/items/${(await named("To read", "Piranesi")).id}`, { done: { date: "2026-12-20" } });
await go(`/list/${lists.get("To read")}`);
await button("Show what is done, 1").click();
await dots("Piranesi");
await button("Move Piranesi to the list Read").click();
say("one that is done says so among what is done", ...(await reads("Medium Raw", "Babel", "Emma", "Middlemarch", "“Piranesi” is on “Read” now.")));
await shot("moved-done");
await button("Put Piranesi back on To read").click();
say("and goes back there, still done", ...(await reads("Medium Raw", "Babel", "Emma", "Middlemarch", "Piranesi")));
say("on the day it was", (await named("To read", "Piranesi")).done?.date === "2026-12-20");
const raw = `/api/lists/${lists.get("To read")}/items/${(await named("To read", "Medium Raw")).id}`;
await api("PATCH", raw, { done: { date: "2026-12-10" } });
await go(`/list/${lists.get("To read")}`);
await button("Show what is done, 2").click();
await dots("Medium Raw");
await button("Move Medium Raw to the list Read").click();
say("with others that are done it says so after them", ...(await reads("Babel", "Emma", "Middlemarch", "Piranesi", "“Medium Raw” is on “Read” now.")));
await button("Put Medium Raw back on To read").click();
await reads("Babel", "Emma", "Middlemarch", "Piranesi", "Medium Raw");
await api("PATCH", raw, { done: null });
await go(`/list/${lists.get("Did not finish")}`);
await dots("Beloved");
await button("Move Beloved to the list Read").click();
say("the last one leaves an empty list that still says so", ...(await reads("“Beloved” is on “Read” now.")));
say("and is counted as empty", await seen("Empty"));
await shot("moved-last");
await button("Put Beloved back on Did not finish").click();
say("undo works there too", ...(await reads("Beloved")));

// ── Plain words ────────────────────────────────────────────────
for (const line of ["Socks", "Charger", "Passport"]) await write("For the cabin", line, line === "Charger" ? { note: "The short cable" } : {});
await write("Packing", "charger");
await go(`/list/${lists.get("For the cabin")}`);
await dots("Passport");
say("plain words go with the lists for anything", (await offered("Passport")) === "Packing", await offered("Passport"));
await button("Other lists").click();
say("and can go on the others", await until(async () => (await offered("Passport")) === "Did not finish,Packing,Read,Reading now,Restaurants to try,To read"), await offered("Passport"));
await button("Move Passport to the list Packing").click();
say("a line is moved like a book", ...(await reads("“Passport” is on “Packing” now.", "Charger", "Socks")));
await button("Put Passport back on For the cabin").click();
say("and put back", ...(await reads("Passport", "Charger", "Socks")));
await dots("Charger");
await button("Move Charger to the list Packing").click();
await reads("Passport", "“Charger” is on “Packing” now.", "Socks");
say("one that is there in other letters stays as it is written, with the note", (await names("Packing")) === "charger" && (await named("Packing", "charger")).note === "The short cable", await names("Packing"));
await button("Put Charger back on For the cabin").click();
say("undo has it on both, as before", ...(await reads("Passport", "Charger", "Socks")));
await dots("Charger");
await button("Move Charger to the list Packing").click();
await dots("Socks");
await button("Take Socks off the list").click();
await reads("Passport", "“Charger” is on “Packing” now.");
await button("Put Charger back on For the cabin").click();
say("also when what came after it is gone by then", ...(await reads("Charger", "Passport")));

// ── With the keyboard alone ────────────────────────────────────
const focused = () => page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? "");
await button("Change Passport on this list").focus();
await page.keyboard.press("Enter");
await page.keyboard.press("Tab");
say("the first list is one step from the dots", (await focused()) === "Move Passport to the list Packing", await focused());
await page.keyboard.press("Enter");
await reads("Charger", "“Passport” is on “Packing” now.");
await page.keyboard.press("Tab");
say("then comes the way there", await page.evaluate(() => document.activeElement?.textContent === "Packing"));
await page.keyboard.press("Tab");
say("and undo", (await focused()) === "Put Passport back on For the cabin", await focused());
await page.keyboard.press("Enter");
say("it works with the keyboard", ...(await reads("Charger", "Passport")));

// ── On a thing's own page ──────────────────────────────────────
await put("Read", "Medium Raw");
await go(`/thing/${books.get("Dune")}`);
await button("Move Dune from Read to another list").click();
say("its page asks where to", await seen("Move it from “Read” to which list?"));
say("and offers the same lists", await until(async () => (await offered("Dune")) === "Did not finish,For the cabin,Packing,Reading now,To read"), await offered("Dune"));
await shot("thing");
const onRead = await names("Read");
await button("Move Dune to the list To read").click();
say("it says where it is now", (await seen("“Dune” is on “To read” now.")) && (await until(async () => (await link("Open the list To read").count()) === 1 && (await link("Open the list Read").count()) === 0)));
say("and is there", (await names("To read")).startsWith("Dune,") && !(await named("Read", "Dune")));
await shot("thing-moved");
await button("Put Dune back on Read").click();
say("undo puts it back where it was", await until(async () => (await names("Read")) === onRead) && !(await named("To read", "Dune")) && (await until(async () => (await link("Open the list Read").count()) === 1 && !(await has("“Dune” is on “To read” now.")))));
await go(`/thing/${books.get("Medium Raw")}`);
say("on two lists, each has its own way", await until(async () => (await button("Move Medium Raw from Read to another list").count()) === 1 && (await button("Move Medium Raw from To read to another list").count()) === 1));
await shot("thing-on-two");
await button("Move Medium Raw from To read to another list").click();
await button("Move Medium Raw to the list Read").click();
say("moved onto the other, it is on that one alone", (await seen("“Medium Raw” is on “Read” now.")) && (await until(async () => (await link("Open the list To read").count()) === 0)) && (await names("Read")).split(",").filter((name) => name === "Medium Raw").length === 1);
await button("Put Medium Raw back on To read").click();
say("and undo has it on both again", await until(async () => (await link("Open the list To read").count()) === 1 && (await link("Open the list Read").count()) === 1) && (await names("To read")).startsWith("Medium Raw,"));

// ── On a ranked list ───────────────────────────────────────────
await makeList("Favorite books", { ...BOOKS, ranked: true });
for (const name of ["Kindred", "Beloved", "Circe"]) await put("Favorite books", name);
const ranks = () => page.evaluate(() => [...document.querySelectorAll('[aria-label^="Number "], [aria-label^="About number "]')].filter((one) => one.offsetParent).map((one) => one.getAttribute("aria-label")).join());
await go(`/list/${lists.get("Favorite books")}`);
await dots("Beloved");
await button("Move Beloved to the list Read").click();
say("the others move up when one goes", (await reads("Kindred", "“Beloved” is on “Read” now.", "Circe"))[0] && (await ranks()) === "Number 1,Number 2", await ranks());
await button("Put Beloved back on Favorite books").click();
say("back again it has the place it had, and that is no guess", (await reads("Kindred", "Beloved", "Circe"))[0] && (await ranks()) === "Number 1,Number 2,Number 3", await ranks());
await go(`/list/${lists.get("Read")}`);
await dots("Dune");
await button("Move Dune to the list Favorite books").click();
await link("Favorite books").click();
say("one that is new there is asked about there", (await reads("Kindred", "Beloved", "Circe", "Dune"))[0] && (await ranks()).endsWith("About number 4") && (await has("About here.")) && (await button("Find the place of Dune").count()) === 1, await ranks());
await button("Find the place of Dune").click();
await visible("How was “Dune”?").waitFor();
await dots("Dune");
await button("Move Dune to the list Read").click();
say("and no longer once it is gone from there", (await reads("Kindred", "Beloved", "Circe", "“Dune” is on “Read” now."))[0] && !(await has("How was “Dune”?")));

// ── How it looks ───────────────────────────────────────────────
/** Whatever can be pressed or was said ends before the edge of the page. */
const keepsIn = () => page.evaluate(() => [...document.querySelector("main").querySelectorAll('[role="button"], [role="link"], a, input, textarea, [aria-live="polite"]')].filter((one) => one.offsetParent).filter((one) => { const { left, right } = one.getBoundingClientRect(); return left < 0 || right > innerWidth - 15; }).map((one) => one.getAttribute("aria-label") ?? one.textContent).join(" | "));
const sights = async (name, to = "Reading now") => {
  await go(`/list/${lists.get("To read")}`);
  await dots("Emma");
  await button(`Move Emma to the list ${to}`).waitFor();
  await shot(`${name}-dots`);
  const out = [await keepsIn()];
  await button(`Move Emma to the list ${to}`).click();
  await seen(`“Emma” is on “${to}” now.`);
  await shot(`${name}-moved`);
  out.push(await keepsIn());
  await go(`/thing/${books.get("Emma")}`);
  await button(`Move Emma from ${to} to another list`).click();
  await button("Move Emma to the list To read").waitFor();
  await shot(`${name}-thing`);
  out.push(await keepsIn());
  await button("Move Emma to the list To read").click();
  await seen("“Emma” is on “To read” now.");
  out.push(await keepsIn());
  const all = out.filter(Boolean).join(" | ");
  say(`nothing sticks out: ${name}`, all === "", all);
};
for (const colorScheme of ["light", "dark"]) {
  await page.emulateMedia({ colorScheme });
  for (const [name, width, height] of [["phone", 412, 915], ["computer", 1280, 1000]]) {
    await page.setViewportSize({ width, height });
    await sights(`${name}-${colorScheme}`);
  }
}
await page.emulateMedia({ colorScheme: "light" });
await page.setViewportSize({ width: 320, height: 640 });
const long = "Whatever somebody told me to read one day, for a long winter in the cabin";
await makeList(long, BOOKS);
await sights("narrow-long", long);

const real = errors.filter((e) => !/status of 40[49]|ERR_FAILED/.test(e));
say(`no errors on the page${real.length ? `: ${real.slice(0, 3).join(" | ")}` : ""}`, real.length === 0);
await browser.close();
console.log(failed ? `${failed} FAILED` : "all ok");
process.exit(failed ? 1 : 0);
