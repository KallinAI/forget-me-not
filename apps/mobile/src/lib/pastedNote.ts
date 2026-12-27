import type { DatedNote, ReviewedList } from "@forget-me-not/schema";
import type { QueryClient } from "@tanstack/react-query";
import { api, ApiError } from "./api";
import { plainly, type ReviewedNote, withEntries } from "./oldNotes";
import { keptByAccount } from "./perAccount";

/** A pasted note, as the lists and the days that were read out of it and what you put right about them. */
export interface Pasted {
  /** The import's own id, so that sending it twice brings it in once. */
  id: string;
  lists: ReviewedList[];
  /** Days whose year is still to be asked for. */
  undated: DatedNote[];
  /** The one you said, for when they are asked for again. */
  year: number | null;
  notes: ReviewedNote[];
}

/** The note on the Import page and everything you did with it. */
export interface PastedNote {
  /** What is in the box. */
  text: string;
  /** What was read out of it. Null while the box is in front of you. */
  read: Pasted | null;
  /** The same from before you went back to the box. What you put right stays for whatever is still like that. */
  before: Pasted | null;
  /** What you said about names and entries that may be in the log already. */
  said: Record<string, string>;
  /** The run that is reading days right now. Another one, or none, and it stops. */
  run: object | null;
  /** Why the last run did not get to the end. */
  stuck: string | null;
  /** Set when nothing on this server can read them. */
  unread: string | null;
}

const NOTHING: PastedNote = { text: "", read: null, before: null, said: {}, run: null, stuck: null, unread: null };

/** One that was only looked at is not kept. Closing the tab asks first. */
const notes = keptByAccount(NOTHING, ({ text, before }) => text !== "" || before !== null);
export const usePastedNote = notes.useIt;
export const changePastedNote = notes.change;
export const changeDays = (userId: string, change: (notes: ReviewedNote[]) => ReviewedNote[]): void => changePastedNote(userId, ({ read }) => ({ read: read && { ...read, notes: change(read.notes) } }));

/** Back to the box, with everything that was put right kept for when it is read again. */
export const backToText = ({ read, before }: PastedNote): Partial<PastedNote> => ({
  read: null,
  run: null,
  // As long as the year is still asked for there are no days yet, and the ones from before are all there is.
  before: read && { ...read, notes: read.undated.length > 0 ? (before?.notes ?? []) : read.notes },
});

/** Once it is in there is nothing left to keep. */
export function pastedNoteIsIn(userId: string, id: string): void {
  if (notes.of(userId).read?.id === id) notes.put(userId, null);
}
export const forgetPastedNotes = notes.forget;
/** Whether closing the tab would lose one. */
export const isNotePasted = (): boolean => notes.some(({ text }) => text !== "");

/** How long what was read out of a note is kept, for when it is read again. */
const HOUR_MS = 3_600_000;

/** Has the days read one after the other, except for the ones that came in before. It goes on while you are on another page. */
export async function readDays(client: QueryClient, userId: string): Promise<void> {
  const mine = {};
  const goesOn = () => notes.of(userId).run === mine;
  const all = notes.of(userId).read?.notes ?? [];
  changePastedNote(userId, () => ({ run: mine, stuck: null }));
  try {
    const { known } = await api.knownNotes(all.map(({ key }) => key));
    if (!goesOn()) return;
    changeDays(userId, (now) => now.map((one) => (one.state === "waiting" && known.includes(one.key) ? { ...one, state: "known" } : one)));
    for (const { key, date, text, state } of all) {
      if (state !== "waiting" || known.includes(key)) continue;
      const { entries } = await client.fetchQuery({ queryKey: ["import", "note", key], queryFn: () => api.readOldNote({ date, text }), staleTime: Number.POSITIVE_INFINITY, gcTime: HOUR_MS, retry: false });
      if (!goesOn()) return;
      changeDays(userId, (now) => now.map((one) => (one.key === key && one.state === "waiting" ? withEntries(one, entries, "read") : one)));
    }
  } catch (error) {
    if (!goesOn()) return;
    if (error instanceof ApiError && error.status === 409) {
      changePastedNote(userId, () => ({ unread: error.message }));
      changeDays(userId, (now) => now.map((one) => (one.state === "waiting" ? plainly(one) : one)));
    } else changePastedNote(userId, () => ({ stuck: error instanceof Error ? error.message : "That did not work." }));
  }
  changePastedNote(userId, () => ({ run: null }));
}
