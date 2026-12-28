import { type Directory, File } from "expo-file-system";
import { withTimeLimit } from "./api";

/** Loading is given up on when nothing has moved for this long. */
const QUIET_MS = 30_000;

/**
 * Loads a file from the server, into a folder or to the place it is to have.
 * Stops when `left` says that nobody waits for it any more. `onPart` hears how
 * much of it is here, from 0 to 1.
 */
export const loadFile = (uri: string, to: Directory | File, left: AbortSignal, onPart: (part: number) => void, headers: Record<string, string> = {}): Promise<File> =>
  withTimeLimit(QUIET_MS, (timeIsUp, stillMoving) => {
    const stop = new AbortController();
    for (const signal of [timeIsUp, left]) signal.addEventListener("abort", () => stop.abort());
    return File.downloadFileAsync(uri, to, {
      headers,
      signal: stop.signal,
      onProgress: ({ bytesWritten, totalBytes }) => {
        stillMoving(QUIET_MS);
        onPart(totalBytes > 0 ? bytesWritten / totalBytes : 0);
      },
    });
  });
