import * as Crypto from "expo-crypto";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, StyleSheet, Text, TextInput, View } from "react-native";
import { authClient } from "@/lib/auth";
import { MAX_WIDTH, prose, space, useTheme } from "@/lib/theme";
import { useBarBelow } from "@/lib/useBarBelow";
import { useKeptWords } from "@/lib/useKeptWords";
import { useWhereAndWhen } from "./hooks";
import { queue } from "./queue";
import { BigButton, errorMessage, Problem, SeveralNotes } from "./ui";

/** Type, tap Save. From the widget that is two taps. */
export function NoteCapture({ day, onDone }: { day?: string | undefined; onDone: (saved: boolean) => void }) {
  const theme = useTheme();
  const [id] = useState(() => Crypto.randomUUID());
  const { data: session } = authClient.useSession();
  // Of whoever is logged in now, and about that day, also when either changes while this is open.
  const [place] = useState(() => `${session?.user.id ?? "nobody"} quick note${day ? ` ${day}` : ""}`);
  const [text, setText, forget] = useKeptWords(place);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const whereAndWhen = useWhereAndWhen(day);
  const headerHeight = useHeaderHeight();
  const below = useBarBelow();

  async function save() {
    if (!text.trim() || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      await queue.save({ id, text, ...(await whereAndWhen()), mayBecomeSeveral: true });
      forget();
      setSaved(true);
    } catch (error) {
      setProblem(errorMessage(error));
      setBusy(false);
    }
  }

  // "Saved" is there long enough to be read.
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => onDone(true), 500);
    return () => clearTimeout(timer);
  }, [saved, onDone]);

  return (
    <KeyboardAvoidingView
      // Keeps Save just above the keyboard, within reach of a thumb.
      behavior="padding"
      keyboardVerticalOffset={headerHeight}
      style={[styles.screen, { backgroundColor: theme.background }]}
    >
      <TextInput
        style={[styles.input, { color: theme.text }]}
        value={text}
        onChangeText={setText}
        placeholder="What happened?"
        accessibilityLabel="Your note"
        placeholderTextColor={theme.muted}
        autoFocus
        multiline
        editable={!saved}
        textAlignVertical="top"
      />
      <View style={[styles.footer, { paddingBottom: below + space.lg }]}>
        <SeveralNotes text={text} />
        <Problem message={problem} />
        {saved ? (
          <Text style={[styles.saved, { color: theme.accent }]}>Saved</Text>
        ) : (
          <BigButton label="Save" onPress={save} disabled={!text.trim()} busy={busy} />
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  input: { flex: 1, width: "100%", maxWidth: MAX_WIDTH, alignSelf: "center", padding: space.xl, fontFamily: prose, fontSize: 19, lineHeight: 30 },
  footer: { width: "100%", maxWidth: MAX_WIDTH, alignSelf: "center", padding: space.lg, gap: space.md },
  saved: { fontSize: 17, fontWeight: "700", textAlign: "center", paddingVertical: space.md },
});
