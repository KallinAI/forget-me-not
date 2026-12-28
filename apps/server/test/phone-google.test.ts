import { createHash, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { fromTheApp } from "./phone.ts";

/**
 * A login with Google on the phone (apps/mobile/src/lib/google.ts): how it is begun, and which of
 * the links that come into the app count for one. The browser, what the phone keeps, and Android
 * bringing the app back to the front are stand-ins.
 */

interface App {
  redirectSystemPath: (link: { path: string; initial: boolean }) => string;
  goToGoogle: (page: string) => Promise<void>;
  useGoogleLogin: () => { token: string; secret: string } | null;
}

const code = fromTheApp("app/+native-intent.ts", "lib/google.ts");
const PAGE = "https://accounts.test/auth?client_id=ours";
const hashOf = (words: string) => createHash("sha256").update(words).digest("hex");
const comingBack = (said: string) => `forgetmenot://login#state=app&${said}`;

function aPhone() {
  const kept = new Map<string, string>();
  const state = { opened: [] as string[], tabs: true, browser: true };
  let front = (_state: string) => {};
  /** What Google was told of the last login that was begun. */
  const nonce = () => new URL(state.opened.at(-1) ?? "").searchParams.get("nonce");

  /** Starts the app. What the phone keeps is there again, and nothing else. */
  const start = async (): Promise<App> => {
    const open = (address: string, can: boolean) => (can ? void state.opened.push(address) : Promise.reject(new Error("no app for that")));
    const store = { getLengthSync: () => kept.size, getItemSync: (key: string) => kept.get(key) ?? null, setItemSync: (key: string, value: string) => kept.set(key, value), removeItemSync: (key: string) => kept.delete(key) };
    const its: Record<string, unknown> = {
      react: { createContext: () => ({}), useSyncExternalStore: (_follow: unknown, now: () => unknown) => now() },
      "react-native": {
        Platform: { OS: "android" },
        AppState: { addEventListener: (_: string, listener: typeof front) => ((front = listener), { remove: () => (front = () => {}) }) },
        Linking: { openURL: async (address: string) => open(address, state.browser) },
      },
      "expo-crypto": { CryptoDigestAlgorithm: { SHA256: "SHA-256" }, getRandomBytes: (many: number) => new Uint8Array(randomBytes(many)), digestStringAsync: async (_: string, words: string) => hashOf(words) },
      "expo-web-browser": { openBrowserAsync: async (address: string) => open(address, state.tabs) },
      "expo-sqlite/kv-store": { __esModule: true, default: store },
    };
    const module = { exports: {} };
    new Function("require", "module", "exports", await code)((name: string) => its[name], module, module.exports);
    return module.exports as App;
  };
  return { state, nonce, start, comeToFront: () => front("active"), goToBack: () => front("background") };
}

describe("a login with Google on the phone", () => {
  it("is begun with a secret that Google only hears the hash of", async () => {
    const phone = aPhone();
    const app = await phone.start();
    let isBack = false;
    const going = app.goToGoogle(PAGE).then(() => (isBack = true));
    await expect.poll(() => phone.state.opened.length).toBe(1);
    const asked = new URL(phone.state.opened[0] ?? "").searchParams;
    expect([asked.get("client_id"), asked.get("state")]).toEqual(["ours", "app"]);

    // The page waits for as long as they are in the browser.
    phone.goToBack();
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(isBack).toBe(false);
    expect(app.redirectSystemPath({ path: comingBack("id_token=a.b-c.d_e&authuser=0"), initial: false })).toBe("");
    phone.comeToFront();
    await going;
    const login = app.useGoogleLogin();
    expect(login?.token).toBe("a.b-c.d_e");
    expect(hashOf(login?.secret ?? "")).toBe(phone.nonce());
    // Nobody could guess it, and the next one is another.
    expect(login?.secret).toMatch(/^[0-9a-f]{64}$/);
    void app.goToGoogle(PAGE);
    await expect.poll(() => phone.state.opened.length).toBe(2);
    expect(phone.nonce()).not.toBe(hashOf(login?.secret ?? ""));
  });

  it("goes on when Android closed the app in the meantime", async () => {
    const phone = aPhone();
    void (await phone.start()).goToGoogle(PAGE);
    await expect.poll(() => phone.state.opened.length).toBe(1);
    const app = await phone.start();
    // The app opens for it, so it has to open somewhere. The login page comes up by itself there.
    expect(app.redirectSystemPath({ path: comingBack("id_token=a.b.c"), initial: true })).toBe("/");
    const login = app.useGoogleLogin();
    expect([login?.token, hashOf(login?.secret ?? "")]).toEqual(["a.b.c", phone.nonce()]);
  });

  it("does not count when it was begun by somebody else, or a second time", async () => {
    const phone = aPhone();
    const first = await phone.start();
    // Anybody can make a link like this, with a login of their own in it.
    expect(first.redirectSystemPath({ path: comingBack("id_token=a.b.c"), initial: false })).toBe("");
    expect(first.useGoogleLogin()).toBeNull();
    void first.goToGoogle(PAGE);
    await expect.poll(() => phone.state.opened.length).toBe(1);
    first.redirectSystemPath({ path: comingBack("id_token=a.b.c"), initial: false });
    expect(first.useGoogleLogin()).not.toBeNull();
    // The page in the browser still has its button.
    const again = await phone.start();
    again.redirectSystemPath({ path: comingBack("id_token=a.b.c"), initial: true });
    expect(again.useGoogleLogin()).toBeNull();
  });

  it("is over without a word for whoever said no, and leaves anything else to the server", async () => {
    const phone = aPhone();
    for (const [said, token] of [["error=access_denied", undefined], ["error=server_error", ""]] as const) {
      const app = await phone.start();
      void app.goToGoogle(PAGE);
      await expect.poll(() => phone.state.opened.length).toBeGreaterThan(token === undefined ? 0 : 1);
      app.redirectSystemPath({ path: comingBack(said), initial: false });
      expect(app.useGoogleLogin()?.token).toBe(token);
    }
  });

  it("opens in the browser itself where that has no tabs for apps, and says so where there is none", async () => {
    const phone = aPhone();
    const app = await phone.start();
    phone.state.tabs = false;
    void app.goToGoogle(PAGE);
    await expect.poll(() => phone.state.opened.length).toBe(1);
    phone.state.browser = false;
    await expect(app.goToGoogle(PAGE)).rejects.toThrow();
  });

  it("leaves every other link alone", async () => {
    const app = await aPhone().start();
    for (const path of ["forgetmenot://capture?kind=note", "forgetmenot://login", "forgetmenot://login?from=elsewhere", "/log"]) expect(app.redirectSystemPath({ path, initial: false })).toBe(path);
    expect(app.redirectSystemPath({ path: "forgetmenot://expo-sharing/#login#state=app", initial: false })).toBe("/share");
  });
});
