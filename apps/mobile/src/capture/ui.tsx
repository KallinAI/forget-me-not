import { notesNeeded } from "@forget-me-not/schema";
import { useHeaderHeight } from "expo-router/react-navigation";
import { type ComponentRef, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { space, type Theme, useTheme } from "@/lib/theme";
import { useEndOfPage } from "@/lib/useBarBelow";
import { useButtonInSight } from "@/lib/useBringUp";
import { phoneIsFull } from "./phoneIsFull";
import { queue } from "./queue";

export function BigButton(props: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  quiet?: boolean;
  /** What a screen reader says, when the label alone does not tell it from its neighbours. */
  accessibilityLabel?: string;
}) {
  const theme = useTheme();
  const inactive = props.disabled || props.busy;
  return (
    <Pressable
      onPress={props.onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={props.accessibilityLabel ?? props.label}
      aria-disabled={Boolean(inactive)}
      aria-busy={Boolean(props.busy)}
      style={({ pressed }) => ({
        backgroundColor: props.quiet ? theme.tint : theme.accent,
        borderRadius: 10,
        minHeight: 44,
        justifyContent: "center",
        paddingVertical: space.md,
        paddingHorizontal: space.xl,
        alignItems: "center",
        opacity: inactive ? 0.5 : pressed ? 0.85 : 1,
      })}
    >
      {props.busy ? (
        <ActivityIndicator color={props.quiet ? theme.accent : theme.onAccent} />
      ) : (
        <Text style={{ color: props.quiet ? theme.accent : theme.onAccent, fontSize: 16, textAlign: "center", fontWeight: "600" }}>
          {props.label}
        </Text>
      )}
    </Pressable>
  );
}

export function Problem({ message }: { message: string | null }) {
  const theme = useTheme();
  if (!message) return null;
  return <Text style={{ color: theme.danger, fontSize: 15, lineHeight: 21, textAlign: "center" }}>{message}</Text>;
}

/** Says beforehand that something is too much for one note. Whatever shows this saves with `mayBecomeSeveral`. */
export function SeveralNotes({ text, files = 0 }: { text: string; files?: number }) {
  const theme = useTheme();
  const count = notesNeeded(text, files);
  if (count === 1) return null;
  return (
    <Text accessibilityLiveRegion="polite" style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>
      This is more than one note can hold, so it becomes {count}. Nothing is left out.
    </Text>
  );
}

export function errorMessage(error: unknown): string {
  // Whatever did not fit any more says so in its own way, for programmers.
  if (phoneIsFull()) return "Your phone is full. Free some space and try again.";
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

/**
 * Shown once a photo or recording is safely kept. Adding words is optional:
 * the capture is already saved before this appears.
 */
export function SavedPanel(props: { clientId: string; what: string; about?: string | null; onDone: () => void; onAnother?: () => void; anotherLabel?: string }) {
  const theme = useTheme();
  const styles = makeStyles(theme);
  const end = useEndOfPage(space.xl);
  const headerHeight = useHeaderHeight();
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const sight = useButtonInSight(scroller);
  const [words, setWords] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // What the box has, and what of it the note has by now.
  const latest = useRef("");
  const kept = useRef("");
  async function keep() {
    const text = latest.current.trim();
    if (text === kept.current) return;
    await queue.setText(props.clientId, text);
    kept.current = text;
  }

  // Back leaves this too, and the phone may close the app behind another one. The words go with the note then as well.
  useEffect(() => {
    const app = AppState.addEventListener("change", (state) => {
      if (state === "background") void keep().catch(() => undefined);
    });
    return () => {
      app.remove();
      void keep().catch(() => undefined);
    };
  }, []);

  async function finish(then: () => void) {
    if (words.trim() !== kept.current) {
      setBusy(true);
      setProblem(null);
      try {
        await keep();
      } catch (error) {
        // The words are still in the box. Leaving now would lose them without a word.
        setProblem(errorMessage(error));
        return;
      } finally {
        setBusy(false);
      }
    }
    then();
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior="padding" keyboardVerticalOffset={headerHeight}>
      <ScrollView ref={scroller} {...sight.page} contentContainerStyle={[styles.panel, end]} keyboardShouldPersistTaps="handled">
        <Text style={styles.saved}>{props.what} saved</Text>
        {props.about ? <Text style={styles.about}>{props.about}</Text> : null}
        <View {...sight.part} style={styles.writing}>
          <TextInput
            style={styles.words}
            value={words}
            onChangeText={(text) => {
              setWords(text);
              latest.current = text;
            }}
            placeholder="Add a few words (optional)"
            accessibilityLabel="Words for this note"
            placeholderTextColor={theme.muted}
            multiline
            {...sight.box}
          />
          <SeveralNotes text={words} />
          <Problem message={problem} />
          <BigButton label="Done" onPress={() => finish(props.onDone)} busy={busy} />
        </View>
        {props.onAnother ? (
          <BigButton label={props.anotherLabel ?? "Another"} onPress={() => finish(props.onAnother ?? props.onDone)} quiet />
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.background },
    panel: { flexGrow: 1, justifyContent: "center", padding: space.xl, gap: space.lg },
    writing: { gap: space.lg },
    saved: { color: theme.text, fontSize: 28, fontWeight: "700", textAlign: "center" },
    about: { color: theme.muted, fontSize: 15, lineHeight: 21, textAlign: "center" },
    words: {
      borderWidth: 1,
      borderColor: theme.border,
      backgroundColor: theme.surface,
      color: theme.text,
      borderRadius: 14,
      padding: space.lg,
      fontSize: 17,
      minHeight: 96,
      // A long text moves inside its box, so that "Done" stays within reach.
      maxHeight: 320,
      textAlignVertical: "top",
    },
  });
}
