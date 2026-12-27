import { Paths } from "expo-file-system";

/** Whether there is no room left for a photo or a few minutes of recording. What goes wrong then goes wrong because of that. */
export function phoneIsFull(): boolean {
  return Paths.availableDiskSpace < 20_000_000;
}
