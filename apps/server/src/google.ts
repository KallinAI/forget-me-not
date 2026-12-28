import { createHash } from "node:crypto";
import { FROM_APP, GOOGLE_PAGE, GOOGLE_SAID } from "@forget-me-not/schema";
import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { createRemoteJWKSet, errors, jwtVerify } from "jose";
import { z } from "zod";
import type { Db } from "./db/client.ts";
import type { Env } from "./env.ts";
import { kindOf } from "./faults.ts";
import { findUserByInbox } from "./users.ts";

/**
 * Login with a Google account, for whoever has an account here under the same address.
 *
 * The app sends people to Google's own page. Google sends them back to a page of this server, with
 * a token it has signed that says which address is theirs. That stands behind the # of the address,
 * which no browser sends along, so it is in no log. The page hands it to the app, and the app here.
 */

const LOGIN = "https://accounts.google.com/o/oauth2/v2/auth";
const KEYS = "https://www.googleapis.com/oauth2/v3/certs";
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];

type Settings = Pick<Env, "BASE_URL" | "GOOGLE_CLIENT_ID" | "GOOGLE_STAND_IN">;

/** The page at Google to log in at, but for what a device has to add. Null when it is not set up. */
export function googleLoginPage({ BASE_URL, GOOGLE_CLIENT_ID, GOOGLE_STAND_IN }: Settings): string | null {
  if (!GOOGLE_CLIENT_ID) return null;
  const page = new URL(LOGIN);
  if (GOOGLE_STAND_IN) {
    // Whoever reaches this server under another name, like an emulator, reaches what stands in for Google under that one, too.
    page.protocol = "http:";
    page.host = `${new URL(BASE_URL).hostname}:${new URL(GOOGLE_STAND_IN).port}`;
  }
  page.search = String(
    new URLSearchParams({
      client_id: GOOGLE_CLIENT_ID,
      redirect_uri: new URL(GOOGLE_PAGE, BASE_URL).href,
      response_type: "id_token",
      scope: "openid email",
      // Somebody with several accounts is asked which one it is to be.
      prompt: "select_account",
    }),
  );
  return page.href;
}

const NOT_WORKED = "That login with Google did not work. Try again, or have a code emailed to you.";
const NOT_REACHED = "This server could not reach Google just now. Try again in a moment, or have a code emailed to you.";

/** What Google says of somebody. `hd` is the company or school whose addresses Google looks after for it. */
const signed = z.object({ nonce: z.string(), email: z.email(), email_verified: z.literal(true), hd: z.string().min(1).optional() });

/** Whether it was no fault of the token: the keys it is held against did not come, or were none. */
const isUnreached = (error: unknown): boolean => !(error instanceof errors.JOSEError) || [errors.JOSEError, errors.JWKSTimeout, errors.JWKSInvalid].some(({ code }) => code === error.code);

/**
 * Takes what Google signed, and logs in whoever has an account here under that address. It never makes one.
 *
 * The device thinks up a secret, tells Google only its hash (`nonce`), and tells the secret here. So a token is good
 * for nothing in other hands: one that was caught on the way back into the app, or one that was made for another
 * page that logs in with the same client ID.
 */
export function googleLogin({ db, env, log }: { db: Db; env: Settings & { GOOGLE_CLIENT_ID: string }; log: (line: string) => void }) {
  const keys = createRemoteJWKSet(new URL(env.GOOGLE_STAND_IN ? `${env.GOOGLE_STAND_IN}${new URL(KEYS).pathname}` : KEYS));
  /** For the log, which hears what sort of thing was wrong and never whose login it was. */
  const turnDown = (why: string) => {
    log(`A login with Google was turned down: ${why}.`);
    return new APIError("UNAUTHORIZED", { message: NOT_WORKED });
  };

  return {
    id: "google",
    endpoints: {
      signInGoogle: createAuthEndpoint("/sign-in/google", { method: "POST", body: z.object({ token: z.string().max(10_000), secret: z.string().min(32).max(200) }) }, async (ctx) => {
        const { token, secret } = ctx.body;
        const { payload } = await jwtVerify(token, keys, { issuer: ISSUERS, audience: env.GOOGLE_CLIENT_ID, algorithms: ["RS256"], maxTokenAge: "10m", clockTolerance: "1m" }).catch((error: unknown) => {
          if (!isUnreached(error)) throw turnDown(kindOf(error));
          log(`Google's keys could not be loaded: ${kindOf(error)}.`);
          throw new APIError("SERVICE_UNAVAILABLE", { message: NOT_REACHED });
        });
        const said = signed.safeParse(payload);
        if (!said.success) throw turnDown("no address that Google has checked");
        const { nonce, email, hd } = said.data;
        if (nonce !== createHash("sha256").update(secret).digest("hex")) throw turnDown("it was begun somewhere else");
        // Of any other address, Google only knows that it was theirs when they made their account there.
        if (!hd && !email.toLowerCase().endsWith("@gmail.com")) {
          throw new APIError("FORBIDDEN", { message: `${email} is not an address from Google, so Google cannot say whose it is today. Have a code emailed to it instead.` });
        }
        const account = await findUserByInbox(db, email);
        const user = account && (await ctx.context.internalAdapter.findUserById(account.id));
        if (!user) throw new APIError("FORBIDDEN", { message: `There is no account here for ${email}. Pick another Google account, or have a code emailed to the address you log in with.` });
        await setSessionCookie(ctx, { session: await ctx.context.internalAdapter.createSession(user.id), user });
        return ctx.json({ success: true });
      }),
    },
  } satisfies BetterAuthPlugin;
}

const STYLE = `
:root { color-scheme: dark; }
body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #30211C; color: #F4E7D3; font: 17px/1.5 system-ui, sans-serif; text-align: center; }
main { padding: 32px; max-width: 360px; }
h1 { font: 500 30px/1.2 Georgia, serif; margin: 20px 0 8px; }
p { margin: 0; color: #D5C1A8; }
a { display: block; margin-top: 28px; padding: 14px 20px; border-radius: 12px; background: #DDB365; color: #30211C; font-weight: 600; text-decoration: none; }
[hidden] { display: none; }
`;

/** Clears the address first, or what Google said would be in the history of the browser. */
const script = (scheme: string) => `
const said = location.hash.slice(1);
history.replaceState(null, "", location.pathname);
if (new URLSearchParams(said).get("state") === ${JSON.stringify(FROM_APP)}) {
  const back = document.getElementById("back");
  back.href = ${JSON.stringify(`${scheme}://login#`)} + said;
  back.hidden = false;
  document.getElementById("more").textContent = "The app opens by itself. If it does not, press the button.";
  location.replace(back.href);
} else {
  try { sessionStorage.setItem(${JSON.stringify(GOOGLE_SAID)}, said); } catch {}
  location.replace("/login");
}
`;

const hashOf = (text: string) => `'sha256-${createHash("sha256").update(text).digest("base64")}'`;

/**
 * The page that Google sends people back to. It has nothing to show for longer than a moment: it hands what
 * Google said to the app, or to the login page in the same tab. A phone may not go on to the app by itself,
 * so there is a button for that, too. Nothing runs on this page but what is in it.
 */
export function googleReturnPage(scheme: string): { html: string; policy: string } {
  const run = script(scheme);
  return {
    policy: `default-src 'none'; img-src 'self'; style-src ${hashOf(STYLE)}; script-src ${hashOf(run)}; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    html: `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Forget Me Not</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<img src="/flower.png" alt="" width="72" height="72">
<h1>Logging you in</h1>
<p id="more">One moment.</p>
<a id="back" hidden>Open Forget Me Not</a>
</main>
<script>${run}</script>
</body>
</html>
`,
  };
}
