// "Leave out … from now on", and the way back: on the day, among the questions, and where you look for somebody. In a real browser.
//   node left-out.mjs <base> <email> <stack log> <shots folder>
import { open } from "./session.mjs";
const [base, email, logFile, shots] = process.argv.slice(2);
const { browser, page } = await open({ base, email, logFile });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await page.setViewportSize({ width: 412, height: 915 });
const shot = async (name) => { await page.waitForTimeout(150); await page.screenshot({ path: `${shots}/left-out-${name}.png` }); };
let failed = 0;
const say = (what, ok, more = "") => { if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok || !more ? "" : `: ${more}`}`); };
const visible = (text, exact = true) => page.getByText(text, { exact }).filter({ visible: true });
const has = async (text, exact = true) => (await visible(text, exact).count()) > 0;
const until = async (test, times = 80) => { for (let i = 0; i < times; i++) { if (await test()) return true; await page.waitForTimeout(100); } return false; };
const seen = (text, exact = true) => until(() => has(text, exact));
const gone = (text, exact = true) => until(async () => !(await has(text, exact)));
const button = (name) => page.getByRole("button", { name, exact: true }).filter({ visible: true });
const api = (method, path, body) => page.evaluate(async ({ method, path, body }) => {
  const res = await fetch(path, { method, credentials: "include", headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null) };
}, { method, path, body });
const day = async (date) => (await api("GET", `/api/days/${date}`)).json;
const write = async (date, text) => {
  await api("PUT", `/api/notes/${crypto.randomUUID()}`, { capturedAt: `${date}T19:05:00-06:00`, timezone: "America/Chicago", text });
  await until(async () => (await day(date)).notes.every(({ reading }) => reading === "done"));
};
/** Whether somebody is on the entry that is shown, by the way to their page. */
const isOn = async (name) => (await page.getByRole("link", { name: new RegExp(`\\b${name}\\b`) }).filter({ visible: true }).count()) > 0;
/** The line of somebody in the list of people. */
const person = (name) => page.getByRole("link", { name: new RegExp(`^Open ${name}`) }).filter({ visible: true });
const leaveOut = (name) => button(`Who is ${name}? Leave out "${name}" from now on`);
const takeBack = (name) => button(`Take it back that you left out “${name}”`);
const isLeftOut = (name) => has(`You left out “${name}”.`);

// ── On the day ─────────────────────────────────────────────────────────────
await write("2025-11-03", "Lunch with Renske");
await page.goto(`${base}/day/2025-11-03`, { waitUntil: "networkidle" });
await leaveOut("Renske").click();
say("the entry says whom you left out, with the way back", await until(() => isLeftOut("Renske")) && await gone("Who is Renske?") && await takeBack("Renske").count() === 1 && !(await isOn("Renske")));
await shot("day");
await write("2025-11-05", "Coffee with Renske");
await page.goto(`${base}/day/2025-11-05`, { waitUntil: "networkidle" });
say("the next note that names them has nobody, and asks nothing", await seen("Coffee with Renske") && !(await isOn("Renske")) && !(await has("Who is Renske?")) && !(await isLeftOut("Renske")));

// ── Where you look for them ────────────────────────────────────────────────
await page.goto(`${base}/log?kind=person`, { waitUntil: "networkidle" });
say("the list of people says so at its end", await until(() => isLeftOut("Renske")) && await person("Sam Rivera").count() === 1 && await person("Renske").count() === 0);
await shot("people");
await page.getByRole("textbox", { name: "Search your log" }).fill("Priya");
say("not while you look for somebody else", await until(async () => !(await isLeftOut("Renske"))));
await page.goto(`${base}/log?q=renske`, { waitUntil: "networkidle" });
say("and it is there when you look for that very name", await until(() => isLeftOut("Renske")));
await shot("search");
await takeBack("Renske").click();
say("taken back, they are somebody in your log", await until(async () => !(await isLeftOut("Renske"))) && await until(async () => (await person("Renske").count()) === 1));
await page.goto(`${base}/day/2025-11-03`, { waitUntil: "networkidle" });
say("on the entry you were asked about, and you are asked again", await seen("Who is Renske?") && await isOn("Renske"));
await shot("back");
await page.goto(`${base}/day/2025-11-05`, { waitUntil: "networkidle" });
say("and on the one from after that", await seen("Who is Renske?") && await isOn("Renske"));

// ── Among the questions ────────────────────────────────────────────────────
for (const [i, name] of ["Celia", "Odile", "Orla", "Bettina"].entries()) await write(`2025-10-${20 - i}`, `Lunch with ${name}`);
await page.goto(`${base}/questions`, { waitUntil: "networkidle" });
for (const name of ["Celia", "Odile", "Orla", "Bettina"]) {
  await leaveOut(name).click();
  await until(() => isLeftOut(name));
}
say("the questions end with whom you left out, the last one first, and not all of them", await isLeftOut("Bettina") && await isLeftOut("Orla") && await isLeftOut("Odile") && !(await isLeftOut("Celia")) && await button("Show all 4 names you left out").count() === 1);
await visible("You left out “Bettina”.").scrollIntoViewIfNeeded();
await shot("questions");
const spot = async (what) => (await what.boundingBox())?.y ?? 0;
say("in that order", await spot(visible("You left out “Bettina”.")) < await spot(visible("You left out “Orla”.")) && await spot(visible("You left out “Orla”.")) < await spot(visible("You left out “Odile”.")));
await button("Show all 4 names you left out").click();
say("all of them can be shown", await until(() => isLeftOut("Celia")) && await button("Show all 4 names you left out").count() === 0);
await takeBack("Bettina").click();
say("taken back, the question is there again", await seen("Who is Bettina?") && !(await isLeftOut("Bettina")) && await isLeftOut("Celia"));
await shot("questions-back");
await button("Who is Bettina? Just Bettina").click();
say("and can be answered in another way", await gone("Who is Bettina?") && (await day("2025-10-17")).entries[0]?.links.some(({ thing }) => thing.name === "Bettina"));

say("no errors on the page", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(failed ? 1 : 0);
