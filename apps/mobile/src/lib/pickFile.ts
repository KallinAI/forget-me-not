import { EXPORT_FILE, type FileSort, type ImportFormat, isTimelineFile, textInZip, textsInZip, whichFile, whichZip } from "@forget-me-not/schema";
import { belongsElsewhere } from "./importText";

/** A file someone picked, read as text. */
export interface PickedFile {
  name: string;
  text: string;
}

/** Files are picked in the browser only. Whoever has one to import has it on a computer, or opens this page in the phone's own browser. */
export const canPickFile = true;

const ACCEPTS: Record<ImportFormat, string> = { goodreads: ".csv,text/csv", clio: ".zip,.jsonl,.ndjson,.txt" };
const NOT_READ = "That file could not be read. Pick it again.";
const isZip = ({ name }: File) => name.toLowerCase().endsWith(".zip");

/** Said of a file that is none of those that can come in. */
function isNone(file: File, format: ImportFormat): string {
  if (format === "goodreads") return "This is not a Goodreads library export. Pick the file you downloaded there, as it is.";
  return isZip(file)
    ? "There is no log in this zip file. Pick one that you downloaded from Forget Me Not."
    : "There is no log in this file. Pick one that you downloaded from Forget Me Not. If it is a note, paste it above, under “Your notes”.";
}

/** Which file it is, and what is in it. Of a zip file only what is `wanted`: the records of an export, or the files of a Timeline. */
async function opened(file: File, wanted: FileSort): Promise<{ sort: FileSort | null; texts: string[] }> {
  try {
    if (!isZip(file)) {
      const text = await file.text();
      return { sort: whichFile(text), texts: [text] };
    }
    const sort = await whichZip(file);
    if (sort !== wanted) return { sort, texts: [] };
    if (sort === "timeline") return { sort, texts: await textsInZip(file, isTimelineFile) };
    const text = await textInZip(file, EXPORT_FILE);
    if (text !== null) return { sort, texts: [text] };
  } catch {
    // Said below.
  }
  throw new Error(NOT_READ);
}

/** Has the browser download something from the server. The page stays as it is. */
export function download(url: string): void {
  const link = document.createElement("a");
  link.href = url;
  link.download = "";
  document.body.append(link);
  link.click();
  link.remove();
}

/** Opens the browser's own file window. Empty when nothing was picked. `accept` is what to offer first, such as ".csv". */
function chooseFiles(accept: string, multiple: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.multiple = multiple;
    input.style.display = "none";
    input.addEventListener("cancel", () => {
      input.remove();
      resolve([]);
    });
    input.addEventListener("change", () => {
      input.remove();
      resolve([...(input.files ?? [])]);
    });
    // Some browsers forget about one that is not on the page.
    document.body.append(input);
    input.click();
  });
}

/** Null when nothing was picked. Whatever is wrong with the file is said in words for the page, also when it is another one that can come in. */
export async function pickFile(format: ImportFormat): Promise<PickedFile | null> {
  const [file] = await chooseFiles(ACCEPTS[format], false);
  if (!file) return null;
  const { sort, texts } = await opened(file, format);
  if (sort !== format) throw new Error(sort ? belongsElsewhere(sort, format) : isNone(file, format));
  return { name: file.name, text: texts[0] ?? "" };
}

/** A Timeline can be one file, or many: one for each month, in one or more zip files. `onPicked` is called before they are read, which can take a while. */
export async function pickTimeline(onPicked: () => void): Promise<{ name: string; texts: string[] } | null> {
  const files = await chooseFiles(".json,.zip,application/json,application/zip", true);
  const [first] = files;
  if (!first) return null;
  onPicked();
  const texts: string[] = [];
  let elsewhere: FileSort | null = null;
  for (const file of files) {
    const { sort, texts: its } = await opened(file, "timeline");
    // One that is nothing we know may still be a Timeline, only broken off halfway, and that is said when it is read.
    if (sort === null || sort === "timeline") texts.push(...its);
    else elsewhere ??= sort;
  }
  if (texts.length === 0) throw new Error(elsewhere ? belongsElsewhere(elsewhere, "timeline") : "There is no Timeline in this zip file. In a download from Google it is in the folder “Semantic Location History”.");
  return { name: files.length > 1 ? `${first.name} and ${files.length - 1} more` : first.name, texts };
}
