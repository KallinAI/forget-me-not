import { type ImportBatchDTO, type ImportFormat, type ImportReport, type ImportRequest, type ImportUndoneDTO, inYear, listsAsBefore, pastedFile, PHOTOS_SOURCE, readPasted, readTimeline, splitDated, type Timeline, TIMELINE_SOURCE } from "@forget-me-not/schema";
import { keepPreviousData, useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Stack, useIsFocused, useRouter } from "expo-router";
import * as Crypto from "expo-crypto";
import { type ComponentRef, useEffect, useRef, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { BigButton } from "@/capture/ui";
import { DatedNotes, WhichYear } from "@/components/DatedNotes";
import { ImportLook } from "@/components/ImportLook";
import type { Turned } from "@/components/Offers";
import { PastedLists } from "@/components/PastedLists";
import { choicesOf, PhotoHistory, PhotosCard } from "@/components/PhotoHistory";
import { type SpotNames, TimelineCard, timelineChoicesOf, TimelineFound } from "@/components/TimelineFound";
import { TripsFound } from "@/components/TripsFound";
import { Field, TextLink } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { authClient } from "@/lib/auth";
import { askUntilDone } from "@/lib/drafts";
import { dateOf, formatDate, today } from "@/lib/format";
import { calledBy, comesIn, counts, FILE_HEADINGS, importName, NOTHING, sourceName } from "@/lib/importText";
import { daysName, entriesOf, hasYear, partsAsBefore, toReview } from "@/lib/oldNotes";
import { firstLook, pastedName } from "@/lib/pasted";
import { backToText, changeDays, changePastedNote, type Pasted, pastedNoteIsIn, readDays, usePastedNote } from "@/lib/pastedNote";
import { canPickFile, download, pickFile, type PickedFile, pickTimeline } from "@/lib/pickFile";
import { SHARES } from "@/lib/shares";
import { asHeading, heading, MAX_WIDTH, space, type Theme, useTheme } from "@/lib/theme";
import { useEndOfPage } from "@/lib/useBarBelow";
import { useHasBack } from "@/lib/useHasBack";

const GOODREADS_PAGE = "https://www.goodreads.com/review/import";

/** What went wrong, and the card with the button you pressed. */
interface Problem {
  card: ImportFormat | "notes" | "timeline";
  text: string;
}

interface Picked {
  /** The import's own id, so that sending it twice brings it in once. */
  id: string;
  format: ImportFormat;
  file: PickedFile;
}

/** Your years of photos, and what you want from them. */
interface FromPhotos {
  id: string;
  /** The year to start with. Null for the one the server thinks best. */
  from: number | null;
  turned: Turned;
}

/** Your Timeline as it was read here, and what you want from it. */
interface FromTimeline extends FromPhotos {
  name: string;
  its: Timeline;
  names: SpotNames;
}

/** All of it as it is now, as a file. Null as long as something is not clear yet. */
function fileOf({ id, lists, undated, notes }: Pasted): Picked | null {
  const taken = lists.filter(({ skip }) => !skip);
  const isClear = undated.length === 0 && notes.every(({ state }) => state !== "waiting") && taken.every(({ sort, use, name }) => sort && (use === "did" || use === "log" || name));
  const days = entriesOf(notes);
  if (!isClear || (taken.length === 0 && days.length === 0)) return null;
  return { id, format: "clio", file: { name: pastedName(lists, daysName(notes)), text: pastedFile(taken, days) } };
}

/** What an undo took out of the log, in words, and what it had to leave there. */
interface TakenOut {
  /** The import it was. */
  id: string;
  took: string;
  kept: ImportUndoneDTO["kept"];
}

/** How often to look how far reading the photos is. */
const PROGRESS_MS = 1000;

/** One import at a time, whichever page of this sort it was started on. */
const IMPORTING = ["import"];

/**
 * Bringing in old records, from a file, a pasted note, your photos or your
 * Timeline: look first, answer what is unclear, then import. Any of it can be
 * undone. And the way out: everything in the log as one file.
 */
export default function ImportScreen() {
  const theme = useTheme();
  const styles = makeStyles(theme);
  const end = useEndOfPage();
  const router = useRouter();
  const hasBack = useHasBack();
  const showing = useIsFocused();
  const client = useQueryClient();
  const page = useRef<ComponentRef<typeof ScrollView>>(null);
  const userId = authClient.useSession().data?.user.id ?? "";
  /** What you paste stays when you leave this page. The rest is only here. */
  const note = usePastedNote(userId);
  const [fromFile, setFromFile] = useState<Picked | null>(null);
  const [photos, setPhotos] = useState<FromPhotos | null>(null);
  const [timeline, setTimeline] = useState<FromTimeline | null>(null);
  /** While a large file is being read on this page. */
  const [opening, setOpening] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  /** What you said about names and entries that may be in the log already, when they are not from a note. */
  const [saidHere, setSaidHere] = useState<Record<string, string>>({});
  /** What just came in, or that it was taken out again. */
  const [done, setDone] = useState<ImportReport | "undone" | null>(null);
  /** What was taken out last, until something else comes in. */
  const [takenOut, setTakenOut] = useState<TakenOut | null>(null);
  /** The note once it is read, as long as nothing else is open here. */
  const pasted = fromFile || photos || timeline || done ? null : note.read;
  const said = pasted ? note.said : saidHere;
  const say = (what: Record<string, string>) => (pasted ? changePastedNote(userId, (now) => ({ said: { ...now.said, ...what } })) : setSaidHere((now) => ({ ...now, ...what })));

  // Nothing can be put on a list that fills itself.
  const mine = useQuery({ queryKey: ["log", "lists"], queryFn: api.lists, enabled: canPickFile, select: (lists) => lists.filter(({ tag }) => tag === null) });
  const connections = useQuery({ queryKey: ["connections"], queryFn: api.connections, enabled: canPickFile });
  const from = photos?.from ?? null;
  const history = useQuery({
    queryKey: ["import", "photos", from],
    queryFn: () => api.photoHistory(from),
    enabled: photos !== null && done === null,
    placeholderData: keepPreviousData,
    refetchInterval: (query) => (query.state.data?.state === "reading" ? PROGRESS_MS : false),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
  });
  const readPhotos = useMutation({
    mutationFn: (again: boolean) => api.readPhotos(again),
    onSuccess: (state) => {
      client.removeQueries({ queryKey: ["import", "photos"], type: "inactive" });
      setPhotos((now) => now && { ...now, from: null });
      client.setQueryData(["import", "photos", null], state);
    },
  });
  const choices = photos && history.data?.found ? choicesOf(history.data.found, photos.turned) : null;
  const visits = useQuery({
    queryKey: ["import", "timeline", timeline?.id, timeline?.from ?? null],
    queryFn: () => (timeline ? api.timeline(timeline.its, timeline.from) : Promise.reject(new Error("Pick a file first."))),
    enabled: timeline !== null && done === null,
    placeholderData: (before, query) => (query?.queryKey[2] === timeline?.id ? keepPreviousData(before) : undefined),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
  });
  const chosen = timeline && visits.data ? timelineChoicesOf(visits.data, timeline.turned, timeline.names) : null;

  const picked = pasted ? fileOf(pasted) : fromFile;
  const sent: ImportRequest | null = photos
    ? choices && { format: PHOTOS_SOURCE, choices }
    : timeline
      ? chosen && { format: TIMELINE_SOURCE, filename: timeline.name, timeline: timeline.its, choices: chosen }
      : picked && { format: picked.format, filename: picked.file.name || undefined, text: picked.file.text };
  const id = photos?.id ?? timeline?.id ?? picked?.id ?? "";
  // What you put right in a pasted note or pick from your photos or Timeline changes what comes in. A file stays as it is, and can be large.
  const version = photos ? choices : timeline ? chosen : pasted && (picked?.file.text ?? null);
  const look = useQuery({
    queryKey: ["import", id, said, version],
    queryFn: () => (sent ? api.lookAtImport({ ...sent, decisions: said }) : Promise.reject(new Error("Pick a file first."))),
    enabled: sent !== null && done === null,
    placeholderData: (before, query) => (query?.queryKey[1] === id ? keepPreviousData(before) : undefined),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
  });
  useEffect(() => {
    // You may have put something right on another page, and that counts when you are back.
    if (showing) void client.invalidateQueries({ queryKey: ["import", id] });
  }, [client, showing, id]);
  const isBringing = useIsMutating({ mutationKey: IMPORTING }) > 0;
  const bring = useMutation({
    mutationKey: IMPORTING,
    mutationFn: ({ id, decisions }: { id: string; decisions: Record<string, string> }) => (sent ? askUntilDone(api.importFile(id, { ...sent, decisions })) : Promise.reject(new Error("Pick a file first."))),
    onSuccess: (report, { id, decisions }) => {
      if (report.ok) {
        setDone(report);
        setTakenOut(null);
        pastedNoteIsIn(userId, id);
        // Nearly everything on every page may be different now.
        void client.invalidateQueries({ predicate: ({ queryKey }) => queryKey[0] !== "import" });
      } else {
        // Something got into the log in the meantime, and there is a question about it now.
        say(decisions);
        client.setQueryData(["import", id, decisions, version], report);
      }
    },
  });

  const failed = (card: Problem["card"], error: unknown) => setProblem({ card, text: error instanceof Error ? error.message : "That file could not be read. Pick it again." });
  const wrongIn = (card: Problem["card"]) => (problem?.card === card ? <Wrong problem={problem} theme={theme} /> : null);
  async function pick(format: ImportFormat) {
    setProblem(null);
    try {
      const file = await pickFile(format);
      if (!file) return;
      bring.reset();
      setSaidHere({});
      setDone(null);
      setFromFile({ id: Crypto.randomUUID(), format, file });
    } catch (error) {
      failed(format, error);
    }
  }
  async function pickFromTimeline() {
    setProblem(null);
    try {
      const files = await pickTimeline(() => setOpening(true));
      if (!files) return;
      const read = readTimeline(files.texts);
      if ("problem" in read) throw new Error(read.problem);
      bring.reset();
      setSaidHere({});
      setDone(null);
      setTimeline({ id: Crypto.randomUUID(), name: files.name.slice(0, 200), its: read.timeline, from: null, turned: {}, names: {} });
      page.current?.scrollTo({ y: 0, animated: false });
    } catch (error) {
      failed("timeline", error);
    } finally {
      setOpening(false);
    }
  }

  function read() {
    const { dated, rest, alone } = splitDated(note.text);
    const lists = readPasted(rest, alone);
    const isEmpty = ({ items }: { items: readonly { out: boolean }[] }) => items.every(({ out }) => out);
    if (dated.length === 0 && lists.every(isEmpty)) {
      setProblem({ card: "notes", text: "There is no list and no date in this text. Put each book, film or place on a line of its own, and the date in front of what happened." });
      return;
    }
    bring.reset();
    setProblem(null);
    const isClear = dated.every(hasYear);
    changePastedNote(userId, ({ before, unread }) => {
      const notes = isClear ? partsAsBefore(toReview(dated, []), before?.notes ?? []) : [];
      // Between days, a few lines without a date are most likely titles and remarks.
      const first = lists.map((list) => firstLook(list, mine.data ?? [], dated.length > 0 && isEmpty(list)));
      return {
        read: { id: Crypto.randomUUID(), lists: listsAsBefore(first, before?.lists ?? []), undated: isClear ? [] : dated, year: before?.year ?? null, notes },
        stuck: null,
        unread: notes.some(({ state }) => state === "plain") ? unread : null,
      };
    });
    if (isClear && dated.length > 0) void readDays(client, userId);
    // The button is under a long note, and what was read begins at the top.
    page.current?.scrollTo({ y: 0, animated: false });
  }
  function lookAtPhotos() {
    bring.reset();
    setProblem(null);
    setSaidHere({});
    setDone(null);
    setPhotos({ id: Crypto.randomUUID(), from: null, turned: {} });
    readPhotos.mutate(false);
    page.current?.scrollTo({ y: 0, animated: false });
  }
  function startOver() {
    bring.reset();
    if (pasted) changePastedNote(userId, backToText);
    setFromFile(null);
    setPhotos(null);
    setTimeline(null);
    setDone(null);
    setProblem(null);
  }

  const report = look.data;
  return (
    <ScrollView ref={page} style={styles.screen} contentContainerStyle={[styles.content, end]} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: "Import and export" }} />
      {hasBack ? null : <TextLink label="Start page" onPress={() => router.replace("/")} />}

      {done ? (
        <>
          <Done report={done} ofPhotos={photos !== null} onAnother={startOver} theme={theme} />
          <TripsFound />
        </>
      ) : picked === null && pasted === null && photos === null && timeline === null ? (
        <>
          <Text style={styles.muted}>Bring in what you kept somewhere else. You see what would come in before anything is saved, and an import can be undone.</Text>
          {canPickFile ? (
            <>
              <View style={styles.card}>
                <Text {...asHeading} style={styles.heading}>{FILE_HEADINGS.goodreads}</Text>
                <Text style={styles.text}>Your books, when you read them and what you thought of them, and your shelves as lists.</Text>
                <View style={styles.steps}>
                  <Text style={styles.text}>
                    1. On a computer, open{" "}
                    <Link href={GOODREADS_PAGE} target="_blank" style={styles.link}>
                      Goodreads' import and export page
                    </Link>
                    . It is also under My Books, in the Tools at the side.
                  </Text>
                  <Text style={styles.text}>2. Press Export Library. After a while a link to your export appears. Download it.</Text>
                  <Text style={styles.text}>3. Pick that file here.</Text>
                </View>
                <BigButton label="Pick the Goodreads file" onPress={() => void pick("goodreads")} />
                {wrongIn("goodreads")}
              </View>
              <View style={styles.card}>
                <Text {...asHeading} style={styles.heading}>Your notes</Text>
                <Text style={styles.text}>
                  Paste a note as it is. Lists: books to read, favorite restaurants, films you saw, with one thing on each line and each list under its heading. Days: what happened, with the date in front, behind or above it.
                  Who, where and what are worked out for you, and which tags they get. Both can be in one note.
                </Text>
                <Field
                  label="Your note"
                  value={note.text}
                  onChangeText={(text) => changePastedNote(userId, () => ({ text }))}
                  grow
                  minHeight={160}
                  placeholder={"Restaurants to try\n- Kasama (get the longanisa)\n- Avec, West Loop\n\n5/12/19 - dinner w/ Sam at Joe's, short rib was amazing\n6/2/19 - called Grandma"}
                />
                {note.before ? <Text style={styles.muted}>Change what you like and have it read again. What you put right stays, except where the note says something else now.</Text> : null}
                <BigButton label="Read it" onPress={read} disabled={note.text.trim() === "" || mine.isPending} />
                {wrongIn("notes")}
              </View>
              {connections.data?.immich.available ? <PhotosCard isConnected={connections.data.immich.connected} onStart={lookAtPhotos} /> : null}
              <TimelineCard onPick={() => void pickFromTimeline()} isReading={opening} wrong={wrongIn("timeline")} />
              <View style={styles.card}>
                <Text {...asHeading} style={styles.heading}>{FILE_HEADINGS.clio}</Text>
                <Text style={styles.text}>What you downloaded below, to bring back what is gone from your log. Or records from anywhere else, one on each line, the way that file has them.</Text>
                <BigButton label="Pick a file" onPress={() => void pick("clio")} quiet />
                {wrongIn("clio")}
              </View>
              <TakeAlong theme={theme} />
            </>
          ) : (
            <Text style={styles.text}>Files are picked in a browser. Open Forget Me Not in one, on a computer or on this phone, and this page will ask you for them.</Text>
          )}
        </>
      ) : (
        <>
          <View style={styles.row}>
            <Text style={[styles.muted, styles.grow]}>
              {photos
                ? "Pick who and what counts. The rest stays in Immich, and can come in another time."
                : timeline
                  ? "Pick what counts. The rest stays in the file, and can come in another time."
                  : !pasted
                  ? picked?.file.name
                  : note.run
                    ? "Your note is being read. You can put things right already."
                    : "This is how your note was read. Put right what is not, then import it below."}
            </Text>
            <TextLink label={photos || timeline ? "Back" : pasted ? "Back to the note" : "Pick another file"} onPress={startOver} disabled={isBringing} />
          </View>
          {photos ? (
            <PhotoHistory
              history={readPhotos.isPending ? undefined : history.data}
              problem={readPhotos.error?.message ?? history.error?.message ?? null}
              turned={photos.turned}
              onTurn={(change) => setPhotos({ ...photos, turned: { ...photos.turned, ...change } })}
              onFrom={(year) => setPhotos({ ...photos, from: year })}
              onRead={(again) => readPhotos.mutate(again)}
            />
          ) : null}
          {timeline ? (
            <TimelineFound
              found={visits.data}
              problem={visits.error?.message ?? null}
              onAgain={() => void visits.refetch()}
              turned={timeline.turned}
              onTurn={(change) => setTimeline({ ...timeline, turned: { ...timeline.turned, ...change } })}
              onFrom={(year) => setTimeline({ ...timeline, from: year })}
              names={timeline.names}
              onName={(spot, name) => setTimeline({ ...timeline, names: { ...timeline.names, [spot]: name } })}
            />
          ) : null}
          {(photos && history.data?.found && !choices) || (timeline && visits.data && !chosen) ? <Text style={styles.text}>Nothing is picked, so there is nothing to import.</Text> : null}
          {pasted && pasted.lists.length > 0 ? <PastedLists lists={pasted.lists} mine={mine.data ?? []} onChange={(lists) => changePastedNote(userId, ({ read }) => ({ read: read && { ...read, lists } }))} /> : null}
          {pasted?.undated[0] ? (
            <WhichYear
              first={pasted.undated[0].date}
              count={pasted.undated.length}
              said={pasted.year}
              onYear={(year) => {
                changePastedNote(userId, ({ before }) => ({ read: { ...pasted, undated: [], year, notes: partsAsBefore(toReview(inYear(pasted.undated, year), []), before?.notes ?? []) } }));
                void readDays(client, userId);
              }}
            />
          ) : null}
          {pasted && pasted.notes.length > 0 ? (
            <DatedNotes
              notes={pasted.notes}
              onChange={(change) => changeDays(userId, change)}
              reading={note.run !== null}
              onRead={() => void readDays(client, userId)}
              onStop={() => changePastedNote(userId, () => ({ run: null }))}
              problem={note.stuck}
              unread={note.unread}
            />
          ) : null}
          {pasted && !picked && !note.run ? <Text style={styles.text}>{unclear(pasted)}</Text> : null}
          {sent && look.isPending ? <ActivityIndicator color={theme.muted} accessibilityLabel="Looking through the file" /> : null}
          {look.error ? (
            <View style={styles.card}>
              <Text style={styles.problem}>{look.error.message}</Text>
              {/* The server keeps the photos it read only for a while, and may have to read them again. */}
              <TextLink label="Try again" onPress={() => (photos ? readPhotos.mutate(false) : void look.refetch())} />
            </View>
          ) : null}
          {sent && report ? (
            <ImportLook
              report={report}
              said={said}
              onSay={say}
              onImport={(decisions) => bring.mutate({ id, decisions })}
              busy={isBringing}
              problem={bring.error?.message ?? null}
            />
          ) : null}
        </>
      )}

      <Imported
        takenOut={takenOut}
        onTakenOut={(what) => {
          setTakenOut(what);
          if (what && done !== "undone" && what.id === done?.batchId) setDone("undone");
        }}
        theme={theme}
      />
    </ScrollView>
  );
}

/** What went wrong, under the button you pressed. With that at the very end of the window, the page goes on until you see it. */
function Wrong({ problem, theme }: { problem: Problem; theme: Theme }) {
  const styles = makeStyles(theme);
  const its = useRef<ComponentRef<typeof Text>>(null);
  useEffect(() => {
    // These cards are only there in a browser.
    (its.current as unknown as Element | null)?.scrollIntoView({ block: "nearest" });
  }, [problem]);
  return (
    <Text ref={its} style={styles.problem} aria-live="polite">
      {problem.text}
    </Text>
  );
}

/** What is still missing before a pasted note can come in. */
function unclear({ lists, undated, notes }: Pasted): string {
  if (undated.length > 0) return "";
  if (notes.some(({ state }) => state === "waiting")) return "Have the rest read, or take it the way it is written.";
  const taken = lists.filter(({ skip }) => !skip);
  const unsaid = taken.find(({ sort }) => !sort);
  if (taken.length === 0) return notes.some(({ state }) => state === "known") ? "There is nothing new to import." : "All of it is left out, so there is nothing to import.";
  return unsaid ? `Say what is on “${unsaid.heading || "the list without a name"}”, or leave it out.` : "Give each list a name.";
}

function Done({ report, ofPhotos, onAnother, theme }: { report: ImportReport | "undone"; ofPhotos: boolean; onAnother: () => void; theme: Theme }) {
  const styles = makeStyles(theme);
  const another = <TextLink label="Import something else" onPress={onAnother} />;
  if (report === "undone") {
    return (
      <View style={styles.card}>
        <Text {...asHeading} style={styles.heading}>Undone</Text>
        {another}
      </View>
    );
  }
  return (
    <View style={styles.card} accessibilityLiveRegion="polite">
      <Text {...asHeading} style={styles.heading}>It's in</Text>
      {comesIn(report).map((line) => (
        <Text key={line} style={styles.text}>
          {line}
        </Text>
      ))}
      {ofPhotos ? (
        <>
          <Text style={styles.text}>Photos do not say what happened. You can, a day at a time: the album or trip comes up, you write a few words, and they become that day's entry.</Text>
          <Link href="/photos" style={styles.link}>
            Write about your old photos ›
          </Link>
        </>
      ) : null}
      <View style={styles.actions}>
        <Link href="/log" style={styles.link}>
          Your log ›
        </Link>
        <Link href="/lists" style={styles.link}>
          Your lists ›
        </Link>
        {another}
      </View>
    </View>
  );
}

/** The whole log as one file to keep. */
function TakeAlong({ theme }: { theme: Theme }) {
  const styles = makeStyles(theme);
  const [asked, setAsked] = useState(false);
  const canShare = useQuery({ queryKey: SHARES, queryFn: api.shares }).data?.ready ?? false;
  return (
    <View style={styles.card}>
      <Text {...asHeading} style={styles.heading}>Take it with you</Text>
      <Text style={styles.text}>
        Everything in your log as one file to keep: your entries, people, places and lists, what you told about your days, and your quick notes with their photos and recordings. Photos that are in Immich stay there.
        {canShare ? " The pages you shared are not in it, and neither is what you wrote for them." : ""} The file can be read without Forget Me Not, and picked above to bring things back.
      </Text>
      <BigButton
        label="Download everything"
        onPress={() => {
          setAsked(true);
          download(api.exportUrl(today()));
        }}
        quiet
      />
      {asked ? <Text style={styles.muted}>It is with your browser's downloads. It holds your whole log and has no password, so keep it somewhere safe.</Text> : null}
    </View>
  );
}

/** The imports there were, each to be undone. */
function Imported({ takenOut, onTakenOut, theme }: { takenOut: TakenOut | null; onTakenOut: (what: TakenOut | null) => void; theme: Theme }) {
  const styles = makeStyles(theme);
  const client = useQueryClient();
  const imports = useQuery({ queryKey: ["imports"], queryFn: api.imports });
  /** The import you are being asked about. */
  const [asking, setAsking] = useState<string | null>(null);
  const undo = useMutation({
    mutationFn: async (id: string) => {
      try {
        return await api.undoImport(id);
      } catch (error) {
        // Already gone: an earlier try got through and only its answer was lost.
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }
    },
    // Asked for again, the server says what it took out the first time.
    retry: (times, error) => times === 0 && error instanceof ApiError && error.status === 0,
    onSuccess: (result, id) => {
      onTakenOut({ id, took: result ? counts(result.removed) : NOTHING, kept: result?.kept ?? [] });
      setAsking(null);
      client.setQueryData<ImportBatchDTO[]>(["imports"], (before) => result?.imports ?? before?.filter((one) => one.id !== id));
      void client.invalidateQueries({ predicate: ({ queryKey }) => queryKey[0] !== "imports" });
    },
  });

  if (!takenOut && !imports.error && !imports.data?.length) return null;
  return (
    <View style={styles.section}>
      <Text {...asHeading} style={styles.heading}>Imports so far</Text>
      {imports.error ? <Text style={styles.problem}>{imports.error.message}</Text> : null}
      {takenOut ? <Undone took={takenOut.took} kept={takenOut.kept} theme={theme} /> : null}
      {imports.data?.map((one) => (
        <View key={one.id} style={styles.card}>
          <View style={styles.row}>
            <View style={styles.grow}>
              <Text style={styles.name}>{sourceName(one.source)}</Text>
              {one.filename ? <Text style={styles.muted}>{one.filename}</Text> : null}
              <Text style={styles.muted}>{about(one)}</Text>
            </View>
            {asking === one.id || !one.canUndo ? null : (
              <TextLink
                label={one.undoneAt ? "Undo the rest" : "Undo"}
                danger
                onPress={() => {
                  onTakenOut(null);
                  undo.reset();
                  setAsking(one.id);
                }}
                accessibilityLabel={`Undo the import of ${importName(one)}`}
              />
            )}
          </View>
          {asking === one.id ? (
            <View style={styles.question}>
              <Text style={styles.text}>Take out what this import brought in? What you changed or used since stays.</Text>
              <View style={styles.actions}>
                <TextLink label="Yes, undo it" danger onPress={() => undo.mutate(one.id)} disabled={undo.isPending} />
                <TextLink label="Keep it" onPress={() => setAsking(null)} disabled={undo.isPending} />
              </View>
              {undo.error ? <Text style={styles.problem}>{undo.error.message}</Text> : null}
            </View>
          ) : null}
        </View>
      ))}
    </View>
  );
}

const about = (one: ImportBatchDTO) =>
  `${formatDate(dateOf(one.createdAt))}: ${counts(one.inserted)}${one.undoneAt ? `. Undone ${formatDate(dateOf(one.undoneAt))}, except for what you changed or used.` : ""}`;

/** How many of what stayed are named. */
const NAMED = 12;

function Undone({ took, kept, theme }: { took: string; kept: ImportUndoneDTO["kept"]; theme: Theme }) {
  const styles = makeStyles(theme);
  const names = kept.slice(0, NAMED).map(({ name, date }) => calledBy(name, date));
  return (
    <View style={styles.card} accessibilityLiveRegion="polite">
      <Text style={styles.text}>{took === NOTHING && kept.length === 0 ? "Nothing of it is left in your log." : `Taken out: ${took}.`}</Text>
      {kept.length > 0 ? (
        <Text style={styles.muted}>
          {kept.length} stayed, because you changed or used {kept.length === 1 ? "it" : "them"} since: {names.join(names.some((name) => name.includes(",")) ? "; " : ", ")}
          {kept.length > NAMED ? ` and ${kept.length - NAMED} more` : ""}.
        </Text>
      ) : null}
    </View>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.background },
    content: { width: "100%", maxWidth: MAX_WIDTH, alignSelf: "center", padding: space.lg, gap: space.lg },
    section: { gap: space.sm },
    card: { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1, borderRadius: 16, padding: space.lg, gap: space.md },
    heading: { ...heading, color: theme.text },
    name: { color: theme.text, fontSize: 16, fontWeight: "600" },
    text: { color: theme.text, fontSize: 15, lineHeight: 22 },
    muted: { color: theme.muted, fontSize: 15, lineHeight: 21 },
    link: { color: theme.accent, fontSize: 15, fontWeight: "600" },
    problem: { color: theme.danger, fontSize: 15, lineHeight: 21 },
    steps: { gap: space.sm },
    question: { backgroundColor: theme.background, borderRadius: 12, padding: space.md, gap: space.sm },
    row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md },
    actions: { flexDirection: "row", gap: space.xl, flexWrap: "wrap" },
    grow: { flex: 1 },
  });
}
