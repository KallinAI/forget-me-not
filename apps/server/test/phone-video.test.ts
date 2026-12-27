import { afterEach, describe, expect, it, vi } from "vitest";
import { fromTheApp } from "./phone.ts";

/**
 * A video on a note, on the phone (apps/mobile/src/lib/showVideo.native.ts). The app has no
 * player for it, so it hands the phone's own one a file. The phone's files, its connection
 * and that player are stand-ins here.
 */

type ShowVideo = (source: { uri: string; headers?: Record<string, string> }, mimeType: string, left: AbortSignal, onPart: (part: number) => void) => Promise<string | null>;
interface Loading {
  headers: Record<string, string>;
  signal: AbortSignal;
  onProgress: (now: { bytesWritten: number; totalBytes: number }) => void;
}

const code = fromTheApp("lib/showVideo.native.ts");
const SERVER = "https://log.test/api/media";
const LOGIN = { Cookie: "session=1" };

async function aPhone() {
  const files = new Set(["file:///documents/capture/1.mp4"]);
  const state = {
    /** What was loaded from the server, and with what. */
    loaded: [] as [uri: string, headers: Record<string, string>][],
    /** What the phone's player was given. */
    shown: [] as [uri: string, mimeType: string][],
    hasPlayer: true,
    /** How the connection does. */
    connection: async ({ onProgress }: Loading): Promise<void> => {
      onProgress({ bytesWritten: 5, totalBytes: 10 });
      onProgress({ bytesWritten: 10, totalBytes: 10 });
    },
  };
  const uriOf = (parts: (string | { uri: string })[]) => parts.map((part) => (typeof part === "string" ? part : part.uri)).join("/");
  class Directory {
    readonly uri: string;
    exists = true;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = uriOf(parts);
    }
    create() {}
    delete() {
      for (const file of files) if (file.startsWith(`${this.uri}/`)) files.delete(file);
    }
  }
  class File {
    readonly uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = uriOf(parts);
    }
    get exists() {
      return files.has(this.uri);
    }
    /** Named by the server's address, like on the phone: the last part of it, with what the type is called. */
    static async downloadFileAsync(url: string, folder: Directory, how: Loading) {
      state.loaded.push([url, how.headers]);
      const file = new File(folder, "file.mp4");
      files.add(file.uri);
      await state.connection(how);
      return file;
    }
    async preview({ mimeType }: { mimeType: string }) {
      if (!this.exists) throw new Error("File does not exist");
      if (!state.hasPlayer) throw new Error("No app can preview files of type 'video/mp4'.");
      state.shown.push([this.uri, mimeType]);
    }
  }
  const its: Record<string, unknown> = {
    "expo-file-system": { File, Directory, Paths: { cache: new Directory("file:///cache") } },
    "react-native": { Platform: { OS: "android" } },
    "@/lib/config": { API_URL: "https://log.test" },
    "@/lib/auth": { sessionHeaders: async () => LOGIN, lookAtLogin: () => {} },
  };
  const module = { exports: {} as { showVideo: ShowVideo } };
  new Function("require", "module", "exports", await code)((name: string) => its[name], module, module.exports);
  const parts: number[] = [];
  const show = (id: string, left = new AbortController().signal) =>
    module.exports.showVideo(id.startsWith("file:") ? { uri: id } : { uri: `${SERVER}/${id}/file`, headers: LOGIN }, "video/mp4", left, (part) => parts.push(part));
  return { state, files, parts, show };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("a video on the phone", () => {
  it("is loaded with your login, and shown in the phone's own player", async () => {
    const phone = await aPhone();
    expect(await phone.show("a")).toBeNull();
    expect(phone.state.loaded).toEqual([[`${SERVER}/a/file`, LOGIN]]);
    expect(phone.state.shown).toEqual([["file:///cache/video/file.mp4", "video/mp4"]]);
    expect(phone.parts).toEqual([0.5, 1]);
  });

  it("is not loaded again to be watched again, until another one takes its place", async () => {
    const phone = await aPhone();
    for (const id of ["a", "a", "b", "a"]) expect(await phone.show(id)).toBeNull();
    expect(phone.state.loaded.map(([uri]) => uri)).toEqual(["a", "b", "a"].map((id) => `${SERVER}/${id}/file`));
    expect(phone.state.shown).toHaveLength(4);
    // The phone may clear it away at any time.
    phone.files.clear();
    expect(await phone.show("a")).toBeNull();
    expect(phone.state.loaded).toHaveLength(4);
  });

  it("needs no connection while it is still on the phone", async () => {
    const phone = await aPhone();
    expect(await phone.show("file:///documents/capture/1.mp4")).toBeNull();
    expect(phone.state.loaded).toEqual([]);
    expect(phone.state.shown).toEqual([["file:///documents/capture/1.mp4", "video/mp4"]]);
  });

  it("does not open once you have gone on, and is not loaded any further", async () => {
    const phone = await aPhone();
    const leaving = new AbortController();
    let stopped = false;
    phone.state.connection = async ({ signal }) => {
      leaving.abort();
      stopped = signal.aborted;
    };
    await phone.show("a", leaving.signal);
    expect(stopped).toBe(true);
    expect(phone.state.shown).toEqual([]);
  });

  it("says so when it cannot be loaded", async () => {
    const phone = await aPhone();
    phone.state.connection = () => Promise.reject(new Error("Unable to download a file: response has status: 502"));
    expect(await phone.show("a")).toContain("The video could not be loaded.");
    phone.state.connection = async () => {};
    expect(await phone.show("a")).toBeNull();
  });

  it("does not wait forever for a connection that has gone quiet", async () => {
    vi.useFakeTimers();
    const phone = await aPhone();
    let stopped = false;
    phone.state.connection = ({ signal, onProgress }) =>
      new Promise(() => {
        signal.addEventListener("abort", () => (stopped = true));
        // It moves for a while first, for longer than it may be quiet.
        for (let second = 0; second <= 60; second += 20) setTimeout(() => onProgress({ bytesWritten: second, totalBytes: 100 }), second * 1000);
      });
    let said: string | null = null;
    void phone.show("a").then((problem) => (said = problem));
    await vi.advanceTimersByTimeAsync(80_000);
    expect(said).toBeNull();
    await vi.advanceTimersByTimeAsync(11_000);
    expect(said).toContain("The video could not be loaded.");
    expect(stopped).toBe(true);
  });

  it("says so when nothing on the phone plays it, and where it can be watched", async () => {
    const phone = await aPhone();
    phone.state.hasPlayer = false;
    expect(await phone.show("a")).toBe("No app on this phone plays this video. You can watch it in a browser.");
  });
});
