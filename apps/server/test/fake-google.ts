import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { exportJWK, generateKeyPair, type JWTPayload, SignJWT } from "jose";

/**
 * A stand-in for Google's login: the page where you pick an account, and the keys that what it
 * says is signed with. It is as strict as the real one about what it is asked.
 *
 * The tests start it from code. On its own, with the one address it sends people back to:
 *   npx tsx apps/server/test/fake-google.ts 8799 http://10.0.2.2:8791/auth/google
 */
export const CLIENT_ID = "stand-in.apps.googleusercontent.com";

/** Who is logged in to Google in this browser. The first one's address is looked after by Google for a company. */
const ACCOUNTS = [{ email: "tester@example.test", hd: "example.test" }, { email: "stranger@gmail.com" }];
const NAME = "a-key";

/** What Google says of somebody, but for what a test says is different. */
const claims = (different: JWTPayload): JWTPayload => ({ iss: "https://accounts.google.com", aud: CLIENT_ID, azp: CLIENT_ID, sub: "110169484474386276334", email_verified: true, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600, ...different });

export async function startFakeGoogle(port = 0, sendsBackTo?: string) {
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const state = { hasKeys: true, keysAsked: 0 };
  /** What it says, signed by itself or by somebody who has another key and calls it the same. */
  const says = (different: JWTPayload, key = privateKey) => new SignJWT(claims(different)).setProtectedHeader({ alg: "RS256", kid: NAME, typ: "JWT" }).sign(key);

  const server = createServer(async ({ url: path = "/" }, res) => {
    const url = new URL(path, "http://127.0.0.1");
    const html = (status: number, body: string) => res.writeHead(status, { "content-type": "text/html; charset=utf-8" }).end(`<!doctype html><meta name="viewport" content="width=device-width"><title>Stand-in for Google</title>${body}`);

    if (url.pathname === "/oauth2/v3/certs") {
      state.keysAsked++;
      if (!state.hasKeys) return void res.writeHead(502).end("Bad gateway");
      return void res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ keys: [{ ...(await exportJWK(publicKey)), kid: NAME, alg: "RS256", use: "sig" }] }));
    }

    if (url.pathname === "/o/oauth2/v2/auth") {
      const asked = Object.fromEntries(url.searchParams);
      const { nonce, redirect_uri = "" } = asked;
      if (asked.client_id !== CLIENT_ID) return void html(401, "Error 401: invalid_client");
      if (sendsBackTo && redirect_uri !== sendsBackTo) return void html(400, "Error 400: redirect_uri_mismatch");
      if (asked.response_type !== "id_token" || !asked.scope?.split(" ").includes("openid") || !nonce) return void html(400, "Error 400: invalid_request");
      const back = (said: Record<string, string>) => `${redirect_uri}#${new URLSearchParams({ ...(asked.state ? { state: asked.state } : {}), ...said })}`;
      const ways = await Promise.all(ACCOUNTS.map(async (account) => `<p><a href="${back({ id_token: await says({ ...account, nonce }), authuser: "0", prompt: "none" })}">${account.email}</a></p>`));
      return void html(200, `<h1>Choose an account</h1>${ways.join("")}<p><a href="${back({ error: "access_denied" })}">Cancel</a></p>`.replaceAll("&", "&amp;"));
    }
    html(404, "Not found");
  });
  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));

  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    state,
    says,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const google = await startFakeGoogle(Number(process.argv[2] ?? 8799), process.argv[3]);
  console.log(`stand-in Google on ${google.url}`);
}
