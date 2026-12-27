// Pasting a note with lists, looking it over, and importing it, in a real browser.
//   node paste.mjs <base> <email> <stack log> <shots folder>
import { isUnder, open } from "./session.mjs";
const [base, email, logFile, shots] = process.argv.slice(2);
const { browser, context, page } = await open({ base, email, logFile });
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
await box("Your note").fill("We went to the park and it was nice.");
await button("Read it").click();
say("without a list or a date it says so", await seen("There is no list and no date in this text."));
say("right under the button, where you see it", await isUnder(button("Read it"), visible("There is no list and no date in this text.")));
await shot("nothing-to-read");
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

// ── Just words ─────────────────────────────────────────────────
await box("Your note").fill("packing list austin\ncharger\npassport\nsunscreen ✓");
await button("Read it").click();
say("it asks what is to be packed", await seen("What are these?", true));
await button("Just words").click();
say("plain words are something to tick off", (await button("Still to do").getAttribute("aria-pressed")) === "true" && (await box("Makes a list called").inputValue()) === "packing list austin");
say("what is ticked off already stays out, and that is said", await has("1 is ticked off already, so it stays out. “Just a list” takes it too.", true));
say("they come in", await seen("2 on a new list, “packing list austin”", true));
await shot("words");
await button("Just a list").click();
say("all of them do as just a list", await seen("3 on a new list, “packing list austin”", true));
await button("Import").click();
await seen("It's in", true);
say("what was taken out before is not said any longer", await gone("Taken out:"));
say("and are on it as they were written", JSON.stringify((await items("packing list austin"))?.map(({ line }) => line)) === JSON.stringify(["charger", "passport", "sunscreen"]), JSON.stringify((await items("packing list austin"))?.map(({ line }) => line)));
await button("Import something else").click();

// ── Lines that are easily read wrongly ─────────────────────────
await box("Your note").fill(`Books 2023
✓ Klara and the Sun
~~Infinite Jest~~
✓ Piranesi

Movies watched
Mission: Impossible – Dead Reckoning Part One 6.5/10
Past Lives 9/10

Restaurants to try
Kasama
*** Dana says it's great

Birthdays
- Dana 5/6
wifi password at cabin: larch-otter-22`);
await button("Read it").click();
await seen("What would come in", true);
const onThem = (await page.getByRole("button", { name: /^Change / }).filter({ visible: true }).evaluateAll((all) => all.map((one) => one.getAttribute("aria-label").replace("Change ", "")))).join(" | ");
say("what is crossed out is a book of its own, and a title keeps its dash", onThem === "Klara and the Sun | Infinite Jest | Piranesi | Mission: Impossible – Dead Reckoning Part One | Past Lives | Kasama | Dana", onThem);
say("what somebody says of a restaurant is a remark on it", (await seen("Dana says it's great", true)) && !(await has("* Dana says it's great")));
say("a password among birthdays is nobody", (await seen("1 line stays out. It reads like a remark.", true)) && (await has("wifi password at cabin: larch-otter-22", true)));
await shot("lines");
await button("Back to the note").click();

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
const toTheo = page.getByRole("link", { name: "Open Theo", exact: true }).filter({ visible: true });
const leads = (await toTheo.count()) === 1;
if (leads) await toTheo.click();
say("with the way to his page", leads && (await until(() => page.url().endsWith(`/thing/${people.Theo.id}`))) && (await seen("Birthday Oct 3")));
await api("PUT", `/api/things/${people.Theo.id}`, { name: "Theo", data: { birthday: "10-02" } });
if (leads) await page.goBack();
say("what you put right there counts when you are back", (await gone("Different in your log")) && (await has("What would come in", true)));
await api("PUT", `/api/things/${people.Theo.id}`, { name: "Theo", data: { birthday: "10-03" } });
await button("Import").click();
await seen("It's in", true);
const born = async () => [await birthday("Dana"), await birthday("Theo"), ...(await api("GET", "/api/things")).json.flatMap(({ name, data }) => (name === "Grandma Jo" ? [data.birthday] : []))].join(", ");
say("hers are on their pages, and his stays as it was", (await born()) === "1988-05-06, 10-03, 1941-03-14", await born());
await button("Undo the import of Your notes, Birthdays").click();
await button("Yes, undo it").click();
say("an undo takes them off again", (await seen("Taken out: 2 birthdays.", true)) && (await born()) === "none, 10-03, 03-14", await born());
say("and the page does not say any longer that they are in", (await gone("It's in", true)) && (await has("Undone", true)));
await button("Import something else").click();

// ── Left half done ─────────────────────────────────────────────
const HALF = `Books to read
- The Overstory by Richard Powers
- Piranesi

Stuff
- Heat

6/2 - lunch with Dana at Joe's
6/3 - long walk with Theo`;
await box("Your note").fill(HALF);
await button("Read it").click();
await button("Leave out The Overstory").click();
await button("Change Piranesi").click();
await box("By").fill("Susanna Clarke");
await button("Done").click();
await button("Films").last().click();
await box("Makes a list called").last().fill("Best films");
await box("Makes a list called").last().blur();
await box("Jun 2 of the year").fill("2019");
await button("Go on").click();
await button("Correct Theo").click();
await box("Name of this person").fill("Theodore");
await button("Change it everywhere").click();
await button("Leave out Jun 2, 2019").click();
/** What of all that is not on the page. */
const lost = async () => {
  const names = await box("Makes a list called").all();
  const there = {
    "the line left out": (await button("Change Piranesi").count()) === 1 && (await button("Change The Overstory").count()) === 0,
    "who made it": await has("by Susanna Clarke", true),
    "what is on a list, and its name": names.length > 0 && (await names.at(-1).inputValue()) === "Best films",
    "the name": await has("with Theodore · in person", true),
    "the day left out": await has("Jun 2, 2019 is left out"),
  };
  return Object.entries(there).filter(([, is]) => !is).map(([what]) => what).join(", ");
};
const nothingLost = async () => { await until(async () => (await lost()) === "", 40); return lost(); };
say("a note is put right", (await nothingLost()) === "", await lost());
const spoken = (name) => page.getByRole("link", { name, exact: true }).filter({ visible: true });
await spoken("Open connections").click();
await spoken("Open import and export").click();
say("after another page all of that is still there", (await nothingLost()) === "", await lost());
await shot("kept");
if (await button("Back to the note").count()) await button("Back to the note").click();
say("so is the note", (await box("Your note").inputValue()) === HALF);
await shot("back-at-the-note");
await box("Your note").fill(HALF.replace("- Heat", "- Heat\n- Ran"));
await button("Read it").click();
say("the year that was said is in its box when the note is read again", (await box("Jun 2 of the year").inputValue()) === "2019", await box("Jun 2 of the year").inputValue());
await box("Jun 2 of the year").fill("2019");
await button("Go on").click();
say("only what was changed in the note is read anew", (await nothingLost()) === "" && (await seen("2 on a new list, “Best films”")), await lost());
// Somebody can be gone from the log by the time you come back to the question about them.
await button("Correct Theodore").click();
await box("Name of this person").fill("Theo");
await button("Change it everywhere").click();
await button("Theo is the same as Theo (October 3)").click();
await spoken("Open connections").click();
await api("DELETE", `/api/entries/${(await api("GET", "/api/entries?limit=100")).json.find((one) => one.title === "Dinner with Dana and Theo").id}`);
say("Theo is taken out of the log", (await api("DELETE", `/api/things/${people.Theo.id}`)).status < 300);
await spoken("Open import and export").click();
say("and the note can still come in", (await seen("What would come in", true)) && !(await has("This file cannot come in as it is")) && !(await button("Import").isDisabled()));
await button("Import").click();
await seen("It's in", true);
await button("Import something else").click();
say("what came in is not kept any longer", (await box("Your note").inputValue()) === "");
let letGo = () => {};
await page.route("**/api/imports/notes/read", async (route) => { await new Promise((go) => { letGo = go; }); await route.continue(); }, { times: 1 });
await box("Your note").fill("6/5/2019 - lunch with Omar at Joe's\n6/6/2019 - coffee with Nell");
await button("Read it").click();
await seen("Reading 1 of 2");
await spoken("Open connections").click();
letGo();
await spoken("Open import and export").click();
say("a note goes on being read while you are on another page", (await seen("with Nell · in person", true)) && (await gone("Reading ")) && !(await has("not read yet")));
await button("Back to the note").click();

/** Whether another tab asks before it closes, after some steps in it. */
const asksFirst = async (steps) => {
  const other = await context.newPage();
  other.setDefaultTimeout(8000);
  await other.goto(`${base}/import`, { waitUntil: "networkidle" });
  await steps(other);
  let asked = false;
  other.on("dialog", async (dialog) => { asked = dialog.type() === "beforeunload"; await dialog.dismiss(); });
  await other.close({ runBeforeUnload: true });
  for (let i = 0; i < 15 && !asked && !other.isClosed(); i++) await page.waitForTimeout(100);
  if (!other.isClosed()) await other.close();
  return asked;
};
const press = (other, name) => other.getByRole("button", { name, exact: true }).click();
const paste = (other) => other.getByLabel("Your note", { exact: true }).fill("Films to see\n- Tampopo");
say("closing the tab with a note in it asks first", await asksFirst(paste));
say("and does not once it is in", !(await asksFirst(async (other) => {
  await paste(other);
  await press(other, "Read it");
  await press(other, "Import");
  await other.getByText("It's in", { exact: true }).waitFor();
})));

await page.setViewportSize({ width: 390, height: 844 });
await box("Your note").fill(NOTE);
await button("Read it").click();
await seen("This is how your note was read.");
await page.waitForTimeout(300);
say("nothing sticks out on a narrow page", await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
await shot("narrow");

// ── A link that is longer than the page ──
const LINK = "https://example.test/a/very/long/link/without/any/spaces/abcdefghijklmnopqrstuvwxyz0123456789abcdefghijklmnopqrstuvwxyz0123456789";
/** The buttons whose names begin like this, and those of them that are not all on the page. */
const offPage = async (name) => {
  const all = await button(name, false).all();
  const boxes = await Promise.all(all.map((one) => one.boundingBox()));
  return { all: all.length, off: boxes.filter((its) => !its || its.x < 0 || its.x + its.width > 390).length };
};
await button("Back to the note").click();
await box("Your note").fill(`To read\n- ${LINK}\n- Dune\n\n5/12/19 - ${LINK}`);
await button("Read it").click();
await seen("This is how your note was read.");
await until(async () => !(await has("Not read yet")));
await page.waitForTimeout(300);
const [change, leave] = [await offPage("Change "), await offPage("Leave ")];
say("a link that is longer than the page pushes no button off it", change.all >= 3 && leave.all >= 3 && change.off + leave.off === 0, JSON.stringify([change, leave]));
await shot("narrow-link");
say("no errors in the page", errors.length === 0, errors.join(" | ").slice(0, 400));
console.log(failed ? `${failed} FAILED` : "all ok");
await browser.close();
process.exit(failed ? 1 : 0);
