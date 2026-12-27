import { Directory, File, Paths } from "expo-file-system";
import type { FileSource } from "@/components/PictureViewer";
import { withTimeLimit } from "./api";
import { lookAtLogin } from "./auth";

/** Loading is given up on when nothing has moved for this long. */
const QUIET_MS = 30_000;
const NOT_LOADED = "The video could not be loaded. Check your connection, and that there is room on this phone, and try again.";
const NO_PLAYER = "No app on this phone plays this video. You can watch it in a browser.";

/** The one that was loaded last stays, to be there at once when it is watched again. One is enough, since they can be large. */
let last: { uri: string; file: File } | null = null;

async function load({ uri, headers = {} }: FileSource, left: AbortSignal, onPart: (part: number) => void): Promise<File> {
  if (last?.uri === uri && last.file.exists) return last.file;
  // The phone may clear this folder whenever it needs the room.
  const folder = new Directory(Paths.cache, "video");
  if (folder.exists) folder.delete();
  folder.create();
  const file = await withTimeLimit(QUIET_MS, (timeIsUp, stillMoving) => {
    const stop = new AbortController();
    for (const signal of [timeIsUp, left]) signal.addEventListener("abort", () => stop.abort());
    return File.downloadFileAsync(uri, folder, {
      headers,
      signal: stop.signal,
      onProgress: ({ bytesWritten, totalBytes }) => {
        stillMoving(QUIET_MS);
        onPart(totalBytes > 0 ? bytesWritten / totalBytes : 0);
      },
    });
  });
  if (!file.exists) throw new Error("Another one was asked for meanwhile, and this one made room for it.");
  last = { uri, file };
  return file;
}

/**
 * Has the phone show a video in its own player. That one can only read files, and has no login,
 * so what is on the server is loaded first: `onPart` hears how much of it is here, from 0 to 1.
 * Nothing opens any more once `left` says that whoever asked has gone on. Answers with what went wrong, or nothing.
 */
export async function showVideo(source: FileSource, mimeType: string, left: AbortSignal, onPart: (part: number) => void): Promise<string | null> {
  const file = await (source.uri.startsWith("file:") ? new File(source.uri) : load(source, left, onPart).catch(() => null));
  if (left.aborted) return null;
  if (!file) {
    // It may be because the login has ended. Then the login page says so.
    lookAtLogin();
    return NOT_LOADED;
  }
  return file.preview({ mimeType }).then(
    () => null,
    () => NO_PLAYER,
  );
}
