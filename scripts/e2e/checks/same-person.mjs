// Somebody who is in the log twice, somebody nobody needs any more, and a page that is open twice. In a real browser.
//   node same-person.mjs <base> <email> <stack log> <shots folder>
import { open } from "./session.mjs";
const [base, email, logFile, shots] = process.argv.slice(2);
const { browser, context, page } = await open({ base, email, logFile });
const errors = [];
const listen = (tab) => {
  tab.on("pageerror", (e) => errors.push(String(e)));
  tab.on("console", (m) => { if (m.type() === "error" && !m.text().includes("409")) errors.push(m.text()); });
};
listen(page);
let failed = 0;
const say = (what, ok, more = "") => { if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok || !more ? "" : `: ${more}`}`); };
/** What there is on a page, by what somebody sees. */
function on(tab) {
  const visible = (text, exact = false) => tab.getByText(text, { exact }).filter({ visible: true });
  const has = async (text, exact = false) => (await visible(text, exact).count()) > 0;
  const until = async (test, times = 80) => { for (let i = 0; i < times; i++) { if (await test()) return true; await tab.waitForTimeout(100); } return false; };
  return {
    has,
    until,
    seen: (text, exact = false) => until(() => has(text, exact)),
    gone: (text, exact = false) => until(async () => !(await has(text, exact))),
    link: (name) => tab.getByRole("link", { name, exact: true }).filter({ visible: true }),
    button: (name) => tab.getByRole("button", { name, exact: true }).filter({ visible: true }),
    box: (name) => tab.getByLabel(name, { exact: true }).filter({ visible: true }),
  };
}
const { has, until, seen, gone, link, button, box } = on(page);
await page.setViewportSize({ width: 430, height: 1000 });
let shotAt = 0;
const shot = async (name) => { await page.waitForTimeout(150); await page.screenshot({ path: `${shots}/${1200 + shotAt++}-${name}.png` }); };
const api = (method, path, body) => page.evaluate(async ({ method, path, body }) => {
  const res = await fetch(path, { method, credentials: "include", headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null) };
}, { method, path, body });
const people = async () => (await api("GET", "/api/things")).json.filter(({ kind }) => kind === "person");
const known = async (name) => (await people()).find((one) => one.name === name);
/** Somebody new, on an entry of a whole month, which nobody reads. */
async function met(name, month, data = {}) {
  const [id, entry] = [crypto.randomUUID(), crypto.randomUUID()];
  await api("PUT", `/api/entries/${entry}`, { date: month, title: `Dinner with ${name}`, newThings: [{ id, kind: "person", name, data }], links: [{ thingId: id, role: "with", detail: { medium: "in_person" } }] });
  return { id, entry };
}
const change = async (name) => { await button(`Change what is known about ${name}`).click(); await box("Name").waitFor(); };

// ── Another name, which somebody has ───────────────────────────────────────
const casi = await met("Casi", "2019-03");
const casimir = await met("Casimir Brandt", "2020-06", { relationship: "from the choir" });
await page.goto(`${base}/log?kind=person`, { waitUntil: "networkidle" });
await link("Open Casi. Last seen in person Mar 2019").click();
await change("Casi");
await box("Name").fill("casimir brandt");
await box("Birthday").fill("March 14");
await box("Tags, with commas between").fill("tenor");
await button("Save").click();
say("a name that somebody has: whether it is them", await seen("You already have \"Casimir Brandt\" in your log. Is \"casimir brandt\" the same?", true) && await button("No, a different person").count() === 1 && await seen("cannot be taken apart again", false));
await button("Yes, Casimir Brandt").scrollIntoViewIfNeeded();
await shot("same-name");
await button("Yes, Casimir Brandt").click();
say("yes, and all about both is on the page of the one you had", await seen("Seen in person 2 times", true) && page.url().endsWith(`/thing/${casimir.id}`) && await seen("Also called Casi", true) && await has("from the choir", true) && await has("Dinner with Casi", true));
say("with what you had typed", await has("Birthday Mar 14", true) && await has("#tenor", true));
say("the other one is gone", (await known("Casi")) === undefined && (await api("GET", `/api/things/${casi.id}`)).status === 404);
await shot("same-one");
await page.goBack();
say("in the list there is one", await seen("Casimir Brandt", true) && await gone("Casi", true));

// ── Picking who else it is ─────────────────────────────────────────────────
await met("Wendy", "2018-05", { birthday: "04-09", notes: "Repairs clocks" });
const moll = await met("Wendeline Moll", "2021-08", { birthday: "05-10", relationship: "landlord" });
await page.goto(`${base}/thing/${(await known("Wendy")).id}`, { waitUntil: "networkidle" });
await change("Wendy");
await button("Say who else in your log is the same person as Wendy").click();
const whom = box("Who else is Wendy?");
await whom.waitFor();
say("whoever is called much the same is offered at once", await seen("Wendeline Moll", true) && await button("Choose Wendeline Moll").count() === 1 && await button("Choose Casimir Brandt").count() === 0 && await button("Choose Wendy").count() === 0);
await shot("same-who");
await whom.fill("Priya");
say("only somebody in your log can be picked", await seen("Nothing in your log by that name yet.", true) && !(await has("as a new person")));
await whom.fill("moll");
await button("Choose Wendeline Moll").click();
const asked = "Are Wendy and Wendeline Moll the same person?";
say("and then it asks", await seen(asked) && await button("Yes, the same person").count() === 1);
await shot("same-asked");
await button("No").click();
say("no, and nothing happened", await gone(asked) && await button("Save").count() === 1 && (await known("Wendy")) !== undefined);
await button("Say who else in your log is the same person as Wendy").click();
await button("Choose Wendeline Moll").click();
await button("Yes, the same person").click();
say("yes, and nothing that was known about either is lost", await seen("Also called Wendy", true) && page.url().endsWith(`/thing/${moll.id}`) && await has("landlord", true) && await has("Birthday May 10", true) && await has("Birthday April 9") && await has("Repairs clocks"));
await shot("same-both");

// ── Deleting ───────────────────────────────────────────────────────────────
const { id: greta, entry } = await met("Greta", "2022-02");
await page.goto(`${base}/log?kind=person`, { waitUntil: "networkidle" });
await link("Open Greta. Last seen in person Feb 2022").click();
await change("Greta");
await box("Notes").fill("Plays the cello");
await button("Delete Greta").click();
say("deleting asks first", await seen("Delete Greta? What is known about them here goes too.", true) && await button("Yes, delete them").count() === 1);
await shot("same-delete");
await button("Keep them").click();
say("kept, with what you typed", await button("Save").count() === 1 && await box("Notes").inputValue() === "Plays the cello");
await button("Delete Greta").click();
await button("Yes, delete them").click();
say("nobody goes who is on an entry, and it says so", await seen("Greta is in 1 entry. Take them off that first.", true) && await button("Save").count() === 1 && await box("Notes").inputValue() === "Plays the cello" && (await known("Greta")) !== undefined);
await shot("same-refused");
await api("PUT", `/api/entries/${entry}`, { date: "2022-02", title: "Dinner", links: [] });
await button("Delete Greta").click();
await button("Yes, delete them").click();
say("once nothing is about them, they go, and you are back where you were", await until(async () => page.url().includes("/log")) && await gone("Greta", true) && await seen("Wendeline Moll", true) && (await api("GET", `/api/things/${greta}`)).status === 404);
await shot("same-deleted");

// ── The same page open twice ───────────────────────────────────────────────
const { id: isolde } = await met("Isolde", "2023-04");
await page.goto(`${base}/thing/${isolde}`, { waitUntil: "networkidle" });
await change("Isolde");
const second = await context.newPage();
listen(second);
await second.setViewportSize({ width: 430, height: 1000 });
await second.goto(`${base}/thing/${isolde}`, { waitUntil: "networkidle" });
const there = on(second);
await there.button("Change what is known about Isolde").click();
await there.box("Birthday").fill("July 2, 1988");
await there.box("Tags, with commas between").fill("rowing");
await there.button("Save").click();
await there.seen("Birthday Jul 2, 1988", true);
await box("Who they are to you").fill("neighbor");
await box("Tags, with commas between").fill("street");
await button("Save").click();
say("a page that is open twice keeps what you wrote on both", await seen("neighbor", true) && await seen("Birthday Jul 2, 1988", true) && await has("#street", true) && await has("#rowing", true));
await shot("same-twice");

// ── A place ────────────────────────────────────────────────────────────────
const cafe = crypto.randomUUID();
const stop = crypto.randomUUID();
await api("PUT", `/api/entries/${stop}`, { date: "2023-05", title: "Coffee", newThings: [{ id: cafe, kind: "place", name: "Floriole" }], links: [{ thingId: cafe, role: "at", detail: {} }] });
await api("PUT", `/api/entries/${stop}`, { date: "2023-05", title: "Coffee", links: [] });
await page.goto(`${base}/thing/${cafe}`, { waitUntil: "networkidle" });
await change("Floriole");
say("a place is nobody, so it is not asked who else it is", await button("Delete Floriole").count() === 1 && await button("Say who else in your log is the same person as Floriole").count() === 0);
await button("Delete Floriole").click();
await button("Yes, delete it").click();
say("it can be deleted as well", await until(async () => (await api("GET", `/api/things/${cafe}`)).status === 404) && await until(async () => !page.url().includes(cafe)));

// What was refused or is gone counts as an error for the browser itself.
say("no errors on the page", errors.filter((error) => !/status of 40[49]/.test(error)).length === 0, errors.join(" | "));
await browser.close();
process.exit(failed ? 1 : 0);
