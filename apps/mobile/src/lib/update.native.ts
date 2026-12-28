import type { AppFile } from "@forget-me-not/schema";
import { nativeBuildVersion } from "expo-application";
import { Directory, File, Paths } from "expo-file-system";
import { Platform } from "react-native";
import { API_URL } from "./config";
import { loadFile } from "./loadFile.native";

/** Where the app file is for everybody, a browser too. */
export const APP_FILE = `${API_URL}/forget-me-not.apk`;

const NOT_LOADED = "The update could not be loaded. Check your connection, and that there is room on this phone, and try again.";
const NOT_OPENED = "Android did not open the update.";

/** Whether that is a newer app than this one. */
export const isNewer = ({ build }: AppFile): boolean => Platform.OS === "android" && build > Number(nativeBuildVersion ?? Infinity);

/** The phone may clear this folder whenever it needs the room. */
const folder = () => new Directory(Paths.cache, "update");

/** Lets go of what was loaded. It is large, and nobody needs it once it is installed. */
export function dropUpdate(): void {
  const loaded = folder();
  if (loaded.exists) loaded.delete();
}

/**
 * Loads the newer app and hands it to Android, which asks whether to install it.
 * It stays on the phone until then, for whoever said no at first, or had to
 * allow it to this app before. Answers with what went wrong, or nothing.
 */
export async function installUpdate({ build, bytes }: AppFile, left: AbortSignal, onPart: (part: number) => void): Promise<string | null> {
  const file = new File(folder(), `forget-me-not-${build}.apk`);
  try {
    if (!file.exists || file.size !== bytes) {
      dropUpdate();
      folder().create();
      await loadFile(APP_FILE, file, left, onPart);
    }
    if (file.size !== bytes) return NOT_LOADED;
  } catch {
    return NOT_LOADED;
  }
  if (left.aborted) return null;
  return file.preview({ mimeType: "application/vnd.android.package-archive" }).then(
    () => null,
    () => NOT_OPENED,
  );
}
