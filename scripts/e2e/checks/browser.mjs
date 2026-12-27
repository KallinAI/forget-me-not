// What a browser adds to the pages: its Back button. In a real browser.
//   node browser.mjs <base> <email> <stack log> <shots folder>
import { randomUUID } from "node:crypto";
import { open } from "./session.mjs";
const [base, email, logFile, shots] = process.argv.slice(2);
const { browser, page } = await open({ base, email, logFile, viewport: { width: 1280, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
const shot = async (name) => { await page.waitForTimeout(200); await page.screenshot({ path: `${shots}/${name}.png` }); };
let failed = 0;
const say = (what, ok, more = "") => { if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok || !more ? "" : `: ${more}`}`); };
const until = async (test, times = 80) => { for (let i = 0; i < times; i++) { if (await test()) return true; await page.waitForTimeout(100); } return false; };
const visible = (text, exact = false) => page.getByText(text, { exact }).filter({ visible: true });
const seen = (text, exact = false) => until(async () => (await visible(text, exact).count()) > 0);
const button = (name) => page.getByRole("button", { name, exact: true }).filter({ visible: true });
const link = (name) => page.getByRole("link", { name, exact: true }).filter({ visible: true });
const box = (name) => page.getByRole("textbox", { name, exact: true }).filter({ visible: true });
const api = (method, path, body) => page.evaluate(async ({ method, path, body }) => {
  const res = await fetch(path, { method, credentials: "include", headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null) };
}, { method, path, body });
const save = async (title, date, its = {}) => {
  const id = randomUUID();
  const { status, json } = await api("PUT", `/api/entries/${id}`, { date, title, body: null, newThings: [], links: [], tags: [], noteIds: [], mediaIds: [], ...its });
  if (status !== 201) throw new Error(`${title}: ${status} ${JSON.stringify(json)}`);
  return id;
};
const at = (path) => until(() => new URL(page.url()).pathname + new URL(page.url()).search === path, 30);
/** The browser's Back, pressed no quicker than a hand does it, and long enough for a page to go that should not. */
const back = async () => { await page.waitForTimeout(250); await page.goBack(); await page.waitForTimeout(250); };
for (const [title, date, its] of [["Fish fry", "2018-11-09"], ["Dentist", "2018-11-20"], ["Raked the leaves", "2018-10-28", { tags: ["outside"] }], ["First snow", "2018-12-02", { tags: ["outside"] }]]) await save(title, date, its);

// ── The way back ends what is going on first ───────────────────────────────
const line = (name) => page.getByRole("checkbox", { name }).filter({ visible: true });
const picking = async () => (await page.getByRole("checkbox").filter({ visible: true }).count()) > 0;
const search = box("Search your log");
await page.goto(base, { waitUntil: "networkidle" });
await link("Tags").or(link("Your tags")).first().click();
await at("/tags");
await link("Search your log").first().click();
await button("Pick several entries").click();
await line(/^Fish fry/).click();
await line(/^Dentist/).click();
// The words searched for go into the address, so it is another one by the time of the way back.
await search.fill("leaves");
await line(/^Raked the leaves/).click();
await until(() => page.url().includes("q=leaves"));
await back();
say("Back while picking entries ends the picking and stays in the log", new URL(page.url()).pathname === "/log" && !(await picking()) && (await button("Pick several entries").count()) === 1, page.url());
say("what is searched for stays too, on the page and in the address", (await search.inputValue()) === "leaves" && page.url().includes("q=leaves") && !(await visible("Dentist", true).count()), page.url());
await button("Pick several entries").click();
say("and what was picked is still picked when you go on", await seen("3 picked, 2 of them not shown here"));
await button("Pick none").click();
await button("Stop picking").click();
await back();
say("ended with its own button, one press of Back is enough to leave", await at("/tags"), page.url());

// For a tag, whose page is the one before. Its own arrow leaves at once, as on any page.
await page.goto(`${base}/tag/outside`, { waitUntil: "networkidle" });
const pickFor = link("Pick entries from your log for the tag outside");
await pickFor.click();
await line(/^Fish fry/).click();
await button("Another tag").click();
await box("Which tag?").fill("November");
await back();
say("asked for a tag, Back closes only that question", (await box("Which tag?").count()) === 0 && await seen("1 picked", true));
await button("Another tag").click();
say("with what was typed still there", (await box("Which tag?").inputValue()) === "November");
await back();
await back();
say("and the next one the picking, also when you came to pick for a tag", new URL(page.url()).pathname === "/log" && !page.url().includes("for=") && !(await picking()), page.url());
await back();
say("from there it goes back to the tag", await at("/tag/outside"), page.url());
await pickFor.click();
await line(/^Fish fry/).click();
await page.getByRole("link", { name: /, back$/ }).filter({ visible: true }).click();
say("the arrow at the top leaves while you pick", await at("/tag/outside") && !(await picking()), page.url());
await back();
say("and one press of Back is enough from there too", await at("/tags"), page.url());
await page.goto(`${base}/log`, { waitUntil: "networkidle" });
await button("Pick several entries").click();
await line(/^Fish fry/).click();
await back();
say("it is the same in a tab that began with the log", new URL(page.url()).pathname === "/log" && !(await picking()) && await seen("Dentist", true), page.url());

say(`no errors in the browser${errors.length ? ": " + errors[0] : ""}`, errors.length === 0);
await browser.close();
console.log(failed ? `${failed} failed` : "all ok");
process.exit(failed ? 1 : 0);
