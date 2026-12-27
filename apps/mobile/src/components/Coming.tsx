import type { EntryDTO, NoteDTO } from "@forget-me-not/schema";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { stillToCome, useFollow, useHeldUp } from "@/lib/reading";
import { space, type Theme, useTheme } from "@/lib/theme";

/** What is still to come for an entry with these notes: their files, the words of a recording, or what the assistant makes of them. Nothing once all of that is there. */
export function Coming({ notes, assistant }: { notes: readonly NoteDTO[]; assistant: boolean }) {
  const theme = useTheme();
  const styles = makeStyles(theme);
  const coming = stillToCome(notes, assistant);
  const isHeldUp = useHeldUp(coming !== null) !== null;
  if (coming === null) return null;
  const files = notes.flatMap((note) => note.media);
  return (
    <View style={styles.coming} accessibilityLiveRegion="polite">
      {coming === "soon" && !isHeldUp ? <ActivityIndicator size="small" color={theme.muted} /> : null}
      <Text style={styles.small}>
        {files.some((file) => !file.stored)
          ? "Its files are still on their way."
          : files.some((file) => file.transcriptState === "waiting")
            ? "The words of the recording are not ready yet."
            : isHeldUp
              ? "This cannot be filled in just now."
              : coming === "soon"
                ? "Filling this in…"
                : "This is filled in as soon as possible."}
      </Text>
    </View>
  );
}

/** The same on a page that does not look again by itself. What came of it is there as soon as it was read. */
export function BeingRead({ entry }: { entry: EntryDTO }) {
  return <Coming {...useFollow(entry)} />;
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    coming: { flexDirection: "row", alignItems: "center", gap: space.md, marginTop: space.xs },
    small: { color: theme.muted, fontSize: 13, lineHeight: 18, flexShrink: 1 },
  });
}
