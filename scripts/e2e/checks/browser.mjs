// What a browser adds to the pages: its Back button, windows of any size, the name on its tab, and addresses that somebody types. In a real browser.
//   node browser.mjs <base> <email> <stack log> <shots folder>
import { createHash, randomUUID } from "node:crypto";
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

// ── Something open over the whole window ──────────────────────────────────
const picture = await page.screenshot({ type: "jpeg" });
const withPhoto = async (note) => {
  const file = randomUUID();
  await api("PUT", `/api/notes/${randomUUID()}`, { timezone: "America/Chicago", ...note, attachments: [{ clientId: file, kind: "photo", mimeType: "image/jpeg", byteSize: picture.length, sha256: createHash("sha256").update(picture).digest("hex") }] });
  await page.evaluate(async ({ file, bytes }) => { await fetch(`/api/media/${file}`, { method: "PUT", credentials: "include", headers: { "content-type": "application/octet-stream" }, body: Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0)) }); }, { file, bytes: picture.toString("base64") });
};
await withPhoto({ capturedAt: "2018-11-04T20:00:00.000-06:00", text: "Campfire" });
const photo = page.getByLabel("Photo. Tap to see it larger.").filter({ visible: true });
const large = button("Close photo");
/** It hears the keys from the moment it has the focus. */
const openPhoto = async () => { await photo.click(); await large.and(page.locator(":focus")).waitFor(); };
await page.goto(`${base}/lists`, { waitUntil: "networkidle" });
await page.goto(`${base}/day/2018-11-04`, { waitUntil: "networkidle" });
await openPhoto();
await back();
say("Back with a photo open large closes the photo and stays on the day", await at("/day/2018-11-04") && !(await large.count()) && await seen("Campfire", true), page.url());
for (const [how, close] of [["a tap", () => large.click()], ["Escape", () => page.keyboard.press("Escape")]]) {
  await openPhoto();
  await close();
  say(`${how} closes it too`, await until(async () => !(await page.locator("[aria-modal=true]").count()), 20));
}
await back();
say("and then one press of Back is enough to leave the day", await at("/lists"), page.url());
await page.goto(base, { waitUntil: "networkidle" });
await box("Journal entry").fill("Walked home");
await button("Expand writing area").click();
await button("Return to journal").waitFor();
await back();
say("the large writing area is closed by Back too, with its words still in the box", await at("/") && (await button("Expand writing area").count()) === 1 && (await box("Journal entry").inputValue()) === "Walked home", page.url());

// ── A low window, where the page scrolls by itself to what you write in ───
const journal = box("Journal entry");
const has = async (field, words) => (await field.inputValue()) === words;
await journal.fill("");
for (const [width, height] of [[360, 560], [844, 390], [1360, 600]]) {
  await page.setViewportSize({ width, height });
  await page.goto(base, { waitUntil: "networkidle" });
  await journal.click();
  await page.waitForTimeout(500);
  await page.keyboard.type("Walked home", { delay: 10 });
  say(`in a window of ${width} × ${height} one tap is enough to write on the start page`, await has(journal, "Walked home"), await journal.inputValue());
  await page.mouse.wheel(0, 150);
  await page.waitForTimeout(300);
  await page.keyboard.type(", slowly");
  say("and you can write on after turning the wheel", await has(journal, "Walked home, slowly"), await journal.inputValue());
  await journal.fill("");
}
await page.goto(`${base}/log`, { waitUntil: "networkidle" });
await button("Pick several entries").click();
await line(/^Fish fry/).click();
await button("Put a tag on it").click();
await page.waitForTimeout(500);
await page.keyboard.type("November", { delay: 10 });
say("the question for a tag in the log can be answered without a tap on it", await has(box("Which tag?"), "November"), await box("Which tag?").inputValue());
await page.setViewportSize({ width: 1280, height: 900 });

// ── What the tab is called ────────────────────────────────────────────────
const tab = (name) => until(async () => (await page.title()) === name, 40);
const nell = randomUUID();
await save("Rowing", "2018-10-14", { newThings: [{ id: nell, kind: "person", name: "Nell Brandt" }], links: [{ thingId: nell, role: "with", detail: { medium: "in_person" } }] });
await page.goto(base, { waitUntil: "networkidle" });
say("the tab of the start page has the name of the app", await tab("Forget Me Not"), await page.title());
await link("Search your log").first().click();
say("in the log it says so", await tab("Your log · Forget Me Not"), await page.title());
await page.getByRole("link", { name: /Open Nell Brandt$/ }).filter({ visible: true }).first().click();
say("on somebody's page it is their name", await tab("Nell Brandt · Forget Me Not"), await page.title());
await back();
say("and back in the log the log again", await tab("Your log · Forget Me Not"), await page.title());
for (const [path, name] of [["/tag/outside", "#outside"], ["/day/2018-10-14", "Sun, Oct 14, 2018"], ["/import", "Import and export"], ["/nonsense", "No such page"]]) {
  await page.goto(`${base}${path}`, { waitUntil: "networkidle" });
  say(`opened by its address it says “${name}”`, await tab(`${name} · Forget Me Not`), await page.title());
}

// ── A narrow window, without room for the menu at the side ────────────────
const menu = page.getByRole("navigation").filter({ visible: true });
const marked = async () => (await menu.locator("[aria-current=page]").allInnerTexts()).join();
const read = randomUUID();
await api("PUT", `/api/lists/${read}`, { name: "To read" });
// The second is what a window of 1280 × 900 has room for at 200 %.
for (const [width, height] of [[700, 900], [640, 450]]) {
  await page.setViewportSize({ width, height });
  const without = [];
  for (const path of [`/thing/${nell}`, `/list/${read}`, "/tag/outside", "/day/2018-10-14", "/connections", "/nonsense"]) {
    await page.goto(`${base}${path}`, { waitUntil: "networkidle" });
    if (!(await until(async () => (await menu.getByRole("link").count()) === 4 && (await menu.boundingBox()).y > height - 80, 10))) without.push(path);
  }
  say(`a window of ${width} × ${height} has the menu at the bottom of every page`, without.length === 0, `not on ${without.join(" ")}`);
}
await page.goto(`${base}/list/${read}`, { waitUntil: "networkidle" });
say("which says where you are, as the one at the side does", (await menu.count()) === 1 && (await marked()) === "Lists", (await menu.count()) ? await marked() : "no menu");
await shot("narrow-list");
// On a phone the whole date would take one line on some days and two on others, and what you press to go on would move away under your finger.
await page.setViewportSize({ width: 360, height: 780 });
const heights = [];
for (const day of ["2018-05-04", "2018-09-26"]) {
  await page.goto(`${base}/day/${day}`, { waitUntil: "networkidle" });
  const ways = page.getByRole("button", { name: /^‹ |›$/ }).filter({ visible: true });
  await until(async () => (await ways.count()) === 2);
  for (const way of await ways.all()) heights.push(Math.round((await way.boundingBox()).y));
}
say("on a phone the ways to the days beside it are at the same height on every day", heights.length === 4 && new Set(heights).size === 1, heights.join(", "));
say("under the whole date, in two parts", await seen("September 26", true) && (await page.getByLabel("Wednesday, September 26, 2018", { exact: true }).count()) === 1);
await shot("narrow-day");
const rowing = (await api("GET", "/api/log?q=rowing")).json.entries[0].id;
const noWay = [];
for (const path of ["/log", "/lists", "/tags", "/trips", "/photos", "/questions", "/shared", "/connections", "/import", "/tag/outside", "/day/2018-10-14", `/thing/${nell}`, `/list/${read}`, `/entry/${rowing}`]) {
  await page.goto(`${base}${path}`, { waitUntil: "networkidle" });
  if (!(await until(async () => (await button("Start page").count()) === 1, 10))) noWay.push(path.replace(nell, "somebody"));
}
say("every page that is opened by its address has a way to the start page", noWay.length === 0, `not ${noWay.join(" ")}`);
await button("Start page").click();
say("which leads there", await at("/"), page.url());
// A low one has no room for all of the question for a tag, once there are some to choose from.
await save("Packed the car", "2018-10-13", { tags: ["cozy", "garden", "lake trip", "Friday fish", "Santa Fe 2018", "Chicago with Grandma", "health"] });
await page.setViewportSize({ width: 640, height: 400 });
await page.goto(`${base}/log`, { waitUntil: "networkidle" });
await button("Pick several entries").click();
await line(/^Fish fry/).click();
await button("Put a tag on it").click();
await box("Which tag?").waitFor();
/** How high the part of a page is that scrolls with something. */
const partWith = (its) => its.evaluate((one) => { while (one.parentElement && !/auto|scroll/.test(getComputedStyle(one).overflowY)) one = one.parentElement; return Math.round(one.getBoundingClientRect().height); });
say("in a low window some of the log stays in sight above the question for a tag", (await partWith(search)) >= 60, `${await partWith(search)} pixels of it`);
const field = await box("Which tag?").boundingBox();
await page.mouse.move(field.x + 50, field.y + 10);
await page.mouse.wheel(0, 600);
await page.waitForTimeout(300);
const cancel = await button("Put no tag on").boundingBox();
say("whose end can be reached with the wheel", cancel.y + cancel.height <= (await menu.boundingBox()).y, `it ends at ${Math.round(cancel.y + cancel.height)}, the menu begins at ${Math.round((await menu.boundingBox()).y)}`);
await shot("low-which-tag");
// What a phone of 412 pixels has room for with everything at twice the size.
await page.setViewportSize({ width: 206, height: 458 });
await api("PUT", `/api/lists/${randomUUID()}`, { name: "Restaurants to try" });
/** Words that run over the right edge of the page, or of the card or the button they are in. */
const beyond = () => page.evaluate(() => {
  const out = [];
  const walk = document.createTreeWalker(document.querySelector("main"), NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const range = document.createRange();
    range.selectNodeContents(walk.currentNode);
    const { right, width } = range.getBoundingClientRect();
    let box = walk.currentNode.parentElement;
    while (box !== document.body && parseFloat(getComputedStyle(box).borderRightWidth) === 0) box = box.parentElement;
    if (width > 1 && right > box.getBoundingClientRect().right + 0.5) out.push(walk.currentNode.textContent);
  }
  return out.join(" | ");
});
for (const [path, words] of [["/", "Restaurants to try"], ["/lists", "Restaurants to try"], ["/log", "#Chicago with Grandma"], [`/thing/${nell}`, "In your log"]]) {
  await page.goto(`${base}${path}`, { waitUntil: "networkidle" });
  const isThere = await seen(words, true);
  say(`at twice the size on a phone nothing runs over the edge of ${path === "/" ? "the start page" : path.replace(nell, "somebody")}`, isThere && (await beyond()) === "", isThere ? await beyond() : `no ${words}`);
}
await page.goto(base, { waitUntil: "networkidle" });
const light = await page.getByRole("button", { name: /^(Dark|Light) mode$/ }).filter({ visible: true }).boundingBox();
say("and the button for light and dark is on it", light.x + light.width <= 206, `it ends at ${Math.round(light.x + light.width)}`);
await shot("twice-start");
// What was written by hand, or on another day, has no time. So on its day it is what it says that stands beside “Edit”.
const thanks = "2018-11-22";
await save("Restaurants we tried", thanks);
await save(null, thanks, { body: "Thanksgiving dinner at the neighbors" });
await save(null, thanks, { links: [{ thingId: nell, role: "with", detail: { medium: "in_person" } }] });
await withPhoto({ capturedAt: "2018-11-24T20:00:00.000-06:00", day: thanks, text: null });
/** Words that are broken in two, or run into an “Edit”. */
const torn = () => page.evaluate(() => {
  const out = [];
  const edits = [...document.querySelectorAll("main [aria-label^='Edit ']")].map((one) => one.getBoundingClientRect());
  const walk = document.createTreeWalker(document.querySelector("main"), NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    if (walk.currentNode.parentElement.closest("[aria-label^='Edit ']")) continue;
    for (const { 0: word, index } of walk.currentNode.textContent.matchAll(/[\p{L}\p{N}]+/gu)) {
      const range = document.createRange();
      range.setStart(walk.currentNode, index);
      range.setEnd(walk.currentNode, index + word.length);
      const its = [...range.getClientRects()];
      if (its.some(({ top }) => top !== its[0].top) || its.some((one) => edits.some((edit) => one.right > edit.left && one.left < edit.right && one.bottom > edit.top && one.top < edit.bottom))) out.push(word);
    }
  }
  return out.join(" | ");
});
await page.goto(`${base}/day/${thanks}`, { waitUntil: "networkidle" });
const allThere = await until(async () => (await page.getByRole("button", { name: /^Edit / }).filter({ visible: true }).count()) === 4);
say("nor is a word of an entry broken in two on its day, or in the way of “Edit”", allThere && (await torn()) === "", allThere ? await torn() : "not all of the entries");
await shot("twice-day");
const wish = box("Put something on a list, or start a new one");
const hidden = () => wish.evaluate((its) => its.scrollHeight - its.clientHeight);
for (const width of [206, 320]) {
  await page.setViewportSize({ width, height: 640 });
  await page.goto(`${base}/lists`, { waitUntil: "networkidle" });
  const atFirst = await hidden();
  await wish.fill("Start a packing list for Austin: passport, charger, and whatever else we forgot the last time");
  await wish.fill("");
  say(`${width} pixels wide, the box on the Lists page has room for all of its example, also when it is empty again`, atFirst === 0 && (await hidden()) === 0, `${atFirst} and ${await hidden()} pixels of it are hidden`);
}
await shot("small-lists");
await page.setViewportSize({ width: 1280, height: 900 });
await page.goto(`${base}/day/${thanks}`, { waitUntil: "networkidle" });
/** Whether something stands to the left of an “Edit”, on the same line. */
const beside = async (its, called) => {
  if (!(await its.count())) return false;
  const [one, edit] = [await its.boundingBox(), await button(`Edit ${called}`).boundingBox()];
  return one.y < edit.y + edit.height && edit.y < one.y + one.height && one.x + one.width < edit.x;
};
say("an entry with neither title nor words has who was there beside “Edit”, and no empty line", await beside(page.getByRole("link", { name: /Open Nell Brandt$/ }).filter({ visible: true }), "Nell Brandt"));
say("and one that is only a photo says that it has no words", await beside(visible("An entry without words", true), "An entry without words"));
await shot("no-words");

// ── An address that leads nowhere ─────────────────────────────────────────
const nowhere = "There is no page at this address.";
await page.goto(`${base}/nonsense`, { waitUntil: "networkidle" });
say("an address that is none says so, on a page of the app", await seen(nowhere, true) && !(await visible("Unmatched Route").count()));
await shot("nowhere");
await link("Back to the start").click();
const start = () => until(async () => (await box("Journal entry").count()) === 1);
say("with the way to the start page", await at("/") && await start(), page.url());
await page.goto(`${base}/_sitemap`, { waitUntil: "networkidle" });
say("the address where the router lists the app's files is none either", await seen(nowhere, true) && !(await visible("index.tsx").count()), page.url());
await page.goto(`${base}/share`, { waitUntil: "networkidle" });
const nothingShared = await seen("Nothing was shared.");
if (nothingShared) await button("Close").click();
say("the page that other apps on a phone share to says that there is nothing, and leads on", nothingShared && (await start()), nothingShared ? page.url() : "an empty page");
let asked = [];
page.on("request", (request) => asked.push(new URL(request.url()).pathname));
for (const [kind, words, title] of [["list", "No such list.", "No such page"], ["thing", "Nothing here.", "No such page"], ["entry", "No such entry.", "Entry"], ["tag", "Nothing has this tag.", "#whenever"]]) {
  for (const which of [randomUUID(), "whenever"]) {
    asked = [];
    await page.goto(`${base}/${kind}/${which}`);
    const says = await seen(words, true);
    const times = asked.filter((path) => path.startsWith("/api/") && path.endsWith(`/${which}`)).length;
    say(`/${kind}/${which === "whenever" ? which : "…"} says at once that it is not there, and not to try again`, says && times === 1 && !(await button("Try again").count()) && (await button("Start page").count()) === 1, `${says ? "said" : "not said"}, asked ${times} times`);
  }
  const top = () => page.locator("h1").last().textContent();
  say(`with “${title}” at the top and on the tab`, (await tab(`${title} · Forget Me Not`)) && (await top()) === title, `“${await top()}” and “${await page.title()}”`);
}
for (const [kind, there] of [["list", "lists"], ["thing", "things"]]) {
  await page.route(`**/api/${there}/*`, (route) => route.abort());
  await page.goto(`${base}/${kind}/${randomUUID()}`);
  say(`without a connection /${kind}/… still has something to try again`, await seen("Could not reach the server.") && (await button("Try again").count()) === 1);
  const top = await page.locator("h1").last().textContent();
  say("and says at the top and on the tab that it was not loaded", (await tab("Not loaded · Forget Me Not")) && top === "Not loaded", `“${top}” and “${await page.title()}”`);
  await page.unroute(`**/api/${there}/*`);
}

say(`no errors in the browser${errors.length ? ": " + errors[0] : ""}`, errors.length === 0);
await browser.close();
console.log(failed ? `${failed} failed` : "all ok");
process.exit(failed ? 1 : 0);
