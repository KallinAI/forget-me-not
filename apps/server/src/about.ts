import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import type { AppFile } from "@forget-me-not/schema";
import { z } from "zod";

/** What scripts/android-install.sh writes down beside the app file it made. */
const written = z.object({ build: z.number().int().positive(), bytes: z.number().int().positive() });

/**
 * The Android app file in the folder with the browser build. Null when there is none, and as long as
 * what is written beside it is about another one: a phone would load a file that is not what it was offered.
 */
export async function appFile(folder: string | undefined): Promise<AppFile | null> {
  if (!folder) return null;
  try {
    const app = written.parse(JSON.parse(await readFile(join(folder, "forget-me-not.json"), "utf8")));
    return (await stat(join(folder, "forget-me-not.apk"))).size === app.bytes ? app : null;
  } catch {
    return null;
  }
}
