import Storage from "expo-sqlite/kv-store";

/** The phone version of keep.ts: the system may close the app at any time while another one is in front. */
const PREFIX = "unsent ";

export function keptWords(key: string): string {
  try {
    return Storage.getItemSync(PREFIX + key) ?? "";
  } catch {
    return "";
  }
}

/** Done before the next letter comes. Left to finish by themselves, an earlier one could be the last to be written, and stay. */
export function keepWords(key: string, words: string): void {
  try {
    if (words) Storage.setItemSync(PREFIX + key, words);
    else Storage.removeItemSync(PREFIX + key);
  } catch {
    // The phone is full, say. Then the words last as long as the page.
  }
}

/** The app is there once. */
export function onKeptElsewhere(_hear: (key: string, words: string) => void): void {}

/** Whether there are any, whatever they are about. */
export function areWordsKept(): boolean {
  try {
    return Storage.getAllKeysSync().some((key) => key.startsWith(PREFIX) && Storage.getItemSync(key)?.trim());
  } catch {
    return false;
  }
}

/** For logging out. */
export function forgetWords(): void {
  try {
    for (const key of Storage.getAllKeysSync()) if (key.startsWith(PREFIX)) Storage.removeItemSync(key);
  } catch {
    // Nothing was kept, or it cannot be read.
  }
}
