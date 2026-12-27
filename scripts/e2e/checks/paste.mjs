// Pasting a note with lists, looking it over, and importing it, in a real browser.
//   node paste.mjs <base> <email> <stack log> <shots folder>
import { open } from "./session.mjs";
const [base, email, logFile, shots] = process.argv.slice(2);
const { browser, page } = await open({ base, email, logFile });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
let shotAt = 0;
const shot = async (name) => { await page.screenshot({ path: `${shots}/${300 + shotAt++}-${name}.png`, fullPage: true }); };
let failed = 0;
const say = (what, ok, more = "") => { if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok || !more ? "" : `: ${more}`}`); };
const visible = (text, exact = false) => page.getByText(text, { exact }).filter({ visible: true });
const has = async (text, exact = false) => (await visible(text, exact).count()) > 0;
const until = async (test, times = 80) => { for (let i = 0; i < times; i++) { if (await test()) return true; await page.waitForTimeout(100); } return false; };
const seen = (text, exact = false) => until(() => has(text, exact));
const gone = (text, exact = false) => until(async () => !(await has(text, exact)));
const button = (name, exact = true) => page.getByRole("button", { name, exact }).filter({ visible: true });
const box = (label) => page.getByLabel(label, { exact: true }).filter({ visible: true });
const api = (method, path, body) => page.evaluate(async ({ method, path, body }) => {
  const res = await fetch(path, { method, credentials: "include", headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null) };
}, { method, path, body });
const lists = async () => (await api("GET", "/api/lists")).json;
const items = async (name) => { const list = (await lists()).find((one) => one.name === name); return list ? (await api("GET", `/api/lists/${list.id}`)).json.items : null; };

const NOTE = `Books to read:
- The Overstory by Richard Powers
- Piranesi – Susanna Clarke
- [x] Circe (Madeline Miller) - read May 2023
- [x] Normal People
- Medium Raw

Favorite restaurants
1. Kasama - get the longanisa
2. Avec, West Loop
3. Pequod's (deep dish)

Groceries
- milk

Top 5
1. Heat
2. Past Lives (2023)
Need to rewatch all of these soon.

Birthdays
Grandma Jo - March 14`;

// A list to read there is already, so that the books go on it.
const uuid = () => crypto.randomUUID();
await api("PUT", `/api/lists/${uuid()}`, { name: "To read", ticksOff: true, suggests: { kind: "work", medium: "book" } });
const before = { things: (await api("GET", "/api/things")).json.length, lists: (await lists()).length };

await page.goto(`${base}/import`, { waitUntil: "networkidle" });
say("the page offers it", await seen("Your notes", true));
await box("Your note").fill("just some words");
await button("Read it").click();
await page.waitForTimeout(300);
console.log("      one line of words:", (await has("There is no list and no date in this text")) ? "refused" : "taken as a list");
if (await button("Back to the note").count()) await button("Back to the note").click();
await box("Your note").fill(NOTE);
await shot("paste");
const t0 = Date.now();
await button("Read it").click();
say("the lists are there", await seen("This is how your note was read."));
console.log(`      read in ${Date.now() - t0} ms`);
await shot("read");
const text = await page.evaluate(() => document.body.innerText);
console.log(text.split("\n").filter(Boolean).slice(0, 110).map((l) => `      ${l}`).join("\n"));
say("books go on the list there is", (await box("Goes on your list").inputValue()) === "To read");
say("it asks what groceries are", await has("Say what is on “Groceries”, or leave it out."));
say("nothing can come in before that", (await button("Import").count()) === 0);
await button("Leave out Groceries").click();
say("the next one that is unclear is asked about", await seen("Say what is on “Top 5”, or leave it out."));
const films = button("Films").last();
await films.click();
say("then it says what would come in", await seen("What would come in", true));
say("a sentence stays out and says so", (await has("1 line stays out. It reads like a remark.")) && (await has("Need to rewatch all of these soon.")));

// ── Putting a line right ───────────────────────────────────────
await button("Change Kasama").click();
await box("City or neighborhood").fill("Chicago");
await box("Suggested by").fill("Dana");
await shot("change");
await button("Done").click();
say("a line can be put right", await seen("in Chicago · suggested by Dana · get the longanisa"));
await button("Leave out Piranesi").click();
say("a line can be left out", await until(async () => (await button("Change Piranesi").count()) === 0));
await box("Makes a list called").last().fill("Best films");
await box("Makes a list called").last().blur();
say("a list can be named", await seen("5 on a new list, “Best films”") || await seen("2 on a new list, “Best films”"));
await page.waitForTimeout(600);
await shot("look");
console.log((await page.evaluate(() => document.body.innerText)).split("\n").filter((l) => /on a new list|on your list|entry|people|books|Birth|already|answer/.test(l)).map((l) => `      ${l}`).join("\n"));

// ── In ─────────────────────────────────────────────────────────
say("a name that is there is asked about", (await has("In your log already?")));
const importIt = button("Import");
say("the button is ready", await until(async () => (await importIt.count()) === 1 && !(await importIt.isDisabled())));
await importIt.click();
say("it goes in", await seen("It's in", true));
await shot("done");
const names = async (list) => (await items(list))?.map((item) => `${item.thing.name}${item.note ? ` (${item.note})` : ""}${item.suggestedBy ? ` from ${item.suggestedBy.name}` : ""}`);
console.log("      To read:", JSON.stringify(await names("To read")));
console.log("      Favorite restaurants:", JSON.stringify(await names("Favorite restaurants")));
console.log("      Best films:", JSON.stringify(await names("Best films")));
say("what is still to read is on the list", JSON.stringify(await names("To read")) === JSON.stringify(["The Overstory", "Medium Raw"]));
say("what was ticked off without a date is an entry without one", (await api("GET", "/api/entries?limit=100")).json.some((one) => one.title === "Read Normal People" && one.date === "unknown"));
const entry = (await api("GET", "/api/entries?limit=100")).json.find((one) => one.title === "Read Circe");
say("what was read in May 2023 is an entry", entry?.date === "2023-05", JSON.stringify(entry)?.slice(0, 200));
const jo = (await api("GET", "/api/things")).json.find((one) => one.name === "Grandma Jo");
console.log("      Grandma Jo:", JSON.stringify(jo?.data));
say("the import is listed by what was pasted", await seen("Books to read, Favorite restaurants"));

// ── The same note again ────────────────────────────────────────
await button("Import something else").click();
await box("Your note").fill(NOTE);
await button("Read it").click();
await seen("This is how your note was read.");
await button("Leave out Groceries").click();
await button("Leave out Top 5").click();
await seen("What would come in", true).catch(() => {});
await page.waitForTimeout(800);
await shot("again");
console.log((await page.evaluate(() => document.body.innerText)).split("\n").filter((l) => /Nothing new|All of it|not the same|came in before|→|on your list|on a new list/.test(l)).map((l) => `      again: ${l}`).join("\n"));
say("only what was left out is new the second time", await has("1 on your list, “To read”"));
await button("Back to the note").click();

// ── Undo ───────────────────────────────────────────────────────
await button("Undo the import of Your notes", false).first().click();
await button("Yes, undo it").click();
say("it can be undone", await seen("Taken out:"));
const after = { things: (await api("GET", "/api/things")).json.length, lists: (await lists()).length };
say("and then all is as before", after.things === before.things && after.lists === before.lists, JSON.stringify({ before, after }));

// ── Birthdays of people who are in the log already ─────────────
const people = { Dana: { id: uuid(), data: {} }, Theo: { id: uuid(), data: { birthday: "10-03" } } };
await api("PUT", `/api/entries/${uuid()}`, {
  date: "2026-12-04",
  title: "Dinner with Dana and Theo",
  newThings: Object.entries(people).map(([name, { id, data }]) => ({ id, kind: "person", name, data })),
  links: Object.values(people).map(({ id }) => ({ thingId: id, role: "with", detail: { medium: "in_person" } })),
});
const birthday = async (name) => (await api("GET", "/api/things")).json.find((one) => one.id === people[name].id)?.data.birthday ?? "none";
await box("Your note").fill("Birthdays\nDana: May 6, 1988\nTheo - Oct 2\nGrandma Jo: March 14, 1941");
await button("Read it").click();
say("an empty birthday is filled in, and it says whose", await seen("2 birthdays for people you have already: Dana (May 6, 1988) and Grandma Jo (Mar 14, 1941)", true));
const jos = button("Grandma Jo is the same as Grandma Jo (grandmother, March 14)");
say("the same day with a year is the same person", (await jos.getAttribute("aria-pressed")) === "true");
say("two of one name are told apart by their birthdays", (await has("Theo (October 2)", true)) && (await has("The same as Theo (October 3)", true)));
await button("Theo is the same as Theo (October 3)").click();
say("another birthday than the one there is shown", (await seen("Different in your log", true)) && (await has("Birthday: October 3 → October 2", true)));
await shot("birthdays");
await button("Import").click();
await seen("It's in", true);
const born = async () => [await birthday("Dana"), await birthday("Theo"), ...(await api("GET", "/api/things")).json.flatMap(({ name, data }) => (name === "Grandma Jo" ? [data.birthday] : []))].join(", ");
say("hers are on their pages, and his stays as it was", (await born()) === "1988-05-06, 10-03, 1941-03-14", await born());
await button("Import something else").click();
await button("Undo the import of Your notes, Birthdays").click();
await button("Yes, undo it").click();
say("an undo takes them off again", (await seen("Taken out: 2 birthdays.", true)) && (await born()) === "none, 10-03, 03-14", await born());

await page.setViewportSize({ width: 390, height: 844 });
await box("Your note").fill(NOTE);
await button("Read it").click();
await seen("This is how your note was read.");
await page.waitForTimeout(300);
say("nothing sticks out on a narrow page", await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
await shot("narrow");
say("no errors in the page", errors.length === 0, errors.join(" | ").slice(0, 400));
console.log(failed ? `${failed} FAILED` : "all ok");
await browser.close();
process.exit(failed ? 1 : 0);
