// Logging in with a Google account, there and back, with a stand-in for Google. In a real browser.
//   node google.mjs <base> <email> <stack log> <shots folder>
import { chromium } from "playwright-core";
const [base, email, , shots] = process.argv.slice(2);
const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext({ viewport: { width: 412, height: 915 }, timezoneId: "America/Chicago" });
const page = await context.newPage();
page.setDefaultTimeout(8000);
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
const shot = async (name) => { await page.waitForTimeout(200); await page.screenshot({ path: `${shots}/${name}.png` }); };
let failed = 0;
const say = (what, ok, more = "") => { if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok || !more ? "" : `: ${more}`}`); };
const until = async (test, times = 80) => { for (let i = 0; i < times; i++) { if (await test()) return true; await page.waitForTimeout(100); } return false; };
const seen = (text) => until(async () => (await page.getByText(text).filter({ visible: true }).count()) > 0);
const button = (name) => page.getByRole("button", { name, exact: true }).filter({ visible: true });
const google = button("Continue with Google");
const emailBox = page.getByPlaceholder("you@example.com");
const isIn = () => until(async () => (await page.getByLabel("Journal entry", { exact: true }).filter({ visible: true }).count()) === 1);
const pick = (who) => page.getByRole("link", { name: who, exact: true }).click();
const account = page.getByRole("heading", { name: "Choose an account" });
/** What this tab keeps of a login, which nobody needs once it is over. */
const left = () => page.evaluate(() => Object.keys(sessionStorage).filter((name) => /google/i.test(name)));

/** Every request that came in from this tab. */
const asked = [];
page.on("request", (request) => asked.push(request.url()));

await page.goto(base, { waitUntil: "networkidle" });
say("the login page offers Google and email", (await google.count()) === 1 && (await emailBox.count()) === 1);
say("Google comes first", (await google.boundingBox()).y < (await emailBox.boundingBox()).y);
await shot("google-login");

// ── There and back ─────────────────────────────────────────────────────────
await google.click();
await account.waitFor();
await page.goBack();
say("whoever comes back without picking an account can go there again", await until(async () => (await google.count()) === 1 && (await google.isEnabled())));
await google.click();
await account.waitFor();
await pick("Cancel");
say("whoever says no there is on the login page, without a word about it", await until(async () => (await google.count()) === 1) && (await page.getByText(/did not work|no account/).count()) === 0 && (await left()).length === 0);

await google.click();
await pick("stranger@gmail.com");
say("an account of Google's that has none here is told so", await seen("There is no account here for stranger@gmail.com."), await page.locator("body").innerText());
say("and can go on with another, or with email", (await google.isEnabled()) && (await emailBox.isVisible()));
await shot("google-no-account");

// ── Links that somebody else made ──────────────────────────────────────────
const cookies = async () => (await context.cookies()).filter(({ name }) => name.includes("session_token")).length;
await google.click();
const theirs = await page.getByRole("link", { name: email, exact: true }).getAttribute("href");
await page.goto(base, { waitUntil: "networkidle" });
await page.evaluate(() => sessionStorage.clear());
await page.goto(theirs);
await google.waitFor();
say("a login that was begun elsewhere logs nobody in", (await cookies()) === 0 && (await left()).length === 0);

// ── In ─────────────────────────────────────────────────────────────────────
await google.click();
await account.waitFor();
await page.route("**/api/auth/sign-in/google", async (route) => { await new Promise((go) => setTimeout(go, 1500)); await route.continue(); });
await pick(email);
say("on the way back it says what it is doing", await seen("Logging you in") && (await emailBox.count()) === 0);
await shot("google-logging-in");
say("and then you are in", await isIn() && new URL(page.url()).pathname === "/", page.url());
await page.unroute("**/api/auth/sign-in/google");
say("nothing of it stays in the tab", (await left()).length === 0);
say("what Google said was in no address that was asked for", !asked.some((url) => url.startsWith(base) && url.includes("id_token")));
for (let i = 0; i < 4 && !page.url().includes("/o/oauth2/"); i++) await page.goBack().catch(() => null);
await page.goto(base, { waitUntil: "networkidle" });
say("the login holds when the page is loaded anew", await isIn());

// ── When something is in the way ───────────────────────────────────────────
await context.clearCookies();
await page.goto(base, { waitUntil: "networkidle" });
await google.click();
await account.waitFor();
await page.route("**/api/auth/sign-in/google", (route) => route.abort());
await pick(email);
say("without a connection it says so, and can be tried again", await seen("Could not reach the server.") && (await google.isEnabled()));
await page.unroute("**/api/auth/sign-in/google");
await google.click();
await pick(email);
say("which works", await isIn());

await context.clearCookies();
await page.route("**/api/about", (route) => route.abort());
await page.goto(base);
say("while the server does not say whether there is Google, there is email", await until(async () => (await emailBox.count()) === 1) && (await google.count()) === 0);
await page.unroute("**/api/about");
say("and Google as well once it does", await until(async () => (await google.count()) === 1));

// ── Another name of the same server ────────────────────────────────────────
await page.goto(base.replace("127.0.0.1", "localhost"), { waitUntil: "networkidle" });
say("under a name that Google does not lead back to, there is only email", (await emailBox.count()) === 1 && (await google.count()) === 0);

say("no errors on the pages", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(failed ? 1 : 0);
