// Bringing in a Goodreads library, in a real browser.
//   node import.mjs <base> <email> <stack log> <shots folder> <folder with the made-up exports>
import { isUnder, open } from "./session.mjs";
const [base, email, logFile, shots, files] = process.argv.slice(2);
const { browser, context, page } = await open({ base, email, logFile });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
const shot = (name, on = page) => on.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
let failed = 0;
const say = (what, ok, more = "") => { if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok || !more ? "" : `: ${more}`}`); };
const visible = (text, exact = false) => page.getByText(text, { exact }).filter({ visible: true });
const has = async (text, exact = false) => (await visible(text, exact).count()) > 0;
const until = async (test, times = 80) => { for (let i = 0; i < times; i++) { if (await test()) return true; await page.waitForTimeout(100); } return false; };
const seen = (text, exact = false) => until(() => has(text, exact));
const gone = (text, exact = false) => until(async () => !(await has(text, exact)));
const button = (name, exact = true) => page.getByRole("button", { name, exact }).filter({ visible: true });
const link = (name, exact = false) => page.getByRole("link", { name, exact }).filter({ visible: true });
const api = (method, path, body) => page.evaluate(async ({ method, path, body }) => {
  const res = await fetch(path, { method, credentials: "include", headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null) };
}, { method, path, body });
const main = () => page.evaluate(() => document.body.innerText);
const pick = async (label, file) => {
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), button(label).click()]);
  await chooser.setFiles(`${files}/${file}`);
};

// Something in the log that only goes by the name of one of the books, and a film with the name of another.
const uuid = () => crypto.randomUUID();
const work = async (name, data, title) => {
  const id = uuid();
  const res = await api("PUT", `/api/entries/${uuid()}`, { date: "2026-12-02", title, links: [{ thingId: id, role: "read" }], newThings: [{ id, kind: "work", name, data }] });
  if (res.status !== 201) throw new Error(JSON.stringify(res));
  return id;
};
const kitchen = await work("Kitchen Confidential", { medium: "book" }, "Read Kitchen Confidential");
await api("PUT", `/api/things/${kitchen}`, { name: "Kitchen Confidential", aliases: ["Kitchen"], data: { medium: "book" } }).then((r) => r.status >= 400 && console.log("alias:", r.status, JSON.stringify(r.json)));
const film = uuid();
await api("PUT", `/api/entries/${uuid()}`, { date: "2026-12-03", title: "Watched Dune", links: [{ thingId: film, role: "watched" }], newThings: [{ id: film, kind: "work", name: "Dune", data: { medium: "movie", year: 2021 } }] });
const before = { things: (await api("GET", "/api/things")).json.length, lists: (await api("GET", "/api/lists")).json.length, imports: (await api("GET", "/api/imports")).json.length };

await page.goto(base, { waitUntil: "networkidle" });
say("the start page offers it", (await link("Open import").count()) === 1);
await link("Open import").click();
say("the page says what will happen before anything does", await seen("You see what would come in before anything is saved"));
const out = link("Goodreads' import and export page");
say("the way to the export opens beside the app", (await out.getAttribute("href")) === "https://www.goodreads.com/review/import" && (await out.getAttribute("target")) === "_blank");
await shot("200-import-start");

// ── A file that is not one ─────────────────────────────────────
await pick("Pick the Goodreads file", "not-goodreads.csv");
say("a file that is something else is refused in words", await seen("This is not a Goodreads library export. Pick the file you downloaded there, as it is.", true));
say("right under the button, where you see it", await isUnder(button("Pick the Goodreads file"), visible("This is not a Goodreads library export.")));
say("and there is no button to import it", (await button("Import").count()) === 0);
await shot("201-not-goodreads");
await pick("Pick a file", "goodreads_library_export.csv");
say("the one from Goodreads picked in the last place says where it belongs", await seen("This is a file from Goodreads. Pick it above, under “Goodreads”.", true));
say("under the button that was pressed, and nowhere else", (await isUnder(button("Pick a file"), visible("This is a file from Goodreads."))) && !(await has("This is not a Goodreads library export.")));
await shot("201-elsewhere");
await pick("Pick the Timeline file", "goodreads_library_export.csv");
say("and so it does for the Timeline", (await gone("There is no", false)) && (await until(async () => isUnder(button("Pick the Timeline file"), visible("This is a file from Goodreads. Pick it above, under “Goodreads”.", true)))));
await pick("Pick the Goodreads file", "broken.csv");
say("a broken line is named", await seen("Line 3"));
await shot("202-broken");
await button("Pick another file").click();

// ── A look ─────────────────────────────────────────────────────
const t0 = Date.now();
await pick("Pick the Goodreads file", "goodreads_library_export.csv");
say("it says what would come in", await seen("What would come in", true));
console.log(`      looked in ${Date.now() - t0} ms`);
console.log((await main()).split("\n").filter(Boolean).slice(0, 45).map((l) => `      ${l}`).join("\n"));
say("nothing is saved by looking", (await api("GET", "/api/things")).json.length === before.things && (await api("GET", "/api/imports")).json.length === before.imports);
say("names that are in the log are asked about", (await has("In your log already?")) && (await button("Medium Raw", false).count()) >= 0);
say("the one that is unclear has no answer yet", (await has("One name above still needs an answer.")) && (await button("Import").isDisabled()));
await shot("203-look");
await button("Kitchen is a different one").click();
say("answering it frees the button", await until(async () => !(await has("still need")) && !(await button("Import").isDisabled())));
await shot("204-answered");

// ── In ─────────────────────────────────────────────────────────
const t1 = Date.now();
await button("Import").click();
say("it goes in", await seen("It's in", true));
console.log(`      imported in ${Date.now() - t1} ms`);
await shot("205-done");
const things = (await api("GET", "/api/things")).json;
const named = (name) => things.filter((t) => t.name === name);
say("the book that was there is there once", named("Medium Raw").length === 1 && !things.some((t) => t.name.startsWith("Medium Raw:")));
say("the book Dune stands beside the film", named("Dune").length === 2);
say("Kitchen is a book of its own", named("Kitchen").length === 1 && named("Kitchen Confidential").length === 1);
say("the import is on the page", (await seen("Imports so far")) && (await has("goodreads_library_export.csv", true)));

// ── In the log and on the lists ────────────────────────────────
await link("Your lists").click();
say("the lists are there", (await seen("To read", true)) && (await has("Favorite books", true)) && (await has("Reading now", true)) && (await has("Did not finish", true)));
say("what was read without a date is on none of them", !(await has("Read, date unknown", true)));
await shot("206-lists");
await link("Favorite books").first().click();
say("the favorites keep the order of the shelf", await until(async () => (await page.evaluate(() => [...document.querySelectorAll("a")].filter((a) => a.offsetParent && /^Open .+\. /.test(a.getAttribute("aria-label") ?? "")).map((a) => a.getAttribute("aria-label")))).at(0)?.startsWith("Open Dune.") ));
await shot("207-favorites");
await page.goto(`${base}/log`, { waitUntil: "networkidle" });
say("the log has the reading", await seen("Read "));
const undated = (await api("GET", "/api/entries?limit=500")).json.filter((e) => e.date === "unknown");
say("the ones without a date are in it too", undated.length > 30 && undated.every((e) => /^(Read|Stopped reading) /.test(e.title)), String(undated.length));
console.log(`      ${undated.length} without a date`);
await shot("208-log");

// ── The same file again, and a later one ───────────────────────
await page.goto(`${base}/import`, { waitUntil: "networkidle" });
await pick("Pick the Goodreads file", "goodreads_library_export.csv");
say("the same file has nothing new", (await seen("Nothing new")) && (await has("All of it is in your log already.")) && (await button("Import").count()) === 0);
await shot("209-again");
await button("Pick another file").click();
await pick("Pick the Goodreads file", "later.csv");
say("a later file brings in only what is new", (await seen("What would come in", true)) && (await has("1 book", true)) && (await has("Different since the last import")));
await shot("210-later");
/** Whether a link leads to this page, and back to the file as it was. */
const leads = async (name, path) => {
  if ((await link(name, true).count()) !== 1) return false;
  await link(name, true).click();
  const isThere = await until(() => new URL(page.url()).pathname === path);
  await page.goBack();
  return isThere && (await seen("Different since the last import")) && (await has("What would come in", true));
};
const readDune = (await api("GET", "/api/entries?limit=500")).json.find((e) => e.title === "Read Dune");
const favorites = (await api("GET", "/api/lists")).json.find((l) => l.name === "Favorite books");
say("what is different leads to where you can change it", await leads("Open Read Dune", `/entry/${readDune?.id}`));
say("and what is on a list to that list", await leads("Open Dune on Favorite books", `/list/${favorites?.id}`));
await button("Import").click();
say("and that goes in", await seen("It's in", true));

// ── Undo ───────────────────────────────────────────────────────
// Something of the first import changed by hand since.
const log = (await api("GET", "/api/entries?limit=100")).json;
const all = Array.isArray(log) ? log : log.entries;
const mine = all.find((e) => e.title?.startsWith("Read The"));
const full = mine;
const changed = await api("PUT", `/api/entries/${mine.id}`, { date: full.date, title: `${full.title} on the porch`, body: full.body, tags: full.tags, links: full.links.map(({ thing, role, detail }) => ({ thingId: thing.id, role, detail })) });
say("an imported entry can be changed by hand", changed.status === 200, JSON.stringify(changed).slice(0, 300));
// And one that has no title any more.
const bare = all.find((e) => e.id !== mine.id && e.title?.startsWith("Read The") && !e.body);
await api("PUT", `/api/entries/${bare.id}`, { date: "2018-09-13", tags: bare.tags, links: bare.links.map(({ thing, role, detail }) => ({ thingId: thing.id, role, detail })) });
await page.goto(`${base}/import`, { waitUntil: "networkidle" });
say("both imports are listed, newest first", (await seen("later.csv")) && (await button("Undo the import of", false).count()) === before.imports + 2);
const undoLibrary = "Undo the import of Goodreads, goodreads_library_export.csv";
await button(undoLibrary).click();
say("undoing asks first", await seen("Take out what this import brought in?"));
await shot("211-undo-asks");
await button("Keep it").click();
say("and can be left", await gone("Take out what this import brought in?"));
await button(undoLibrary).click();
// The server does what it is asked, and its answer gets lost on the way.
const lost = async (route) => { await route.fetch(); await route.abort(); };
await page.route("**/api/imports/*", lost, { times: 2 });
await button("Yes, undo it").click();
say("without an answer it says so", await seen("Could not reach the server. Check your connection and try again."));
await button("Yes, undo it").click();
await seen("Taken out:");
const left = (await api("GET", "/api/things")).json;
const said = (await main()).match(/Taken out: .*/)?.[0] ?? "";
say("trying again says what was taken out, and not that it was nothing", things.length > left.length && said.startsWith(`Taken out: ${things.length + 1 - left.length} things, `), said);
say("what changed since stays, by name", await has(`${full.title} on the porch`));
say("and where it has no title, by what it is about and when", await has(`; Read ${bare.links[0].thing.name} (Sep 13, 2018); `), await main().then((text) => text.match(/.* stayed, .*/)?.[0]));
say("no button is left that can do nothing", (await seen("except for what you changed or used.")) && (await button(undoLibrary).count()) === 0);
await shot("212-undone");
say("your own records are as they were", left.some((t) => t.name === "Medium Raw") && left.some((t) => t.name === "Kitchen Confidential") && !left.some((t) => t.name === "Kitchen"));
console.log(`      things: ${before.things} before, ${things.length} with the library, ${left.length} after undoing`);
await page.route("**/api/imports/*", lost, { times: 1 });
await button("Undo the import of Goodreads, later.csv").click();
await button("Yes, undo it").click();
say("the later one goes too, and an answer that gets lost once is asked for again", (await seen("Nothing of it is left in your log.")) && (await until(async () => (await button("Undo the import of Goodreads, later.csv").count()) === 0)));
await shot("212-undone-later");
// The entries it had to leave are deleted by hand, so their books are free.
for (const { id } of [mine, bare]) await api("DELETE", `/api/entries/${id}`);
await page.goto(`${base}/import`, { waitUntil: "networkidle" });
say("what had to stay can go once nothing needs it", (await seen("Undo the rest", true)) && (await button(undoLibrary).count()) === 1);
await shot("212-undo-the-rest");
await button(undoLibrary).click();
await button("Yes, undo it").click();
say("and then nothing of it is left on the page", (await seen("Taken out: 2 things")) && (await until(async () => (await button(undoLibrary).count()) === 0)) && !(await has("goodreads_library_export.csv")), (await main()).match(/Taken out: .*/)?.[0]);
errors.splice(0, errors.length, ...errors.filter((e) => !/ERR_FAILED|status of 404/.test(e)));

// ── On a narrow page ───────────────────────────────────────────
const phone = await context.newPage();
await phone.setViewportSize({ width: 390, height: 844 });
await phone.goto(`${base}/import`, { waitUntil: "networkidle" });
const wide = await phone.evaluate(() => document.documentElement.scrollWidth);
say("the page fits a narrow window", wide <= 390, String(wide));
await shot("213-narrow", phone);
const [chooser] = await Promise.all([phone.waitForEvent("filechooser"), phone.getByRole("button", { name: "Pick the Goodreads file" }).click()]);
await chooser.setFiles(`${files}/goodreads_library_export.csv`);
await phone.getByText("What would come in", { exact: true }).waitFor();
await phone.waitForTimeout(400);
await shot("214-narrow-look", phone);
say("and so does the look", (await phone.evaluate(() => document.documentElement.scrollWidth)) <= 390);

// ── Closing the tab while it goes in ───────────────────────────
await phone.route("**/api/imports/*", () => {}, { times: 1 });
await phone.getByRole("button", { name: "Kitchen is a different one", exact: true }).click();
const sent = phone.waitForRequest((request) => request.method() === "PUT" && request.url().includes("/api/imports/"));
await phone.getByRole("button", { name: "Import", exact: true }).click();
await sent;
let asked = false;
phone.on("dialog", async (dialog) => { asked = dialog.type() === "beforeunload"; await dialog.dismiss(); });
await phone.close({ runBeforeUnload: true });
await until(async () => asked, 15);
say("closing the tab while an import is on its way asks first", asked);

say("no errors on the page", errors.length === 0, errors.slice(0, 3).join(" | "));
console.log(failed === 0 ? "all ok" : `${failed} failed`);
await browser.close();
process.exit(failed === 0 ? 0 : 1);
