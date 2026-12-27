import { EXPORT_FILE, type ImportFormat } from "./import.ts";
import { isTimelineFile } from "./timeline.ts";
import { pathsInZip } from "./zip.ts";

/**
 * Which of the files that can come in one is. Picked in the wrong place, a file
 * is nothing but mistakes from the first line to the last, and all that helps is
 * to hear where it belongs.
 */
export type FileSort = ImportFormat | "timeline";

/** The columns of a library export from Goodreads. Without these it is another file. */
export const GOODREADS_COLUMNS = ["Book Id", "Title", "Author", "Exclusive Shelf"] as const;

/** Enough of a file to know it by. Some are hundreds of megabytes. */
const BEGINNING = 5000;
/** A Timeline from an Android phone, or from a download from Google. */
const BY_GOOGLE = /^\{\s*"(?:semanticSegments|rawSignals|userLocationProfile|timelineObjects|locations)"/;
/** An iPhone writes a list, and says what is on it in any order. */
const BY_AN_IPHONE = /^\[[^]*"(?:topCandidate|timelinePath|timelineMemory)"/;

/** Null when it is none of them. */
export function whichFile(text: string): FileSort | null {
  const beginning = text.slice(0, BEGINNING).trimStart();
  const [line = ""] = beginning.split("\n", 1);
  if (GOODREADS_COLUMNS.every((name) => line.includes(name))) return "goodreads";
  if (BY_GOOGLE.test(beginning) || BY_AN_IPHONE.test(beginning)) return "timeline";
  // Records with a slip in the first of them are still records, and hear which line it is in.
  return /^\{.*"type"\s*:/.test(line) ? "clio" : null;
}

/** The same for a zip file, by what is in it. */
export async function whichZip(zip: Blob): Promise<FileSort | null> {
  const paths = await pathsInZip(zip);
  if (paths.some((path) => path === EXPORT_FILE || path.endsWith(`/${EXPORT_FILE}`))) return "clio";
  return paths.some(isTimelineFile) ? "timeline" : null;
}
