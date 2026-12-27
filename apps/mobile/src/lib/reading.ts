import type { EntryDTO, NoteDTO } from "@forget-me-not/schema";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIsFocused } from "expo-router";
import { useEffect, useRef } from "react";
import { api, isGone } from "./api";
import { refreshLog } from "./refresh";

/** Whether this server has a model that reads what you write. */
export const useIsRead = (): boolean => useQuery({ queryKey: ["log", "filters"], queryFn: api.logFilters }).data?.asks ?? false;

/** The assistant reads a note within seconds. One that waits longer is held up: the model is busy, or away. */
const SOON_MS = 5 * 60_000;

/** An old note waits only since a moment ago when you just changed its entry, or want it read again. */
const isRecent = ({ capturedAt, waitingSince }: NoteDTO) => Date.now() - Math.max(Date.parse(capturedAt), Date.parse(waitingSince ?? capturedAt)) < SOON_MS;

/** What is still to come for some notes: their files, the words of a recording, or what the assistant makes of them. */
export function stillToCome(notes: readonly NoteDTO[], assistant: boolean): "soon" | "later" | null {
  const waiting = notes.filter(
    (note) =>
      note.status !== "dismissed" &&
      ((assistant && note.reading === "waiting") || note.media.some((file) => !file.stored || file.transcriptState === "waiting")),
  );
  if (waiting.length === 0) return null;
  return waiting.some(isRecent) ? "soon" : "later";
}

/** How soon to look again at a page with entries on it. */
export function lookAgainIn(notes: readonly NoteDTO[], assistant: boolean): number | false {
  const when = stillToCome(notes, assistant);
  return when === "soon" ? 2000 : when === "later" ? 15_000 : false;
}

export const notesOf = (entries: readonly EntryDTO[] | undefined): NoteDTO[] => (entries ?? []).flatMap((entry) => entry.sources.notes);

/** The note that keeps what you made of an entry since you wrote or changed it, if there is one. */
export const keeperOf = (notes: readonly NoteDTO[]): NoteDTO | undefined => notes.find(({ byHand, changedTo }) => byHand || changedTo !== undefined);

/**
 * The note that began an entry, whose time is that of the entry. Once you wrote
 * more in it, it has a note of its own before that one, with the same time. One
 * that you wrote by hand began with none, also when notes became part of it.
 */
export const begunBy = (notes: readonly NoteDTO[]): NoteDTO | undefined => notes.find(({ byHand, capturedAt }) => !byHand && capturedAt === notes[0]?.capturedAt);

/**
 * Follows an entry until it was read, on a page that does not look again by
 * itself, and then has the page show what that added. Gives its notes the way
 * they are by now.
 */
export function useFollow(entry: EntryDTO | null): { notes: NoteDTO[]; assistant: boolean } {
  const showing = useIsFocused();
  const assistant = useIsRead();
  const notesIn = (now: EntryDTO | undefined) => notesOf([now ?? entry ?? []].flat());
  const { data, error, isFetchedAfterMount } = useQuery({
    queryKey: ["log", "entry", entry?.id],
    queryFn: () => api.entry(entry?.id ?? ""),
    enabled: entry !== null,
    // What is remembered of it may be from before it had anything to be read.
    refetchOnMount: "always",
    refetchInterval: ({ state }) => showing && !isGone(state.error) && lookAgainIn(notesIn(state.data), assistant),
  });
  // One that became part of another meanwhile is not there any more, and nothing is still to come for it.
  const notes = isGone(error) ? [] : notesIn(isFetchedAfterMount ? data : undefined);
  useRefreshWhenRead(stillToCome(notes, assistant) !== null);
  return { notes, assistant };
}

/** How often to see whether notes are still held up, as long as some wait. */
const HELD_UP_MS = 5000;

/**
 * What keeps the assistant from filling in notes, and how many of yours wait
 * for that. Null while it reads them as they come. A page that knows of none
 * that wait need not ask (`mayWait`).
 */
export function useHeldUp(mayWait = true): { waiting: number; problem: string } | null {
  const showing = useIsFocused();
  const { data } = useQuery({
    queryKey: ["log", "reading"],
    queryFn: api.reading,
    enabled: mayWait,
    refetchInterval: ({ state }) => showing && (state.data?.waiting ?? 0) > 0 && HELD_UP_MS,
  });
  return mayWait && data?.problem && data.waiting > 0 ? { waiting: data.waiting, problem: data.problem } : null;
}

/** When the assistant is done with the notes on this page, everything else that shows them is out of date. */
export function useRefreshWhenRead(waiting: boolean): void {
  const client = useQueryClient();
  const before = useRef(waiting);
  useEffect(() => {
    if (before.current && !waiting) void refreshLog(client);
    before.current = waiting;
  }, [client, waiting]);
}
