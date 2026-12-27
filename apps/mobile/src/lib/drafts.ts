import { useEffect } from "react";
import { Platform } from "react-native";
import type { Draft } from "@/components/EntryEditor";
import { areWordsKept, forgetWords, keepWords, keptWords } from "./keep";
import { forgetOpenImports, isAnythingPicked } from "./openImport";
import { forgetPastedNotes, isNotePasted } from "./pastedNote";
import type { PageDraft } from "./shares";

/**
 * Entries that are being written, by account and page: the day they are on, or
 * the entry itself when it was opened alone (`entryPage`). They live outside the
 * screen, so leaving by accident (the back button, a link) does not throw away
 * what was typed: it is there again when the page is opened. One that was only
 * opened has nothing typed in it, so its page does not give it here.
 *
 * They are gone when the browser tab is closed, which asks first. A phone closes
 * the app by itself while another one is in front, so there they are written
 * down as well, like the words in keep.ts.
 */
const drafts = new Map<string, Draft>();
const isWrittenDown = Platform.OS !== "web";
/** What is new in a draft since the app that wrote it down. */
const BLANK: Omit<Draft, "id" | "existing" | "when"> = { title: "", body: "", tags: "", values: [], links: [], notes: [], mediaIds: [], photos: [], events: [], joined: [] };
/** Pages to share while you choose what goes on them, by account and what they are made of. */
const pages = new Map<string, PageDraft>();

const key = (userId: string, page: string) => `${userId} ${page}`;
/** The page of one entry, where a day would stand. */
export const entryPage = (entryId: string) => `entry ${entryId}`;
/** The page of a tag, for something added there. */
export const tagPage = (name: string) => `tag ${name.toLowerCase()}`;

/** What the phone wrote down of one. One that cannot be read is none, or its page would fail to open every time. */
function writtenDown(its: string): Draft | null {
  const written = isWrittenDown ? keptWords(`draft ${its}`) : "";
  try {
    return written ? { ...BLANK, ...(JSON.parse(written) as Draft) } : null;
  } catch {
    return null;
  }
}

export function draftFor(userId: string, page: string): Draft | null {
  const its = key(userId, page);
  const draft = drafts.get(its) ?? writtenDown(its);
  if (draft) drafts.set(its, draft);
  return draft;
}

export function keepDraft(userId: string, page: string, draft: Draft | null): void {
  const its = key(userId, page);
  if (draft) drafts.set(its, draft);
  else drafts.delete(its);
  if (isWrittenDown) keepWords(`draft ${its}`, draft ? JSON.stringify(draft) : "");
}

export const pageDraftFor = (userId: string, page: string): PageDraft | null => pages.get(key(userId, page)) ?? null;

export function keepPageDraft(userId: string, page: string, draft: PageDraft | null): void {
  if (draft) pages.set(key(userId, page), draft);
  else pages.delete(key(userId, page));
}

/** Forms with something in them that is kept nowhere else. */
const forms = new Set<object>();
/** For a form: whether something in it would be lost now. */
export function useUnsaved(isUnsaved: boolean): void {
  useEffect(() => {
    if (!isUnsaved) return;
    const form = {};
    forms.add(form);
    return () => void forms.delete(form);
  }, [isUnsaved]);
}

/** Whether closing the tab would lose something that was written or chosen, on this page or another. */
const isAnythingOpen = (): boolean => forms.size > 0 || drafts.size > 0 || pages.size > 0 || isNotePasted() || isAnythingPicked();
/** The same for logging out, which takes the words along that this device keeps. */
export const isAnythingUnsaved = (): boolean => isAnythingOpen() || areWordsKept();

/** For logging out. */
export function clearDrafts(): void {
  drafts.clear();
  pages.clear();
  forgetPastedNotes();
  forgetOpenImports();
  forgetWords();
}

/** How much is on its way that nobody would hear the end of if the tab closed now. */
let underWay = 0;
/** Has the tab ask before it closes for as long as something takes, like an import. */
export async function askUntilDone<T>(work: Promise<T>): Promise<T> {
  underWay++;
  try {
    return await work;
  } finally {
    underWay--;
  }
}

// A browser tab closed by accident would take what is half written with it. Ask first.
if (Platform.OS === "web" && typeof window !== "undefined") {
  window.addEventListener("beforeunload", (event) => {
    if (isAnythingOpen() || underWay > 0) event.preventDefault();
  });
}
