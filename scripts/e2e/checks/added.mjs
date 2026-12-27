// What you write in an entry later is read as well, also when other entries came of the same note, or several notes are one entry. In a real browser.
//   node added.mjs <base> <email> <stack log> <shots folder>
import { execFileSync } from "node:child_process";
import { open } from "./session.mjs";
const [base, email, logFile, shots] = process.argv.slice(2);
const REPO = new URL("../../..", import.meta.url).pathname.replace(/\/$/, "");
const { browser, page } = await open({ base, email, logFile });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
let shotAt = 0;
await page.setViewportSize({ width: 430, height: 1500 });
const shot = async (name) => { await page.waitForTimeout(150); await page.screenshot({ path: `${shots}/${560 + shotAt++}-${name}.png` }); };
let failed = 0;
const say = (what, ok, more = "") => { if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok || !more ? "" : `: ${more}`}`); };
const visible = (text, exact = false) => page.getByText(text, { exact }).filter({ visible: true });
const has = async (text, exact = false) => (await visible(text, exact).count()) > 0;
const until = async (test, times = 80) => { for (let i = 0; i < times; i++) { if (await test()) return true; await page.waitForTimeout(100); } return false; };
const seen = (text, exact = false, times = 80) => until(() => has(text, exact), times);
const gone = (text, exact = false) => until(async () => !(await has(text, exact)));
const button = (name, exact = true) => page.getByRole("button", { name, exact }).filter({ visible: true });
const api = (method, path, body) => page.evaluate(async ({ method, path, body }) => {
  const res = await fetch(path, { method, credentials: "include", headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null) };
}, { method, path, body });
const day = async (date) => (await api("GET", `/api/days/${date}`)).json;
const said = (entry) => (entry?.links ?? []).map(({ role, thing }) => `${role} ${thing.name}`).sort().join(", ");
const write = (date, time, text) => api("PUT", `/api/notes/${crypto.randomUUID()}`, { capturedAt: `${date}T${time}:00-06:00`, timezone: "America/Chicago", text });
const read = (date) => until(async () => (await day(date)).notes.every(({ reading }) => reading !== "waiting"));
/** The night, right now: the same command that can be run on the server. */
const night = () => execFileSync("npx", ["tsx", "src/cli/go-over.ts", email], { cwd: `${REPO}/apps/server`, encoding: "utf8", env: process.env });
const words = () => page.getByLabel("More about it").filter({ visible: true });
/** What the page of a day says when you are about to delete an entry. */
const asksOf = async (title) => {
  await button(`Edit ${title}`).click();
  await button("Delete").click();
  const says = await visible(/^Delete this entry\?/).innerText();
  await button("Keep it").click();
  await button("Cancel").click();
  return says;
};

// Whom it knows it does not ask about, and nobody is only a guess.
for (const name of ["Priya", "Dana"]) {
  const thing = crypto.randomUUID();
  await api("PUT", `/api/entries/${crypto.randomUUID()}`, { date: "2020-01-01", title: `Met ${name}`, body: null, tags: [], newThings: [{ id: thing, kind: "person", name, data: {} }], links: [{ thingId: thing, role: "with", detail: { medium: "in_person" } }] });
}

// ── One of two entries of a note ───────────────────────────────────────────
const first = "2025-11-05";
await write(first, "19:05", "Dinner at Joe's with Priya. Called Dana about the boat");
await read(first);
await page.goto(`${base}/day/${first}`, { waitUntil: "networkidle" });
const [dinner, call] = (await day(first)).entries;
say("a note that tells of two things is two entries", said(dinner) === "at Joe's Diner, with Priya" && said(call) === "with Dana", `${said(dinner)} | ${said(call)}`);
say("both at the time of the note", (await visible("7:05 PM", true).count()) === 2);
const asks = await asksOf(call.title);
say("deleting one of them says that it cannot be put back by itself", asks === "Delete this entry? What else came of the same note stays. This one cannot be put back by itself, only with “Just my words” on one of the others.", asks);
await button(`Edit ${call.title}`).click();
say("the note cannot be taken out of one of them", await seen("From your note", true) && (await button("Take this note out of the entry").count()) === 0);
await words().fill("Then a walk home with Sam.");
await button("Save").click();
say("what you add to one of them is read", await seen("Filling this in…", true, 40) && (await visible("Filling this in…", true).count()) === 1);
await shot("added-reading");
say("and who it names is on it", await seen("with Sam Rivera · in person", true, 400), said((await day(first)).entries[1]));
const now = (await day(first)).entries;
say("next to whom it had", said(now[1]) === "with Dana, with Sam Rivera", said(now[1]));
say("the other one stays as it was", JSON.stringify(now[0]) === JSON.stringify(dinner));
say("and both are still from the same time", (await visible("7:05 PM", true).count()) === 2);
say("it was not put together from anything", !(await has("Put together from")) && (await button(`Take ${call.title} apart`).count()) === 0);
await shot("added-read");

await button(`Just what I put there for ${call.title}`).click();
say("only what was added goes with one press", await gone("with Sam Rivera · in person", true) && await has("with Dana · call", true) && await has("Then a walk home with Sam."));
await button(`Fill in ${call.title} for me`).click();
say("and comes back with another", await seen("with Sam Rivera · in person", true, 400));

await button(`Edit ${call.title}`).click();
say("the note cannot be taken out of it now either", await seen("From your note", true) && (await button("Take this note out of the entry").count()) === 0);
await button("Delete").click();
say("deleting it says what stays, and that it can be put back", await seen("Delete this entry? What else came of the same note stays. You can put it back at the bottom of its day. People and places you added yourself stay.", true));
await shot("added-delete");
await button("Yes, delete it").click();
say("the other entry of the note is still there", await until(async () => (await day(first)).entries.length === 1) && await seen(dinner.title, true) && await gone("Then a walk home with Sam."));
await button("Show 1 deleted entry").click();
await button("Put back", false).click();
say("put back, it says what it did", await seen("with Sam Rivera · in person", true, 400) && said((await day(first)).entries.find(({ id }) => id === call.id)) === "with Dana, with Sam Rivera", said((await day(first)).entries.find(({ id }) => id === call.id)));
say("and the other one still has not changed", JSON.stringify((await day(first)).entries.find(({ id }) => id === dinner.id)) === JSON.stringify(dinner));

// ── One entry of three notes ───────────────────────────────────────────────
const second = "2025-11-06";
await write(second, "18:40", "At Joe's with Priya");
await write(second, "19:20", "short rib is unreal");
await write(second, "22:10", "Dinner was so good. Priya paid, I owe her one");
await read(second);
console.log(`     ${night().trim()}`);
await page.goto(`${base}/day/${second}`, { waitUntil: "networkidle" });
const [joined] = (await day(second)).entries;
say("three notes about a dinner are one entry", (await day(second)).entries.length === 1 && await seen("Put together from 3 notes and filled in for you.", true));
const asksThen = await asksOf(joined.title);
say("deleting it says that they come back as you wrote them", asksThen === "Delete this entry? You can put its 3 notes back at the bottom of the day, the way you wrote them. People and places you added yourself stay.", asksThen);
await button(`Edit ${joined.title}`).click();
await words().fill(`${joined.body}\n\nThen a walk home with Sam.`);
await button("Save").click();
say("what you add to that is read, too", await seen("with Sam Rivera · in person", true, 200));
const more = (await day(second)).entries[0];
say("and it is still one entry with everything on it", (await day(second)).entries.length === 1 && more.id === joined.id && said(more) === "at Joe's Diner, ate Short rib, with Priya, with Sam Rivera", said(more));
say("at the time of the first note", await has("6:40 PM", true));
say("which is yours now, so it does not come apart", await has("Filled in for you.", true) && !(await has("Put together from")) && (await button(`Take ${joined.title} apart`).count()) === 0);
await shot("added-joined");
await button(`Edit ${joined.title}`).click();
say("each of its notes can be taken out", await seen("From your notes", true) && (await button("Take this note out of the entry").count()) === 3);
await button("Take this note out of the entry").last().click();
await words().fill("short rib is unreal\n\nThen a walk home with Sam.");
await button("Save").click();
say("which is an entry by itself again", await until(async () => (await day(second)).entries.length === 2) && await seen("Dinner was so good. Priya paid, I owe her one", true));
await read(second);
const [its] = (await day(second)).entries;
say("and the rest is still read as one", its.id === joined.id && said(its) === "at Joe's Diner, ate Short rib, with Priya, with Sam Rivera", said(its));
await page.reload({ waitUntil: "networkidle" });
await button(`Edit ${joined.title}`).click();
await button("Delete").click();
say("deleted, it can be put back as one", await seen("Delete this entry? You can put it back at the bottom of its day. People and places you added yourself stay.", true));
await button("Yes, delete it").click();
await button("Show 1 deleted entry").click();
await shot("added-deleted");
say("its notes do not stand there beside it", (await button("Put back", false).count()) === 1);
await button("Put back", false).click();
say("and everything is back", await until(async () => said((await day(second)).entries.find(({ id }) => id === joined.id)) === "at Joe's Diner, ate Short rib, with Priya, with Sam Rivera"), said((await day(second)).entries.find(({ id }) => id === joined.id)));

say("no errors on the page", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(failed ? 1 : 0);
