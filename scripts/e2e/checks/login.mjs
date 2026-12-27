// Logging in, and a login that ends while a page is open: what is typed there has to be there afterwards. In a real browser.
//   node login.mjs <base> <email> <stack log> <shots folder>
import { readFileSync } from "node:fs";
import { open } from "./session.mjs";
const [base, email, logFile, shots] = process.argv.slice(2);
/** Has an account of their own on this server (check-one.sh). */
const somebodyElse = "other@example.test";
const { browser, context, page } = await open({ base, email, logFile, viewport: { width: 412, height: 915 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
const shot = async (name) => { await page.waitForTimeout(200); await page.screenshot({ path: `${shots}/${name}.png` }); };
let failed = 0;
const say = (what, ok, more = "") => { if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok || !more ? "" : `: ${more}`}`); };
const until = async (test, times = 80) => { for (let i = 0; i < times; i++) { if (await test()) return true; await page.waitForTimeout(100); } return false; };
const has = async (text, exact = false, where = page) => (await where.getByText(text, { exact }).filter({ visible: true }).count()) > 0;
const seen = (text, exact = false, where = page) => until(() => has(text, exact, where));
const button = (name, where = page) => where.getByRole("button", { name, exact: true }).filter({ visible: true });
const box = (name) => page.getByLabel(name, { exact: true }).filter({ visible: true });
const api = (method, path, body) => page.evaluate(async ({ method, path, body }) => {
  const res = await fetch(path, { method, credentials: "include", headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null) };
}, { method, path, body });

const ENDED = "Your login has ended.";
const DID_NOT_GO = "Your login had ended, so that did not go through. Try again.";
const emailBox = page.getByPlaceholder("you@example.com");
const loginIsUp = () => until(async () => (await emailBox.count()) === 1 && (await emailBox.isVisible()));
const codes = () => [...readFileSync(logFile, "utf8").matchAll(/login code is (\d{6})/g)].map((m) => m[1]);
/** What to try on the login page, up to the code from the mail. */
async function askForCode(who) {
  await emailBox.fill(who);
  const before = codes().length;
  await button("Email me a code").click();
  await page.getByPlaceholder("000000").waitFor();
  await until(() => codes().length > before);
  return codes().at(-1) ?? "";
}
async function logIn(who, press = () => button("Log in").click()) {
  await page.getByPlaceholder("000000").fill(await askForCode(who));
  await press();
  await until(async () => (await page.getByPlaceholder("000000").count()) === 0);
}
/** The login ends on its own, as after ninety days, or when a browser forgets its cookies. */
async function loseLogin() {
  const login = await context.cookies();
  await context.clearCookies();
  return login;
}
/** Somebody comes back to this tab from another one. It looks no more than every five seconds, so its clock is put forward. */
async function comeBack() {
  await page.clock.fastForward(6000);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange", { bubbles: true })));
}

// ── A server that does not say whether there is a login ────────────────────
const CHECK = "**/api/auth/get-session*";
await page.route(CHECK, (route) => route.fulfill({ status: 502, body: "Bad gateway" }));
await page.goto(base);
say("a server that does not answer is no reason to ask for your email", await seen("The server did not answer.") && (await emailBox.count()) === 0 && (await button("Try again").count()) === 1);
await page.waitForTimeout(5000);
say("nor is one that goes on like that", await has("The server did not answer.") && (await emailBox.count()) === 0);
await shot("login-no-answer");
await page.unroute(CHECK);
say("once it does, your pages come by themselves", await until(async () => (await box("Journal entry").count()) === 1));
await page.route(CHECK, (route) => route.abort());
await page.goto(`${base}/tags`);
await seen("The server did not answer.");
await page.unroute(CHECK);
await button("Try again").click();
say("or when you press the button, and it is the page you wanted", await until(async () => (await button("Make a tag").count()) === 1, 20) && new URL(page.url()).pathname === "/tags", page.url());

// ── The start page ─────────────────────────────────────────────────────────
const words = "Walked along the river until it got dark";
await page.clock.install();
await page.goto(base, { waitUntil: "networkidle" });
await box("Journal entry").fill(words);
await loseLogin();
const enter = () => page.keyboard.press("Enter");
await button("Save entry").focus();
await enter();
say("saving something after the login ended leads to the login page", await loginIsUp() && await seen(ENDED));
await shot("login-ended");
await logIn(email, enter);
say("after logging in it is still there, with what became of it", await until(async () => (await emailBox.count()) === 0 && (await box("Journal entry").inputValue().catch(() => "")) === words) && await has(DID_NOT_GO));
await shot("login-back");
say("with the keyboard you are where you were", await until(() => button("Save entry").evaluate((its) => its === document.activeElement), 20));
await button("Save entry").click();
say("and can be saved", await seen("Saved", true) && (await box("Journal entry").inputValue()) === "");

await button("Expand writing area").click();
await box("Journal entry").fill("A long evening, written in the large box");
let login = await loseLogin();
await button("Save entry").click();
say("the login page also comes over the large box", await loginIsUp() && await until(() => emailBox.evaluate((its) => { const { x, y, width, height } = its.getBoundingClientRect(); return document.elementFromPoint(x + width / 2, y + height / 2) === its; })));
say("nothing under it can be reached with the keyboard", await until(async () => {
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press("Tab");
    if (await page.evaluate(() => document.activeElement?.closest('[role="dialog"]')?.querySelector('[placeholder="you@example.com"]') === null)) return false;
  }
  return true;
}, 1));
await context.addCookies(login);
await comeBack();
say("logged in again in another tab, this one goes on by itself", await until(async () => (await emailBox.count()) === 0) && (await box("Journal entry").inputValue()) === "A long evening, written in the large box");
await button("Return to journal").click();
await box("Journal entry").fill("");

// ── Boxes that do not keep their words by themselves ───────────────────────
const nell = crypto.randomUUID();
await api("PUT", `/api/entries/${crypto.randomUUID()}`, { date: "2025-11-04", title: "Coffee with Nell", newThings: [{ id: nell, kind: "person", name: "Nell Brandt" }], links: [{ thingId: nell, role: "with", detail: { medium: "in_person" } }] });
await page.goto(`${base}/thing/${nell}`, { waitUntil: "networkidle" });
await button("Change what is known about Nell Brandt").click();
await box("Notes").fill("Likes rye bread");
login = await loseLogin();
await button("Save").click();
say("the login page comes up on somebody's page too, without another address", await loginIsUp() && page.url() === `${base}/thing/${nell}`);
await page.reload({ waitUntil: "networkidle" });
say("opened afresh it is the plain login page", await loginIsUp() && !(await has(ENDED)));
await context.addCookies(login);
await page.goto(`${base}/thing/${nell}`, { waitUntil: "networkidle" });
await button("Change what is known about Nell Brandt").click();
await box("Notes").fill("Likes rye bread, and walks everywhere");
await loseLogin();
await comeBack();
say("coming back to the tab is enough to hear that the login ended", await loginIsUp() && await seen(ENDED));
say("and the tab does not say any more whose page it was", (await page.title()) === "Forget Me Not", await page.title());
// Whatever the page was reading would be tried once more by now, and fail.
await page.clock.fastForward(3000);
await page.waitForTimeout(500);
await context.addCookies(login);
await comeBack();
say("the tab has the name of the page again", await until(async () => (await page.title()) === "Nell Brandt · Forget Me Not", 20), await page.title());
say("a half-written change is still open afterwards, and the page has no complaint", await until(async () => (await emailBox.count()) === 0 && (await box("Notes").inputValue().catch(() => "")) === "Likes rye bread, and walks everywhere") && !(await has(DID_NOT_GO)));
await button("Save").click();
say("and can be saved", await until(async () => (await box("Notes").count()) === 0) && await seen("Likes rye bread, and walks everywhere"));

login = await loseLogin();
await page.getByRole("link", { name: "Open Nov 4, 2025", exact: true }).filter({ visible: true }).focus();
await enter();
await loginIsUp();
await context.addCookies(login);
await comeBack();
say("on a page that was opened under the login page the keyboard begins at the top of it", await until(() => page.evaluate(() => document.activeElement.getAttribute("aria-label")?.endsWith(", back") === true), 30) && new URL(page.url()).pathname === "/day/2025-11-04", page.url());

// ── A day ──────────────────────────────────────────────────────────────────
await page.goto(`${base}/day/2025-11-04`, { waitUntil: "networkidle" });
await box("What happened that day?").fill("Rain all morning");
login = await loseLogin();
await button("Add to this day").click();
say("and on a day", await loginIsUp());
await context.addCookies(login);
await comeBack();
say("where the box is as it was", await until(async () => (await emailBox.count()) === 0 && (await box("What happened that day?").inputValue().catch(() => "")) === "Rain all morning") && await has(DID_NOT_GO));
await button("Add to this day").click();
say("and works", await until(async () => (await box("What happened that day?").inputValue()) === "") && (await api("GET", "/api/days/2025-11-04")).json.notes.some(({ text }) => text === "Rain all morning"));
await button("Write an entry by hand").click();
await box("Title").fill("A walk after the rain");

// ── Somebody else logs in there ────────────────────────────────────────────
await loseLogin();
await button("Save").click();
await loginIsUp();
await logIn(somebodyElse);
say("somebody else who logs in there comes to their own start page", await until(async () => new URL(page.url()).pathname === "/" && (await box("Journal entry").count()) === 1));
await page.waitForTimeout(500);
const theirs = await page.content();
say("and sees nothing of the one before", !theirs.includes("A walk after the rain") && !theirs.includes("Rain all morning") && !theirs.includes("Nell") && (await page.getByLabel("Title", { exact: true }).count()) === 0);
await shot("login-somebody-else");

// ── Logging out, which is another thing ────────────────────────────────────
await page.goto(`${base}/tags`, { waitUntil: "networkidle" });
await button("Make a tag").click();
await box("What it is for").fill("Gone by then");
const second = await context.newPage();
await second.goto(base, { waitUntil: "networkidle" });
await button("Log out", second).click();
say("logging out in one tab closes the pages of the other", await loginIsUp() && !(await has(ENDED)) && (await page.getByLabel("What it is for", { exact: true }).count()) === 0);
await second.close();
await logIn(email);
await page.setViewportSize({ width: 1280, height: 900 });
await page.goto(`${base}/thing/${nell}`, { waitUntil: "networkidle" });
await button("Change what is known about Nell Brandt").click();
await box("Notes").fill("Gone by then");
await button("Log out").click();
say("logging out here asks first, for what is in an open form", await seen("Something you wrote or changed is not saved yet. It is gone when you log out."));
await button("Yes, log out").click();
say("and then closes this one", await loginIsUp() && !(await has(ENDED)) && (await page.getByLabel("Notes", { exact: true }).count()) === 0 && !(await page.content()).includes("Nell"));
await shot("login-logged-out");

// ── A code that does not work ──────────────────────────────────────────────
await page.setViewportSize({ width: 412, height: 915 });
// From somewhere else, since one caller gets five codes in five minutes, and these come on top of the ones above.
await context.setExtraHTTPHeaders({ "x-forwarded-for": "203.0.113.7" });
const codeBox = page.getByPlaceholder("000000");
const WRONG = "That code did not work. Check it, or have another email sent.";
const CUT_OFF = "Could not reach the server. Check your connection and try again.";
const first = await askForCode(somebodyElse);
const wrong = first === "123456" ? "654321" : "123456";
await codeBox.fill(wrong);
await button("Log in").click();
say("a wrong code says what to do, with a button for it", await seen(WRONG) && (await button("Send another email").count()) === 1);
await shot("login-wrong-code");
let mails = codes().length;
await button("Send another email").click();
say("it sends one, and says that it can be the same code", await seen("Another email was asked for. Use the code in the newest one. It can be the same code as before, and works for 10 minutes.") && await until(() => codes().length === mails + 1) && codes().at(-1) === first);
say("the box is empty for it, and there is no complaint any more", (await codeBox.inputValue()) === "" && !(await has(WRONG)));
await shot("login-asked-again");
for (let i = 0; i < 2; i++) {
  await codeBox.fill(wrong);
  await button("Log in").click();
  await seen(WRONG);
}
await codeBox.fill(first);
await button("Log in").click();
await page.waitForTimeout(500);
mails = codes().length;
const isDead = await has(WRONG);
await button("Send another email").click();
await until(() => codes().length === mails + 1);
say("after three wrong ones the code is no good, and the next email has another", isDead && codes().length === mails + 1 && codes().at(-1) !== first);
await codeBox.fill(codes().at(-1) ?? "");
await button("Use a different email").click();
say("another email can be typed instead, and that is a button too", await until(async () => (await emailBox.count()) === 1) && (await emailBox.inputValue()) === somebodyElse);
await askForCode(somebodyElse);
await codeBox.fill(codes().at(-1) ?? "");
for (const [name, address] of [["Send another email", "**/api/auth/email-otp/**"], ["Log in", "**/api/auth/sign-in/**"]]) {
  await page.route(address, (route) => route.abort(), { times: 1 });
  await button(name).click();
  say(`without a connection "${name}" says so, and can be tried again`, await seen(CUT_OFF) && (await codeBox.inputValue()).length === 6 && (await button("Log in").count()) === 1);
}
// From one address the server takes ten codes and asks for five emails in five minutes. These are somebody else's tries, so they cost none of the guesses for this code.
await context.setExtraHTTPHeaders({ "x-forwarded-for": "203.0.113.8" });
const nobody = "nobody@example.test";
for (let i = 0; i < 10; i++) await api("POST", "/api/auth/sign-in/email-otp", { email: nobody, otp: wrong });
for (let i = 0; i < 5; i++) await api("POST", "/api/auth/email-otp/send-verification-otp", { email: nobody, type: "sign-in" });
const TOO_MANY = "Too many tries in a short time. Try again in 5 minutes.";
for (const name of ["Log in", "Send another email"]) {
  const [answer] = await Promise.all([page.waitForResponse((response) => response.url().includes("/api/auth/") && response.request().method() === "POST"), button(name).click()]);
  say(`after too many tries "${name}" says so, and when to try again`, answer.status() === 429 && await seen(TOO_MANY, true) && !(await has(WRONG)) && (await codeBox.inputValue()).length === 6, `${answer.status()} ${(await page.getByText(/tries|try again|did not work/i).filter({ visible: true }).allInnerTexts()).join(" | ")}`);
}
await shot("login-too-many");
await context.setExtraHTTPHeaders({ "x-forwarded-for": "203.0.113.7" });
await button("Log in").click();
say("the code in the newest email logs you in", await until(async () => (await codeBox.count()) === 0) && await until(async () => (await box("Journal entry").count()) === 1));

console.log(errors.length ? `page errors:\n${errors.join("\n")}` : "no page errors");
say("nothing went wrong in the page", errors.length === 0);
await browser.close();
process.exit(failed ? 1 : 0);
