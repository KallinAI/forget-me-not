import { MAX_UPLOAD_BYTES } from "@forget-me-not/schema";
import { Image } from "expo-image";
import { Stack, useIsFocused, useNavigation } from "expo-router";
import { clearSharedPayloads, getResolvedSharedPayloadsAsync, getSharedPayloads, type ResolvedSharePayload, type SharePayload } from "expo-sharing";
import { type ComponentRef, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useHeaderHeight } from "expo-router/react-navigation";
import { fileSize } from "@/capture/fileSize";
import { phoneIsFull } from "@/capture/phoneIsFull";
import { queue } from "@/capture/queue";
import type { CapturedFile } from "@/capture/types";
import { BigButton, errorMessage, Problem, SeveralNotes } from "@/capture/ui";
import { space, type Theme, useTheme } from "@/lib/theme";
import { useEndOfPage } from "@/lib/useBarBelow";
import { useBoxInSight } from "@/lib/useBringUp";
import { useClose } from "@/lib/useClose";

/** What was shared, sorted into words and files the log can keep. */
interface Shared {
  /** What was shared as words, and whatever is typed with it. */
  text: string;
  files: CapturedFile[];
  /** Things the log has no place for, such as a PDF. */
  skipped: number;
  /** Files the other app offered but did not let this app read. */
  unreadable: number;
  /** Files that are larger than the server takes. */
  tooLarge: number;
}

const NOTHING: Shared = { text: "", files: [], skipped: 0, unreadable: 0, tooLarge: 0 };

/** What another app on the phone handed over. In a browser there is no such thing, and asking for it fails. */
const handedOver = (): SharePayload[] => (Platform.OS === "web" ? [] : getSharedPayloads());

function kindOf(payload: ResolvedSharePayload): CapturedFile["kind"] | null {
  const mime = (payload.contentMimeType ?? payload.mimeType ?? "").toLowerCase();
  if (payload.contentType === "image" || mime.startsWith("image/")) return "photo";
  if (payload.contentType === "audio" || mime.startsWith("audio/")) return "audio";
  if (payload.contentType === "video" || mime.startsWith("video/")) return "video";
  return null;
}

const FALLBACK_MIME: Record<CapturedFile["kind"], string> = { photo: "image/jpeg", audio: "audio/mp4", video: "video/mp4" };

/**
 * Words and links are taken as they are. Only files have to be fetched from the
 * other app. The same call opens a link, which fails without a connection and
 * makes a file of a link to a picture.
 */
async function read(payloads: SharePayload[]): Promise<Shared> {
  if (payloads.every(({ shareType }) => shareType === "text" || shareType === "url")) {
    const words = payloads.map(({ value }) => value.trim()).filter(Boolean);
    return { ...NOTHING, text: words.join("\n\n") };
  }
  try {
    return sortOut(await getResolvedSharedPayloadsAsync());
  } catch {
    return { ...NOTHING, unreadable: payloads.length };
  }
}

function sortOut(payloads: ResolvedSharePayload[]): Shared {
  const files: CapturedFile[] = [];
  let skipped = 0;
  let unreadable = 0;
  let tooLarge = 0;
  for (const payload of payloads) {
    const kind = kindOf(payload);
    if (!kind || !payload.contentUri) {
      skipped += 1;
      continue;
    }
    const mime = (payload.contentMimeType ?? payload.mimeType ?? "").toLowerCase();
    // Android hands over "file:/data/..."; the file tools want three slashes.
    const uri = payload.contentUri.replace(/^file:\/(?!\/)/, "file:///");
    const size = fileSize(uri);
    if (size === 0 || size > MAX_UPLOAD_BYTES) {
      if (size === 0) unreadable += 1;
      else tooLarge += 1;
      continue;
    }
    files.push({
      uri,
      kind,
      mimeType: /^(image|audio|video)\/[a-z0-9.+-]+$/.test(mime) ? mime : FALLBACK_MIME[kind],
      name: "originalName" in payload ? payload.originalName : null,
    });
  }
  return { ...NOTHING, files, skipped, unreadable, tooLarge };
}

const together = (one: Shared, other: Shared): Shared => ({
  text: [one.text.trim(), other.text].filter(Boolean).join("\n\n"),
  files: [...one.files, ...other.files],
  skipped: one.skipped + other.skipped,
  unreadable: one.unreadable + other.unreadable,
  tooLarge: one.tooLarge + other.tooLarge,
});

function describe(files: CapturedFile[]): string {
  const count = (kind: CapturedFile["kind"]) => files.filter((file) => file.kind === kind).length;
  const parts = [
    count("photo") ? `${count("photo")} photo${count("photo") > 1 ? "s" : ""}` : "",
    count("video") ? `${count("video")} video${count("video") > 1 ? "s" : ""}` : "",
    count("audio") ? `${count("audio")} recording${count("audio") > 1 ? "s" : ""}` : "",
  ].filter(Boolean);
  return parts.join(", ");
}

/** Where the Android share sheet lands: something from another app, about to become a quick note. */
export default function ShareScreen() {
  const close = useClose();
  const theme = useTheme();
  const styles = makeStyles(theme);
  const end = useEndOfPage(space.xl);
  const headerHeight = useHeaderHeight();
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const typing = useBoxInSight(scroller);
  const showing = useIsFocused();
  const [reading, setReading] = useState(false);
  const [shared, setShared] = useState<Shared | null>(null);
  /** What the page took last. The phone keeps handing it out until it is let go. */
  const taken = useRef("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // Take what was shared. What comes while something is not saved yet goes with it.
  // Done before the page is drawn, or it would say for a moment that there is nothing.
  useLayoutEffect(() => {
    if (!showing || reading || busy) return;
    const look = () => {
      const payloads = handedOver();
      const these = JSON.stringify(payloads);
      if (payloads.length === 0 || these === taken.current) return;
      taken.current = these;
      setReading(true);
      void read(payloads).then((more) => {
        setShared((before) => (before ? together(before, more) : more));
        setSaved(false);
        setReading(false);
      });
    };
    look();
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") look();
    });
    return () => listener.remove();
  }, [showing, reading, busy]);

  /** The phone keeps what was shared until this, also when Android closes the app. Something shared after what this page took stays. */
  function letGo() {
    if (JSON.stringify(handedOver()) === taken.current) clearSharedPayloads();
    taken.current = "";
  }

  // Left with Back, it does not come up again either. That is told after the page is gone, so what listens for it goes a moment later.
  const navigation = useNavigation();
  useEffect(() => {
    const stop = navigation.addListener("removed", letGo);
    return () => queueMicrotask(stop);
  }, [navigation]);

  async function save() {
    if (!shared || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      await queue.save({ text: shared.text, files: shared.files, mayBecomeSeveral: true });
      // Only now that the note and its files are kept is the shared copy let go.
      letGo();
      // The page can stay open behind another app, and the next thing that is shared comes to this same one.
      setShared(null);
      setSaved(true);
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function discard() {
    letGo();
    close(false);
  }

  const empty = shared !== null && shared.files.length === 0 && !shared.text.trim();

  return (
    <KeyboardAvoidingView style={styles.screen} behavior="padding" keyboardVerticalOffset={headerHeight}>
      <Stack.Screen options={{ title: "Add to your log" }} />
      {reading ? (
        <View style={styles.center}>
          <ActivityIndicator color={theme.muted} />
        </View>
      ) : saved ? (
        <View style={styles.center}>
          <Text style={styles.big}>Saved</Text>
          <Text style={styles.muted}>It goes into your log by itself.</Text>
          <BigButton label="Done" onPress={() => close(true)} />
        </View>
      ) : !shared ? (
        <View style={styles.center}>
          <Text style={styles.muted}>Nothing was shared. Use Share in another app and pick Forget Me Not.</Text>
          <BigButton label="Close" onPress={() => close(false)} />
        </View>
      ) : (
        <ScrollView ref={scroller} {...typing} contentContainerStyle={[styles.content, end]} keyboardShouldPersistTaps="handled">
          {shared.files.length > 0 ? (
            <>
              <Text style={styles.muted}>{describe(shared.files)}</Text>
              <View style={styles.photos}>
                {shared.files
                  .filter((file) => file.kind === "photo")
                  .map((file) => (
                    <Image key={file.uri} source={{ uri: file.uri }} style={styles.thumb} contentFit="cover" />
                  ))}
              </View>
            </>
          ) : null}
          {shared.unreadable > 0 ? (
            <Problem
              message={
                phoneIsFull()
                  ? "Your phone is full. Free some space, go back and share again."
                  : shared.unreadable === 1
                    ? "One file could not be read from the other app. Go back and share it again."
                    : `${shared.unreadable} files could not be read from the other app. Go back and share them again.`
              }
            />
          ) : null}
          {shared.tooLarge > 0 ? (
            <Problem
              message={
                shared.tooLarge === 1
                  ? "One file is larger than 500 MB, the most there can be in one, so it is left out."
                  : `${shared.tooLarge} files are larger than 500 MB, the most there can be in one, so they are left out.`
              }
            />
          ) : null}
          {shared.skipped > 0 ? (
            <Text style={styles.muted}>
              {shared.skipped === 1 ? "One item is" : `${shared.skipped} items are`} left out: the log keeps words, photos, videos and
              recordings.
            </Text>
          ) : null}
          <TextInput
            style={styles.words}
            value={shared.text}
            onChangeText={(text) => setShared((now) => now && { ...now, text })}
            placeholder={shared.files.length > 0 ? "Add a few words (optional)" : "What is this?"}
            placeholderTextColor={theme.muted}
            multiline
            accessibilityLabel="Words for this note"
          />
          <SeveralNotes text={shared.text} files={shared.files.length} />
          <Problem message={problem} />
          <BigButton label="Save" onPress={() => void save()} busy={busy} disabled={empty} />
          <BigButton label="Discard" onPress={discard} quiet disabled={busy} />
        </ScrollView>
      )}
    </KeyboardAvoidingView>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.background },
    center: { flex: 1, justifyContent: "center", padding: space.xl, gap: space.lg },
    content: { padding: space.xl, gap: space.lg },
    big: { color: theme.text, fontSize: 28, fontWeight: "700", textAlign: "center" },
    muted: { color: theme.muted, fontSize: 15, lineHeight: 21, textAlign: "center" },
    photos: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, justifyContent: "center" },
    thumb: { width: 96, height: 96, borderRadius: 12, backgroundColor: theme.chip },
    words: {
      borderWidth: 1,
      borderColor: theme.border,
      backgroundColor: theme.surface,
      color: theme.text,
      borderRadius: 14,
      padding: space.lg,
      fontSize: 17,
      minHeight: 120,
      // A long text moves inside its box, so that "Save" stays within reach.
      maxHeight: 320,
      textAlignVertical: "top",
    },
  });
}
