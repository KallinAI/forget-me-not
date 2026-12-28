import { afterEach, describe, expect, it, vi } from "vitest";
import { fromTheApp } from "./phone.ts";

/**
 * A newer app on the phone (apps/mobile/src/lib/update.native.ts). It is loaded from the
 * server, and Android installs it. The phone's files, its connection and Android's own
 * page for installing are stand-ins here.
 */

interface AppFile {
  build: number;
  bytes: number;
}
interface Loading {
  signal: AbortSignal;
  onProgress: (now: { bytesWritten: number; totalBytes: number }) => void;
}
interface Update {
  isNewer: (app: AppFile) => boolean;
  dropUpdate: () => void;
  installUpdate: (app: AppFile, left: AbortSignal, onPart: (part: number) => void) => Promise<string | null>;
}

const code = fromTheApp("lib/update.native.ts");
const NEWER = { build: 200, bytes: 1000 };
const IS_LOADED = "file:///cache/update/forget-me-not-200.apk";

async function aPhone({ build = "100" as string | null, OS = "android" } = {}) {
  /** What is on the phone, and how large that is. */
  const files = new Map<string, number>();
  const folders = new Set(["file:///cache"]);
  const state = {
    loaded: [] as string[],
    /** What Android was asked to install. */
    asked: [] as [uri: string, mimeType: string][],
    canInstall: true,
    /** How the connection does. Answers with how much came. */
    connection: async ({ onProgress }: Loading): Promise<number> => {
      onProgress({ bytesWritten: 500, totalBytes: 1000 });
      return 1000;
    },
  };
  type Part = string | { uri: string };
  const uriOf = (parts: Part[]) => parts.map((part) => (typeof part === "string" ? part : part.uri)).join("/");
  class Directory {
    readonly uri: string;
    constructor(...parts: Part[]) {
      this.uri = uriOf(parts);
    }
    get exists() {
      return folders.has(this.uri);
    }
    create() {
      if (this.exists) throw new Error("it already exists");
      folders.add(this.uri);
    }
    delete() {
      if (!this.exists) throw new Error("it does not exist");
      folders.delete(this.uri);
      for (const file of files.keys()) if (file.startsWith(`${this.uri}/`)) files.delete(file);
    }
  }
  class File {
    readonly uri: string;
    constructor(...parts: Part[]) {
      this.uri = uriOf(parts);
    }
    get exists() {
      return files.has(this.uri);
    }
    get size() {
      return files.get(this.uri) ?? 0;
    }
    static async downloadFileAsync(url: string, to: File, how: Loading) {
      if (!folders.has(to.uri.slice(0, to.uri.lastIndexOf("/")))) throw new Error("there is no such folder");
      if (to.exists) throw new Error("Destination already exists");
      state.loaded.push(url);
      files.set(to.uri, await state.connection(how));
      return to;
    }
    async preview({ mimeType }: { mimeType: string }) {
      if (!state.canInstall) throw new Error("No app can preview files of that type.");
      state.asked.push([this.uri, mimeType]);
    }
  }
  const its: Record<string, unknown> = {
    "expo-application": { nativeBuildVersion: build },
    "expo-file-system": { File, Directory, Paths: { cache: new Directory("file:///cache") } },
    "react-native": { Platform: { OS } },
    "@/lib/config": { API_URL: "https://log.test" },
    "@/lib/auth": { sessionHeaders: async () => ({}), lookAtLogin: () => {} },
  };
  const module = { exports: {} as Update };
  new Function("require", "module", "exports", await code)((name: string) => its[name], module, module.exports);
  const parts: number[] = [];
  const install = (app: AppFile = NEWER, left = new AbortController().signal) => module.exports.installUpdate(app, left, (part) => parts.push(part));
  return { ...module.exports, state, files, folders, parts, install };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("an update of the app on the phone", () => {
  it("is offered when the server has a newer one, and only then", async () => {
    const phone = await aPhone({ build: "100" });
    expect([99, 100, 101].map((build) => phone.isNewer({ build, bytes: 1 }))).toEqual([false, false, true]);
    // An app that does not know its own number would offer the same one forever.
    expect((await aPhone({ build: null })).isNewer(NEWER)).toBe(false);
    // The file is for Android.
    expect((await aPhone({ OS: "ios" })).isNewer(NEWER)).toBe(false);
  });

  it("is loaded, and Android is asked to install it", async () => {
    const phone = await aPhone();
    expect(await phone.install()).toBeNull();
    expect(phone.state.loaded).toEqual(["https://log.test/forget-me-not.apk"]);
    expect(phone.state.asked).toEqual([[IS_LOADED, "application/vnd.android.package-archive"]]);
    expect(phone.parts).toEqual([0.5]);
  });

  it("is not loaded again by whoever said no to Android first, until there is another one", async () => {
    const phone = await aPhone();
    for (const app of [NEWER, NEWER, { build: 201, bytes: 1000 }]) expect(await phone.install(app)).toBeNull();
    expect(phone.state.loaded).toHaveLength(2);
    expect(phone.state.asked.map(([uri]) => uri)).toEqual([IS_LOADED, IS_LOADED, "file:///cache/update/forget-me-not-201.apk"]);
    // Only the last one takes up room.
    expect([...phone.files.keys()]).toEqual(["file:///cache/update/forget-me-not-201.apk"]);
    phone.dropUpdate();
    phone.dropUpdate();
    expect([phone.files.size, phone.folders.size]).toEqual([0, 1]);
  });

  it("is not handed to Android when only part of it came, and loaded anew the next time", async () => {
    const phone = await aPhone();
    const { connection } = phone.state;
    phone.state.connection = async () => 400;
    expect(await phone.install()).toContain("The update could not be loaded.");
    phone.state.connection = () => Promise.reject(new Error("Unable to download a file: response has status: 502"));
    expect(await phone.install()).toContain("The update could not be loaded.");
    expect(phone.state.asked).toEqual([]);
    phone.state.connection = connection;
    expect(await phone.install()).toBeNull();
    expect(phone.state.asked).toHaveLength(1);
  });

  it("does not wait forever for a connection that has gone quiet", async () => {
    vi.useFakeTimers();
    const phone = await aPhone();
    phone.state.connection = () => new Promise(() => {});
    let said: string | null = null;
    void phone.install().then((problem) => (said = problem));
    await vi.advanceTimersByTimeAsync(31_000);
    expect(said).toContain("The update could not be loaded.");
  });

  it("does not come up any more once its page is gone", async () => {
    const phone = await aPhone();
    const leaving = new AbortController();
    phone.state.connection = async () => {
      leaving.abort();
      return 1000;
    };
    expect(await phone.install(NEWER, leaving.signal)).toBeNull();
    expect(phone.state.asked).toEqual([]);
  });

  it("says so when Android does not open it", async () => {
    const phone = await aPhone();
    phone.state.canInstall = false;
    expect(await phone.install()).toBe("Android did not open the update.");
  });
});
