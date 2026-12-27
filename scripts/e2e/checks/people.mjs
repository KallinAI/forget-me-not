// Everybody a note names: an author, somebody who only comes up, and which of two an "Alex" is. In a real browser.
//   node people.mjs <base> <email> <stack log> <shots folder>
import { open } from "./session.mjs";
const [base, email, logFile, shots] = process.argv.slice(2);
const { browser, page } = await open({ base, email, logFile });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
let shotAt = 0;
await page.setViewportSize({ width: 430, height: 1100 });
const shot = async (name) => { await page.waitForTimeout(150); await page.screenshot({ path: `${shots}/${990 + shotAt++}-${name}.png` }); };
let failed = 0;
const say = (what, ok, more = "") => { if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok || !more ? "" : `: ${more}`}`); };
const visible = (text, exact = false) => page.getByText(text, { exact }).filter({ visible: true });
const has = async (text, exact = false) => (await visible(text, exact).count()) > 0;
const until = async (test, times = 80) => { for (let i = 0; i < times; i++) { if (await test()) return true; await page.waitForTimeout(100); } return false; };
const seen = (text, exact = false) => until(() => has(text, exact));
const gone = (text, exact = false) => until(async () => !(await has(text, exact)));
const link = (name, exact = true) => page.getByRole("link", { name, exact }).filter({ visible: true });
const button = (name, exact = true) => page.getByRole("button", { name, exact }).filter({ visible: true });
const box = (name) => page.getByLabel(name, { exact: true }).filter({ visible: true });
const api = (method, path, body) => page.evaluate(async ({ method, path, body }) => {
  const res = await fetch(path, { method, credentials: "include", headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null) };
}, { method, path, body });
const day = async (date) => (await api("GET", `/api/days/${date}`)).json;
const said = (entry) => (entry?.links ?? []).map(({ role, thing }) => `${role} ${thing.name}`).sort().join(", ");
const write = async (date, text) => {
  await api("PUT", `/api/notes/${crypto.randomUUID()}`, { capturedAt: `${date}T19:05:00-06:00`, timezone: "America/Chicago", text });
  await until(async () => (await day(date)).notes.every(({ reading }) => reading === "done"));
};
async function met(name, date) {
  const id = crypto.randomUUID();
  await api("PUT", `/api/entries/${crypto.randomUUID()}`, { date, title: `Lunch with ${name}`, newThings: [{ id, kind: "person", name }], links: [{ thingId: id, role: "with", detail: { medium: "in_person" } }] });
  return id;
}

// ── An author, and somebody with a first name only ─────────────────────────
const first = "2025-11-03";
await write(first, "Reading Kindred by Octavia Butler. Mirela lent me her copy");
await page.goto(`${base}/day/${first}`, { waitUntil: "networkidle" });
say("everybody a note names is on its entry", await seen("mentioned Octavia Butler") && await has("mentioned Mirela"), said((await day(first)).entries[0]));
const who = "Who is Mirela?";
say("a first name by itself is asked about on the day, and an author is not", await seen(who, true) && !(await has("Who is Octavia")) && await button(`${who} Just Mirela`).count() === 1 && await button(`${who} Leave out "Mirela" from now on`).count() === 1);
await shot("people-who");
const answer = page.getByPlaceholder("Their whole name, or who they are").filter({ visible: true });
await answer.fill("Mirela Sands, my old roommate");
await answer.press("Enter");
say("you can say who that is in your own words", await gone(who, true) && await seen("mentioned Mirela Sands"));
await shot("people-answered");

// ── Their pages ────────────────────────────────────────────────────────────
await link(/Mirela Sands/, false).first().click();
say("they have a page, with who they are to you", await seen("old roommate", true) && await has("Mirela Sands", true));
say("coming up is not being seen", await has("Last seen in person", true) && await has("Your log doesn't say when.", true) && await has("Mentioned Nov 3, 2025", true));
await shot("people-mentioned");
await page.goBack();
await link(/Octavia Butler/, false).first().click();
say("an author is someone famous, and nobody you should have seen", await seen("Someone famous", true) && await has("Mentioned Nov 3, 2025", true) && !(await has("Last seen in person", true)));
await shot("people-famous");
await button("Change what is known about Octavia Butler").click();
await button("Famous, and not someone you know").click();
await button("Save").click();
say("that can be put right", await seen("Person", true) && await seen("Last seen in person", true));
await button("Change what is known about Octavia Butler").click();
await button("Famous, and not someone you know").click();
await box("What they are known for").fill("Author");
await button("Save").click();
say("and back again", await seen("Someone famous", true) && await seen("Author", true));

// ── What you said once is not asked again ──────────────────────────────────
const second = "2025-11-05";
await write(second, "Lunch with Mirela");
await page.goto(`${base}/day/${second}`, { waitUntil: "networkidle" });
say("the next time a first name is enough", await seen("with Mirela Sands") && !(await has("Is \"Mirela\"")) && !(await has("Who is Mirela")), said((await day(second)).entries[0]));

// ── Saying who that is while the entry is read again ───────────────────────
const added = "2025-11-06";
await write(added, "Dinner with Dana");
await page.goto(`${base}/day/${added}`, { waitUntil: "networkidle" });
const dana = page.getByRole("textbox", { name: "Who is Dana?", exact: true });
await dana.waitFor();
await button("Edit Dinner with Dana").click();
await box("More about it").fill("and Theo came by later");
await button("Save").click();
await dana.fill("Dana Whitfield, from");
say("what you are typing stays when the entry is asked about anew, and so does the cursor", await seen("with Theo") && await dana.inputValue({ timeout: 1000 }).catch(() => "") === "Dana Whitfield, from" && await dana.evaluate((its) => its === document.activeElement));
await shot("people-typing");
await page.goto(`${base}/day/${second}`, { waitUntil: "networkidle" });
await page.goto(`${base}/day/${added}`, { waitUntil: "networkidle" });
say("it is there again after you left the page", await until(async () => await dana.inputValue({ timeout: 1000 }).catch(() => "") === "Dana Whitfield, from"));
await dana.fill("Dana Whitfield");
await dana.press("Enter");
say("and it is the answer to that question", await gone("Who is Dana?", true) && await seen("with Dana Whitfield") && await has("Who is Theo?", true), said((await day(added)).entries[0]));
say("nothing of it is kept then", await page.evaluate(() => Object.keys(localStorage).every((key) => !key.startsWith("unsent"))));

// ── One of two ─────────────────────────────────────────────────────────────
await met("Alex Okafor", "2020-01-01");
await met("Alex Reyes", "2025-10-20");
const third = "2025-11-07";
await write(third, "Coffee with Alex");
await page.goto(`${base}/day/${third}`, { waitUntil: "networkidle" });
const which = 'Is "Alex" Alex Reyes?';
say("of two, the likelier one is on the entry, and you are asked", await seen("with Alex Reyes") && await seen(which, true));
await shot("people-which");
await button(`${which} Alex Okafor`).click();
say("the other one takes their place", await gone(which, true) && await seen("with Alex Okafor") && !(await has("with Alex Reyes")));

// ── All of them ────────────────────────────────────────────────────────────
await page.goto(`${base}/log?kind=person`, { waitUntil: "networkidle" });
await seen("Octavia Butler", true);
const rows = await page.getByRole("link", { name: /^Open / }).filter({ visible: true }).evaluateAll((all) => all.map((one) => one.getAttribute("aria-label").replace("Open ", "")));
// The sample has a Sam Rivera nobody met yet, who is still somebody you know.
say("whoever you saw comes first, and an author last", JSON.stringify(rows.filter((row) => /^(?:Alex|Mirela|Sam|Octavia) /.test(row))) === JSON.stringify(["Alex Okafor. Last seen in person Nov 7, 2025 · 2 times", "Mirela Sands. Last seen in person Nov 5, 2025", "Alex Reyes. Last seen in person Oct 20, 2025", "Sam Rivera. Nothing logged in person yet", "Octavia Butler. Mentioned Nov 3, 2025"]), JSON.stringify(rows));
await shot("people-all");

// ── Several entries of one day ─────────────────────────────────────────────
const isolde = await met("Isolde Abbott", "2025-10-12");
const again = (date, title) => api("PUT", `/api/entries/${crypto.randomUUID()}`, { date, title, links: [{ thingId: isolde, role: "with", detail: { medium: "in_person" } }] });
await again("2025-10-12", "Flew kites with Isolde");
await page.goto(`${base}/thing/${isolde}`, { waitUntil: "networkidle" });
say("two entries of one day are one day that you saw somebody", await seen("Seen in person on 1 day", true) && await has("Lunch with Isolde Abbott", true) && await has("Flew kites with Isolde", true));
await again("2025-10-13", "Pancakes with Isolde");
await page.reload({ waitUntil: "networkidle" });
say("and with another day it is two", await seen("Seen in person on 2 days", true));
await shot("people-days");
await page.goto(`${base}/log?kind=person`, { waitUntil: "networkidle" });
say("in the list of people, too", await until(async () => await link("Open Isolde Abbott. Last seen in person Oct 13, 2025 · on 2 days").count() === 1));
await page.getByRole("textbox", { name: "Search your log" }).filter({ visible: true }).last().fill("How many times did I see Isolde?");
await page.keyboard.press("Enter");
say("asked how often, it says on how many days", await seen("On 2 days", true) && await has("In 3 entries", true));
await shot("people-how-often");

// ── Somebody you have seen more often than a page has room for ─────────────
// A month each, since the assistant reads what has a whole date.
const nell = crypto.randomUUID();
const TIMES = 231;
await page.evaluate(async ({ nell, TIMES }) => {
  const save = (at) => fetch(`/api/entries/${crypto.randomUUID()}`, {
    method: "PUT",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ date: `${1990 + Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, "0")}`, title: `Rowing ${at + 1}`, newThings: at === 0 ? [{ id: nell, kind: "person", name: "Nell Brandt" }] : [], links: [{ thingId: nell, role: "with", detail: { medium: "in_person" } }] }),
  });
  await save(0);
  for (let at = 1; at < TIMES; at += 10) await Promise.all(Array.from({ length: Math.min(10, TIMES - at) }, (_, more) => save(at + more)));
}, { nell, TIMES });
await page.goto(`${base}/thing/${nell}`, { waitUntil: "networkidle" });
const rowed = () => page.getByText(/^Rowing /).filter({ visible: true }).allTextContents();
/** How many entries are shown below the first card, which names the last one as well. */
const count = async () => (await rowed()).length - 1;
const more = () => button("Show more");
say("somebody you saw very often: the last 200 times, and that there are more", await seen(`Seen in person ${TIMES} times`, true) && await count() === 200 && (await rowed()).at(-1) === "Rowing 32" && await more().count() === 1, `${await count()}`);
await more().scrollIntoViewIfNeeded();
await shot("people-more");
// The app asks twice before it gives up.
await page.route("**/api/log?*", (route) => route.abort(), { times: 2 });
/** How many of them stand before whatever has the focus. */
const behind = () => page.getByRole("link", { name: /^Edit Rowing / }).filter({ visible: true }).evaluateAll((all) => all.filter((one) => one.compareDocumentPosition(document.activeElement) & Node.DOCUMENT_POSITION_FOLLOWING).length);
await more().focus();
await page.keyboard.press("Enter");
say("when that does not work it says so, right where you pressed", await seen("Could not reach the server.") && await count() === 200 && await more().count() === 1);
say("and with the keyboard you are still at the button", await until(() => more().evaluate((its) => its === document.activeElement), 20));
await more().scrollIntoViewIfNeeded();
await shot("people-more-failed");
await more().focus();
await page.keyboard.press("Enter");
say("they come a page at a time", await until(async () => await count() === 230) && await more().count() === 1 && !(await has("Could not reach the server.")), `${await count()}`);
say("and then you are at the first that came in", await until(async () => (await behind()) === 200, 20), `behind ${await behind()}`);
await more().focus();
await page.keyboard.press("Enter");
say("down to the first one, and then there is no more to show", await until(async () => await count() === TIMES) && (await rowed()).at(-1) === "Rowing 1" && await more().count() === 0, `${await count()}`);
say("also where the button is gone by then", await until(async () => (await behind()) === 230, 20), `behind ${await behind()}`);
await link("Edit Rowing 1").click();
await box("Title").fill("Rowing for the first time");
await button("Save").click();
say("one that you change all the way down there is changed on the page, and nothing is folded up again", await until(async () => await link("Edit Rowing for the first time").count() === 1) && await until(async () => await count() === TIMES), `${await count()}`);
await shot("people-more-changed");

// The browser itself counts the answers that were cut off.
say("no errors on the page", errors.filter((error) => !error.includes("net::ERR_FAILED")).length === 0, errors.join(" | "));
await browser.close();
process.exit(failed ? 1 : 0);
