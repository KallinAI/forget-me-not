import type { ImportFormat } from "@forget-me-not/schema";

/** Not in the app on a phone: see pickFile.ts. */
export const canPickFile = false;

export const pickFile = (_format: ImportFormat): Promise<null> => Promise.resolve(null);
export const pickTimeline = (_onPicked: () => void): Promise<null> => Promise.resolve(null);
export const download = (_url: string): void => undefined;
