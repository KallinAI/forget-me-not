import type { ImportFormat, Timeline } from "@forget-me-not/schema";
import type { Turned } from "@/components/Offers";
import type { SpotNames } from "@/components/TimelineFound";
import { keptByAccount } from "./perAccount";
import type { PickedFile } from "./pickFile";

/** A file you picked. */
export interface FromFile {
  /** The import's own id, so that sending it twice brings it in once. */
  id: string;
  format: ImportFormat;
  file: PickedFile;
}

/** Your years of photos, and what you want from them. */
export interface FromPhotos {
  id: string;
  /** The year to start with. Null for the one the server thinks best. */
  from: number | null;
  turned: Turned;
}

/** Your Timeline as it was read here, and what you want from it. */
export interface FromTimeline extends FromPhotos {
  name: string;
  its: Timeline;
  names: SpotNames;
}

/** What is open on the Import page when it is no pasted note (pastedNote.ts), and what you said about it. One of the three at a time. */
export interface OpenImport {
  file: FromFile | null;
  photos: FromPhotos | null;
  timeline: FromTimeline | null;
  /** What you said about names and entries that may be in the log already. */
  said: Record<string, string>;
}

const NOTHING: OpenImport = { file: null, photos: null, timeline: null, said: {} };
const open = keptByAccount(NOTHING, ({ file, photos, timeline }) => (file ?? photos ?? timeline) !== null);

export const useOpenImport = open.useIt;
export const changeImport = open.change;
/** Opens one of them, in the place of whatever was open, or none. */
export const openImport = (userId: string, what: Partial<Omit<OpenImport, "said">> | null): void => open.put(userId, what && { ...NOTHING, ...what });
/** Once it is in there is nothing left to pick. */
export function importIsIn(userId: string, id: string): void {
  const { file, photos, timeline } = open.of(userId);
  if ((file ?? photos ?? timeline)?.id === id) open.put(userId, null);
}
export const forgetOpenImports = open.forget;
/** Whether closing the tab would lose something you picked or answered. */
export const isAnythingPicked = (): boolean => open.some(({ photos, timeline, said }) => Object.keys({ ...photos?.turned, ...timeline?.turned, ...timeline?.names, ...said }).length > 0);
