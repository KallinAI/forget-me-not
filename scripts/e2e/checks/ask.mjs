// Asking the log a question, in a real browser. The stand-in model knows a few questions by heart.
//   node ask.mjs <base> <email> <stack log> <shots folder>
import { randomUUID } from "node:crypto";
import { open } from "./session.mjs";
const [base, email, logFile, shots] = process.argv.slice(2);
const { browser, context, page } = await open({ base, email, logFile });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
const shot = (name, opts = {}) => page.screenshot({ path: `${shots}/${name}.png`, fullPage: true, ...opts });
let failed = 0;
const say = (what, ok) => { if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${what}`); };
const visible = (text, exact = true) => page.getByText(text, { exact }).filter({ visible: true });
const has = async (text, exact = false) => (await visible(text, exact).count()) > 0;
const button = (name, exact = true) => page.getByRole("button", { name, exact }).filter({ visible: true });
const link = (name, exact = false) => page.getByRole("link", { name, exact }).filter({ visible: true });
const api = (method, path, body) => page.evaluate(async ({ method, path, body }) => {
  const res = await fetch(path, { method, credentials: "include", headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null) };
}, { method, path, body });
const now = new Date();
const two = (v) => String(v).padStart(2, "0");
const day = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const daysAgo = (n) => { const d = new Date(now); d.setDate(d.getDate() - n); return day(d); };

const things = (await api("GET", "/api/things")).json;
const id = (name) => things.find((t) => t.name === name)?.id;
if (!things.some((t) => t.name === "Grandma Rose")) {
  const save = async (entry) => { const r = await api("PUT", `/api/entries/${randomUUID()}`, entry); if (r.status !== 201) throw new Error(JSON.stringify(r)); };
  const inPerson = { medium: "in_person" };
  const [rose, park, pizzeria, pizza, tampopo] = Array.from({ length: 5 }, () => randomUUID());
  await save({ date: daysAgo(3), title: "Picnic with Rose", newThings: [{ id: rose, kind: "person", name: "Grandma Rose", allowSameName: true }, { id: park, kind: "place", name: "Riverside Park" }], links: [{ thingId: rose, role: "with", detail: inPerson }, { thingId: park, role: "at" }] });
  await save({ date: daysAgo(20), title: "Pizza with Sam", newThings: [{ id: pizzeria, kind: "place", name: "Joe's Pizza" }, { id: pizza, kind: "dish", name: "Margherita", placeId: pizzeria }], links: [{ thingId: pizzeria, role: "at" }, { thingId: id("Sam Rivera"), role: "with", detail: inPerson }, { thingId: pizza, role: "ate", detail: { reaction: "fine" } }] });
  await save({ date: daysAgo(8), title: "Drinks with Sam", links: [{ thingId: id("Sam Rivera"), role: "with", detail: inPerson }], body: "Uncle Bob's boat came up again." });
  await save({ date: `${now.getFullYear() - 1}-12-25`, title: "Pancakes and a card game" });
  const [hollis, begun, done] = Array.from({ length: 3 }, () => randomUUID());
  await save({ date: daysAgo(6), title: "Fence talk", body: "Hollis pays for half of it.", newThings: [{ id: hollis, kind: "person", name: "Hollis", data: { relationship: "neighbor", notes: "Has the good ladder", birthday: "06-04" } }], links: [{ thingId: hollis, role: "mentioned" }] });
  await save({ date: daysAgo(5), title: "Two books at once", newThings: [{ id: begun, kind: "work", name: "Piranesi", data: { medium: "book" } }, { id: done, kind: "work", name: "Station Eleven", data: { medium: "book" } }], links: [{ thingId: begun, role: "read", detail: { progress: "started" } }, { thingId: done, role: "read", detail: { progress: "finished" } }] });
  await save({ date: daysAgo(12), title: "Pottery", body: "The glaze was $18 a jar. The kiln cracked, and two of my mugs are gone." });
  await save({ date: daysAgo(50), title: "At the workshop", body: "The kiln there is twice as big. We want to fire the bowls next week." });
  // The search checks may have made this one already.
  if (!id("Tampopo")) await save({ date: daysAgo(40), title: "Movie night", newThings: [{ id: tampopo, kind: "work", name: "Tampopo", data: { medium: "movie" } }], links: [{ thingId: tampopo, role: "watched", detail: { reaction: "loved" } }] });
}

await page.goto(base, { waitUntil: "networkidle" });
const from = Date.now();
await link("Search your log").click();
const box = page.getByRole("textbox", { name: "Search your log" }).filter({ visible: true }).last();
await box.waitFor();
await page.getByPlaceholder("Search, or ask a question…").filter({ visible: true }).waitFor();
say("the box says that you can ask", true);
await page.keyboard.type("when did i last see grandma");
await button("Ask your log: when did i last see grandma").waitFor();
await shot("130-typed");
say("\"nothing found\" is not said about a question", !(await has("Nothing found for")));
await page.keyboard.press("Enter");
await visible("Last time").waitFor();
say(`"when did i last see grandma" is answered ${((Date.now() - from) / 1000).toFixed(1)} s after opening the page`, Date.now() - from < 10_000);
say("with the day and how long ago", (await has("3 days ago", true)) && (await has("Picnic with Rose", true)));
say("how it was understood, with both Grandmas", await has("Looked for: seen in person · Grandma Jo or Grandma Rose", true));
say("each with her own last time", (await link("Open Grandma Rose. ").count()) === 1 && (await link("Open Grandma Jo. May 2019").count()) === 1);
say("the call does not count as seeing her", !(await has("Called Grandma", true)));
say("the search's own chips are out of the way", (await button("Everything").count()) === 0);
await shot("131-grandma");
say("the question is in the address", page.url().includes("ask=when+did") || page.url().includes("ask=when%20did"));

await page.reload({ waitUntil: "networkidle" });
await visible("Last time").waitFor();
say("a reload comes back to the answer", (await box.inputValue()) === "when did i last see grandma" && (await has("3 days ago", true)));

await link("Open Grandma Jo. ").click();
await page.waitForURL(/\/thing\//);
await page.goBack();
await visible("Last time").waitFor();
say("back from a person's page the answer is still there", await has("3 days ago", true));

await box.fill("What did I eat at Joe's?");
say("typing on goes back to searching", !(await has("Looked for:")) && (await button("Everything").count()) === 1);
await button("Ask your log: What did I eat at Joe's?").click();
await visible("2 dishes").waitFor();
say("what you ate, at which Joe's, and how it was", (await has("Margherita at Joe's Pizza")) && (await has("Short rib at Joe's Diner")) && (await has("it was fine")) && (await has("loved it")));
await shot("132-joes");

const ask = async (question) => { await box.fill(question); await page.keyboard.press("Enter"); };
await ask("How many times was I at Joe's?");
await visible("2 times").waitFor();
say("how many times", await has("Looked for: been there · Joe's Diner or Joe's Pizza", true));

await ask("Did I like the short rib?");
await visible("You loved it").waitFor();
say("how you liked something", true);

await ask("Which movies did I watch?");
await visible("1 movie").waitFor();
say("which films", (await has("Tampopo")) && (await has("Looked for: movies · watched", true)));

await ask("Who did I see last week?");
await visible("Looked for: seen in person", false).waitFor();
await shot("133-last-week");

await ask("When did I last see Uncle Bob?");
await visible("Nothing in your log is called “uncle bob”").waitFor();
say("someone who is not in the log gives no date, only the entry that has the words", (await has("But one entry has the words in it.", true)) && (await has("Drinks with Sam", true)) && !(await has("Last time", true)));
await shot("134-uncle-bob");

await ask("When did I last see Uncle Bbo?");
await visible("Did you mean").waitFor().catch(() => {});
say("nobody is offered for a name that nobody nearly has", !(await has("Did you mean", true)));
await ask("Who is Holis?");
await button("Who is Hollis?").waitFor();
say("a name with a slip in it has the question offered with the right one", await has("Did you mean", true));
await shot("135b-meant");
await page.waitForTimeout(500);
await button("Who is Hollis?").focus();
await page.keyboard.press("Enter");
await visible("Neighbor. Has the good ladder.").waitFor();
say("pressing it asks that", (await box.inputValue()) === "Who is Hollis?" && /ask=Who(\+|%20)is(\+|%20)Hollis/.test(page.url()) && !(await has("Did you mean", true)));
say("and the keyboard goes on at the answer", await page.evaluate(() => /^Open Hollis/.test(document.activeElement?.getAttribute("aria-label") ?? "")));

await ask("Who is Hollis?");
await visible("Neighbor. Has the good ladder.").waitFor();
say("who somebody is, with the entries they come up in", (await page.getByRole("heading", { name: "Hollis", exact: true }).filter({ visible: true }).count()) === 1 && (await has("Fence talk", true)));
say("and that they were only mentioned, with the day", (await visible(/^Mentioned \w+ \d+, \d{4}$/).count()) === 1);
await shot("136-who");

await ask("When is Hollis's birthday?");
await visible("June 4").waitFor();
say("when somebody's birthday is, and how long until then", (await has("Hollis's birthday", true)) && (await visible(/^(Today|Tomorrow|In \d+ days)$/).count()) === 1);

await ask("What did Hollis pay for?");
await visible("“Hollis pays for half of it.”").waitFor();
say("somebody who only comes up is found, and not as if they had been there", (await has("Fence talk", true)) && !(await has("Looked for: seen", false)));

await ask("How much was the glaze?");
await visible("“The glaze was $18 a jar.”").waitFor();
say("what something cost is answered in your own words, with their day", (await visible(/^\w+ \d+, \d{4}, 12 days ago$/).count()) === 1 && (await has("The entry", true)) && (await has("Looked for: “glaze”", true)));
say("and they are the heading, for whoever has the page read out", (await page.getByRole("heading", { name: "“The glaze was $18 a jar.”" }).filter({ visible: true }).count()) === 1);
await shot("137-words");

const inShort = new Date(`${daysAgo(12)}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
await ask(`What did I do on ${inShort}?`);
await visible(new RegExp(`^Looked for: ${inShort}, \\d{4}$`)).waitFor();
say("a day that is named in short is that day", (await has("Pottery", true)) && !(await has("At the workshop", true)));

await ask("When did the kiln crack?");
await visible("“The kiln cracked, and two of my mugs are gone.”").waitFor();
say("the day something happened, with the words for it", (await has("12 days ago", true)) && !(await has("Last time", true)));
await shot("138-day-and-words");

await ask("When did we fire the bowls?");
await visible("“We want to fire the bowls next week.”").waitFor();
say("what was still to come then gives no day as the answer", (await visible(/^\w+ \d+, \d{4}, 7 weeks ago$/).count()) === 1 && (await page.getByRole("heading", { name: /^\w+day, / }).filter({ visible: true }).count()) === 0);

const weekday = (n) => new Date(`${daysAgo(-n)}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long" });
await api("PUT", `/api/entries/${randomUUID()}`, { date: daysAgo(4), title: "Rowed to the jetty", body: `Rowed to the jetty. The new oven comes on ${weekday(2)}, between eight and noon.` });
await ask(`What's happening on ${weekday(2)}?`);
await visible(`“The new oven comes on ${weekday(2)}, between eight and noon.”`).waitFor();
say("what is still ahead is found by its day, with when you wrote it", (await visible(/^\w+ \d+, \d{4}, 4 days ago$/).count()) === 1 && (await visible(/^Looked for: \w+ \d+, \d{4}$/).count()) === 1 && !(await has("Pottery", true)));
await shot("138b-ahead");
await ask("What's coming up?");
await visible(`“The new oven comes on ${weekday(2)}, between eight and noon.”`).waitFor();
say("or without one, and then what was ahead and is over is not there", !(await has("At the workshop", true)));
await ask(`What are we doing on ${weekday(3)}?`);
await visible("Nothing in your log fits that").waitFor();
say("and a day that nothing speaks of has nothing", !(await has("Rowed to the jetty")));

await ask("When did we paint the kiln?");
await visible("Your log doesn't seem to say").waitFor();
say("nothing is claimed when no entry tells of it, and the ones with some of the words are there", (await has("These 2 entries have some of the words in them.", true)) && (await has("Pottery", true)) && (await has("At the workshop", true)) && !(await has("Last time", true)));
await shot("139-not-said");

await ask("What am I reading?");
await visible("Looked for: read · not finished yet").waitFor();
say("what you are in the middle of, and not what you finished", (await link("Open Piranesi. ").count()) === 1 && (await link("Open Station Eleven. ").count()) === 0);

await ask("What did we do on Christmas?");
await visible("Pancakes and a card game").waitFor();
say("a holiday is found by its day, though the entry does not say that it was one", await has("Looked for: “Christmas”", true));
await box.fill("christmas");
await button("Everything").waitFor();
await visible("Pancakes and a card game").waitFor();
say("and so it is in a search", true);

await ask("Did I ever ride a camel?");
await visible("Nothing in your log fits that").waitFor();
say("nothing is said to be nothing", await has("Try it in other words, or search for a name.", true));

// Titles that read like a question still turn up in the search.
await box.fill("what we do");
await page.waitForTimeout(900);
say("words that read like a question are still searched for", (await button("Ask your log: what we do").count()) === 1);
await box.fill("grandma");
await visible("Last seen in person May 2019").waitFor();
say("an ordinary search has no button", (await button("Ask your log", false).count()) === 0);
await box.fill("zebra stripes");
await button("Ask your log: zebra stripes").waitFor();
say("words that were not found can be asked", true);

await ask("MODEL DOWN please?");
await visible("The assistant had a problem on its side. Try again in a moment.").waitFor();
say("when the model fails it says so, and offers to try again", (await button("Try again").count()) === 1);
const told = errors.splice(0).filter((e) => !/502/.test(e));
say(`no page errors${told.length ? `: ${told.join(" | ")}` : ""}`, told.length === 0);

// A phone's width.
const phone = await context.newPage();
await phone.setViewportSize({ width: 390, height: 844 });
await phone.goto(`${base}/log?ask=${encodeURIComponent("What did I eat at Joe's?")}`, { waitUntil: "networkidle" });
await phone.getByText("2 dishes").waitFor();
await phone.screenshot({ path: `${shots}/135-phone.png`, fullPage: true });
say("nothing sticks out on a phone", await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
await phone.emulateMedia({ colorScheme: "dark" });
await phone.goto(`${base}/log?ask=${encodeURIComponent("How much was the glaze?")}`, { waitUntil: "networkidle" });
await phone.getByText("“The glaze was $18 a jar.”").waitFor();
await phone.screenshot({ path: `${shots}/139b-phone-words.png`, fullPage: true });
say("and neither do the words of an entry", await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
console.log(failed === 0 ? "all ok" : `${failed} failed`);
await browser.close();
process.exit(failed === 0 ? 0 : 1);
