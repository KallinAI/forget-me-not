// Writing entries by hand in a real browser: new people and places, the "is this the same one?" question, what is filled in, editing and deleting.
//   node by-hand.mjs <base> <email> <stack log> <shots folder>
import { readFileSync } from "node:fs";
import { open } from "./session.mjs";
const [base, email, logFile, shots] = process.argv.slice(2);
const { browser, context, page } = await open({ base, email, logFile, viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
const shot = (name) => page.screenshot({ path: `${shots}/${name}.png` });
let failed = 0;
const say = (what, ok) => { if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${what}`); };
const has = async (text) => (await page.getByText(text, { exact: false }).count()) > 0;
const seen = (text) => page.getByText(text, { exact: false }).first().waitFor({ timeout: 15000 }).then(() => true, () => false);
const gone = (text) => page.getByText(text, { exact: false }).first().waitFor({ state: "detached", timeout: 15000 }).then(() => true, () => false);
const button = (name) => page.getByRole("button", { name, exact: true });
const api = (method, path, body) => page.evaluate(async ({ method, path, body }) => {
  const res = await fetch(path, { method, credentials: "include", headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null) };
}, { method, path, body });
const note = (date, time, text) => api("PUT", `/api/notes/${crypto.randomUUID()}`, { capturedAt: `${date}T${time}.000-06:00`, timezone: "America/Chicago", text });

await page.goto(base, { waitUntil: "networkidle" });
await page.getByText("Log out").waitFor({ timeout: 15000 });

// ---- A day with new people and places -------------------------------------------------
const day = "2026-12-19";
await note(day, "13:10:00", "Long lunch, the tiramisu was good");
await note(day, "20:45:00", "Started the new Le Guin book");
await page.goto(`${base}/day/${day}`, { waitUntil: "networkidle" });
await page.getByText("What happened", { exact: true }).first().waitFor();
say("opening a day by its address works", await has("Saturday, December 19, 2026"));
await page.getByText("Started the new Le Guin book").first().waitFor();
say("what was noted is in the order it was noted", (await page.getByText(/Long lunch|Started the new/).allTextContents()).join("|").startsWith("Long lunch"));

await button("Write an entry by hand").click();
await page.getByLabel("Title").fill("Lunch at Luigi's");
await button("Add: At a place").click();
await page.getByLabel("Where were you?").fill("Luigi's");
say("says when a name is not in the log yet", await has("Nothing in your log by that name yet."));
await page.getByText('Add "Luigi\'s" as a new place').click();
say("a new place is marked as not saved yet", await has("New place. Added to your log when you save."));
await button("Add: Ate").click();
await page.getByLabel("What did you eat?").fill("Tiramisu");
say("a new dish is tied to the place the entry is at", await has("It will belong to Luigi's."));
await page.getByText('Add "Tiramisu" as a new dish').click();
say("the card says where the new dish belongs", await has("New dish at Luigi's"));
await button("Liked it").click();
await button("Add: With someone").click();
await page.getByLabel("Who were you with?").fill("Priya");
await page.getByText('Add "Priya" as a new person').click();
await button("In person").click();
// A second person takes the same answer as the first, and it can be changed.
await button("Add: With someone").click();
await page.getByLabel("Who were you with?").fill("sam");
await button("Choose Sam Rivera").click();
say("a second person starts with the same answer as the first", await has("with Sam Rivera · in person"));
await button("Call").click();
say("and it can be changed", await has("with Sam Rivera · call"));
await button("Remove Sam Rivera").click();
await shot("10-new-things");

// Nothing new exists until the entry is saved.
let things = (await api("GET", "/api/things")).json;
say("nothing new is in the log before saving", !things.some((t) => ["Luigi's", "Tiramisu", "Priya"].includes(t.name)));
await button("Save").click();
await button("Edit Lunch at Luigi's").waitFor({ timeout: 15000 });
things = (await api("GET", "/api/things")).json;
const tiramisu = things.find((t) => t.name === "Tiramisu");
say("saving made the place, the dish at that place, and the person", tiramisu?.place?.name === "Luigi's" && things.some((t) => t.name === "Priya" && t.kind === "person"));

// ---- The same name as someone already in the log ---------------------------------------
await button("Write an entry by hand").click();
await page.getByLabel("Title").fill("Book night");
await button("Add: Read").click();
await page.getByLabel("What did you read?").fill("The Dispossessed");
say("a new book asks what kind of thing it is", await has('Or add "The Dispossessed" as it is. It is a'));
await button("Book").click();
await button("Started").click();
await button("Add: Mentioned").click();
await page.getByLabel("Who or what came up?").fill("Grandma");
say("an exact name match is pointed out, not silently reused", await has('New: "Grandma" is a'));
// Force the server's own check: send the save without the "it is someone else" mark, as an older app would.
await button("Person").click();
await page.route("**/api/entries/*", async (route) => {
  const body = route.request().postDataJSON();
  if (body?.newThings) for (const thing of body.newThings) delete thing.allowSameName;
  await route.continue({ postData: JSON.stringify(body) });
}, { times: 1 });
await button("Save").click();
await page.getByText('Is "Grandma" the same?').waitFor({ timeout: 15000 });
say("the server holds the save and the card asks which one is meant", await has('You already have "Grandma Jo" in your log.'));
await shot("11-same-name");
say("nothing was saved while the question is open", !(await api("GET", `/api/days/${day}`)).json.entries.some((e) => e.title === "Book night"));
await button("Yes, Grandma Jo").click();
say("choosing the existing one points the link at it", (await has("mentioned Grandma Jo")) && !(await has("New person. Added")));
await button("Save").click();
await button("Edit Book night").waitFor({ timeout: 15000 });
things = (await api("GET", "/api/things")).json;
say("still one Grandma, and the new book is there", things.filter((t) => /grandma/i.test(t.name)).length === 1 && things.some((t) => t.name === "The Dispossessed" && t.data.medium === "book"));

// ---- Editing and deleting ---------------------------------------------------------------
await button("Edit Book night").click();
await page.getByLabel("Title").fill("Started The Dispossessed");
await button("Remove Grandma Jo").click();
await page.getByRole("textbox", { name: "Tags", exact: true }).fill("books");
await button("Save").click();
await button("Edit Started The Dispossessed").waitFor({ timeout: 15000 });
await page.waitForTimeout(600);
say("an edit replaces the title, links and tags", (await has("#books")) && !(await has("mentioned Grandma Jo")));
await shot("12-two-entries");

// Where "Delete" is the last thing on the screen, and the page goes on below it.
const inSight = (its) => its.evaluate((one) => { const { x, y, width, height } = one.getBoundingClientRect(); return one.contains(document.elementFromPoint(x + width / 2, y + height / 2)); });
await page.setViewportSize({ width: 412, height: 640 });
await button("Edit Lunch at Luigi's").click();
await page.waitForTimeout(500);
await button("Delete").evaluate((its) => its.scrollIntoView({ block: "end" }));
await page.waitForTimeout(300);
await button("Delete").click();
await page.waitForTimeout(700);
say("asked at the end of the screen, the answers come into sight", (await inSight(button("Yes, delete it"))) && (await inSight(button("Keep it"))));
await button("Keep it").click();
await button("Cancel").click();
await page.setViewportSize({ width: 1440, height: 900 });

await button("Edit Started The Dispossessed").click();
await button("Delete").click();
say("deleting asks first, in plain words", await has("Delete this entry?"));
await button("Keep it").click();
await button("Delete").click();
await button("Yes, delete it").click();
await button("Yes, delete it").waitFor({ state: "detached", timeout: 15000 });
const after = (await api("GET", `/api/days/${day}`)).json;
say("the entry is gone, and the others stay", !after.entries.some((e) => e.title === "Started The Dispossessed") && after.entries.length === 3);
things = (await api("GET", "/api/things")).json;
say("the book it mentioned stays in the log", things.some((t) => t.name === "The Dispossessed"));

// ---- What you write is read, too, and what you put there stays ---------------------------
const evening = "2026-12-15";
const entryThere = async () => (await api("GET", `/api/days/${evening}`)).json.entries[0];
await page.goto(`${base}/day/${evening}`, { waitUntil: "networkidle" });
await button("Write an entry by hand").click();
await page.getByLabel("Title").fill("Dinner with Priya at Joe's");
await page.getByLabel("More about it").fill("The short rib was as good as ever.");
await button("Add: With someone").click();
await page.getByLabel("Who were you with?").fill("sam");
await button("Choose Sam Rivera").click();
await button("In person").click();
await page.getByRole("textbox", { name: "Tags", exact: true }).fill("food");
await button("Save").click();
// The hint under the box on top says nearly the same, so it goes by who is on the entry.
const isFilledIn = async () => (await page.getByText("Filled in for you.", { exact: true }).count()) > 0;
say("what you write by hand is filled in", (await seen("with Priya · in person")) && (await isFilledIn()) && (await has("at Joe's Diner")) && (await has("ate Short rib")));
say("next to what you put there yourself", (await has("with Sam Rivera · in person")) && (await has("#food")));
await shot("13-filled-in");
await button("Just what I put there for Dinner with Priya at Joe's").click();
say("one press takes off what was added", (await gone("with Priya · in person")) && !(await isFilledIn()) && !(await has("ate Short rib")));
say("and nothing else", (await has("with Sam Rivera · in person")) && (await has("#food")) && (await has("The short rib was as good as ever.")));
await button("Fill in Dinner with Priya at Joe's for me").click();
say("it can be filled in again", (await seen("with Priya · in person")) && (await has("with Sam Rivera · in person")));

// Something is added to it elsewhere while you have it open.
await button("Edit Dinner with Priya at Joe's").click();
say("its own words are not a note that could be taken out", !(await has("From your note")));
await api("POST", "/api/tags/winter/entries", { entries: [(await entryThere()).id], on: true });
const lines = () => page.getByLabel("Title").evaluate((its) => Math.round((its.clientHeight - 20) / 23));
const atFirst = await lines();
await page.setViewportSize({ width: 412, height: 915 });
await page.waitForTimeout(500);
await page.getByLabel("Title").fill("Late dinner with Priya at Joe's, after the concert that went on for an hour longer than anybody had said");
await page.getByLabel("Title").press("Enter");
await page.waitForTimeout(300);
say("a long title is shown in full, on as many lines as it takes, and Enter starts no new one", atFirst === 1 && (await lines()) === 3 && !(await page.getByLabel("Title").inputValue()).includes("\n"));
await shot("14-long-title");
await page.setViewportSize({ width: 1440, height: 900 });
await page.getByLabel("Title").fill("Late dinner with\nPriya at Joe's");
await button("Save").click();
await button("Edit Late dinner with Priya at Joe's").waitFor({ timeout: 15000 });
const late = await entryThere();
say(`saving keeps what was added meanwhile (${late.tags.join(", ")})`, late.tags.includes("winter") && late.tags.includes("food") && late.links.some(({ thing }) => thing.name === "Priya"));

await button("Edit Late dinner with Priya at Joe's").click();
await button("Delete").click();
say("deleting it says how to get it back", await has("You can put it back at the bottom of its day."));
await button("Yes, delete it").click();
await button("Show 1 deleted entry").click();
await page.getByRole("button", { name: /^Put back: Late dinner/ }).click();
say("and it comes back with everything on it", (await seen("with Sam Rivera · in person")) && (await seen("with Priya · in person")) && (await has("#food")) && (await entryThere()).id === late.id);

// ---- The same for words you add to an entry that came of a note -----------------------------
const before = "2026-12-14";
const itsEntry = async () => (await api("GET", `/api/days/${before}`)).json.entries[0];
await note(before, "19:20:00", "Dinner with Priya at Joe's");
await page.goto(`${base}/day/${before}`, { waitUntil: "networkidle" });
say("a note is filled in", (await seen("with Priya · in person")) && (await has("at Joe's Diner")));
const asNoted = await itsEntry();
await button("Edit Dinner with Priya at Joe's").click();
say("its note is shown while you change it, and cannot be taken out of its own entry", (await has("From your note")) && !(await has("Take out")));
await page.getByLabel("More about it").fill("The short rib was as good as ever. Mirela sends her love.");
await page.getByRole("textbox", { name: "Tags", exact: true }).fill("food");
await button("Save").click();
say("words you add are filled in as well", (await seen("ate Short rib")) && (await seen("mentioned Mirela")) && (await isFilledIn()));
say("and what was there stays", (await has("with Priya · in person")) && (await has("at Joe's Diner")) && (await has("#food")) && (await itsEntry()).id === asNoted.id);
await shot("14-words-added");
await button("Just what I put there for Dinner with Priya at Joe's").click();
say("one press takes off what they brought", (await gone("ate Short rib")) && !(await isFilledIn()) && !(await has("mentioned Mirela")));
say("and nothing that you had left on it", (await has("with Priya · in person")) && (await has("#food")) && (await has("Mirela sends her love.")));
await button("Fill in Dinner with Priya at Joe's for me").click();
say("that can be had again, too", await seen("ate Short rib"));

await button("Edit Dinner with Priya at Joe's").click();
await button("Remove Priya").click();
await button("Save").click();
await button("Edit Dinner with Priya at Joe's").waitFor({ timeout: 15000 });
await api("POST", `/api/notes/${(await itsEntry()).sources.notes[0].id}/read`);
await page.waitForTimeout(1500);
say("whom you took off stays off", !(await itsEntry()).links.some(({ thing }) => thing.name === "Priya"));
await page.reload({ waitUntil: "networkidle" });
await button("Edit Dinner with Priya at Joe's").click();
await button("Delete").click();
say("deleting it says that all of it can be put back", await has("You can put it back at the bottom of its day."));
await button("Yes, delete it").click();
await button("Show 1 deleted entry").click();
say("it is there with the words you added", await has("Mirela sends her love."));
await page.getByRole("button", { name: /^Put back: Dinner with Priya/ }).click();
say("and comes back as you left it", (await seen("ate Short rib")) && (await has("#food")) && !(await has("with Priya · in person")));

// ---- Deleting one that is not all of one note ---------------------------------------------------
const long = "2026-12-13";
const noted = async (time, text) => (await note(long, time, text)).json.note.id;
const made = (title, ...noteIds) => api("PUT", `/api/entries/${crypto.randomUUID()}`, { date: long, title, body: null, newThings: [], links: [], tags: [], noteIds, mediaIds: [] });
const both = await noted("10:00:00", "Swept the stairs, then waited two hours for the plumber");
const [soup, scarf] = [await noted("12:00:00", "Soup again"), await noted("15:00:00", "Found the green scarf")];
await made("Swept the stairs", both);
await made("Waited for the plumber", both);
await made("Soup and the green scarf", soup, scarf);
await page.goto(`${base}/day/${long}`, { waitUntil: "networkidle" });
const asksOf = async (title, picture) => {
  await button(`Edit ${title}`).click();
  await button("Delete").click();
  const says = await page.getByText(/^Delete this entry\?/).innerText();
  await shot(picture);
  await button("Keep it").click();
  await button("Cancel").click();
  return says;
};
const oneOfTwo = await asksOf("Swept the stairs", "15-one-of-two");
say(`deleting one of two that came of a note promises nothing that is not so (${oneOfTwo})`, oneOfTwo.includes("This one cannot be put back by itself") && !oneOfTwo.includes("bottom of its day"));
const ofTwo = await asksOf("Soup and the green scarf", "15-of-two-notes");
say(`one that is made of two notes says that they come back as you wrote them (${ofTwo})`, ofTwo.includes("You can put its 2 notes back at the bottom of the day, the way you wrote them."));

// ---- Going to another day ----------------------------------------------------------------
await page.goto(`${base}/day/2026-12-18`, { waitUntil: "networkidle" });
await button("Sat, Dec 19 ›").click();
await page.getByText("Saturday, December 19, 2026").waitFor({ timeout: 15000 });
say("the next-day link moves to the next day", true);
await page.goto(`${base}/day/not-a-date`, { waitUntil: "networkidle" });
say("a bad address says so", await has("That is not a date."));

// ---- Leaving with an entry half written ---------------------------------------------------
await page.goto(`${base}/day/2026-12-17`, { waitUntil: "networkidle" });
await button("Write an entry by hand").click();
await page.getByLabel("More about it").fill("Half a thought");
let asked = false;
page.once("dialog", async (dialog) => { asked = dialog.type() === "beforeunload"; await dialog.dismiss(); });
await page.close({ runBeforeUnload: true });
await new Promise((resolve) => setTimeout(resolve, 1500));
say("closing the tab with an entry half written asks first", asked);

// ---- The same screens at phone width ------------------------------------------------------
const small = await context.newPage();
await small.setViewportSize({ width: 412, height: 915 });
await small.goto(`${base}/day/${day}`, { waitUntil: "networkidle" });
await small.getByText("What happened", { exact: true }).first().waitFor();
await small.waitForTimeout(600);
await small.screenshot({ path: `${shots}/15-day-phone-width.png`, fullPage: false });
const overflow = await small.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
say("at phone width nothing runs off the side", !overflow);

console.log(errors.length ? `page errors:\n${errors.join("\n")}` : "no page errors");
say(`nothing went wrong in the page ${errors.filter((e) => !/status of 4\d\d/.test(e)).join(" | ")}`, errors.every((e) => /status of 4\d\d/.test(e)));
await browser.close();
process.exit(failed ? 1 : 0);
