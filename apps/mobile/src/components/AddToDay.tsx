import { useMutation } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Platform, StyleSheet, Text, View } from "react-native";
import { queue } from "@/capture/queue";
import { BigButton, errorMessage, SeveralNotes } from "@/capture/ui";
import type { CaptureKind } from "@/lib/capture";
import { today } from "@/lib/format";
import { prose, space, type Theme, useTheme } from "@/lib/theme";
import { useNoteBox } from "@/lib/useKeptWords";
import { useToday } from "@/lib/useToday";
import { Field, TextLink } from "./ui";

/**
 * Where you add to a day, today or any other: a few words, or all of it in one
 * go. It is a note like one from the phone, and in the log as soon as it is sent.
 */
export function AddToDay({ date, userId, hint }: { date: string; userId: string; hint: string | null }) {
  const theme = useTheme();
  const styles = makeStyles(theme);
  const router = useRouter();
  const { text, change, id, sent } = useNoteBox(`${userId} ${date}`);
  const isToday = date === useToday();

  const add = useMutation({
    // It is about the day this page is of, also when that ended while it was being written.
    mutationFn: (words: string) => queue.save({ id: id(), text: words, ...(date === today() ? {} : { day: date }), mayBecomeSeveral: true }),
    onSuccess: sent,
  });
  const capture = (kind: CaptureKind) => router.push({ pathname: "/capture", params: { kind, day: date } });

  return (
    <View style={styles.block}>
      <Field
        label={isToday ? "What happened?" : "What happened that day?"}
        grow
        minHeight={132}
        style={styles.writing}
        value={text}
        onChangeText={(words) => {
          if (add.isError) add.reset();
          change(words);
        }}
        editable={!add.isPending}
        placeholder="Lunch with Sam at the noodle place"
      />
      <SeveralNotes text={text} />
      {add.error ? <Text style={styles.problem}>{errorMessage(add.error)}</Text> : null}
      <View style={styles.row}>
        <BigButton label="Add" onPress={() => add.mutate(text)} disabled={text.trim() === ""} busy={add.isPending} accessibilityLabel="Add to this day" />
        {/* A browser has no way to record or take a photo here yet. */}
        {Platform.OS !== "web" ? (
          <>
            <TextLink label="Voice note" onPress={() => capture("voice")} accessibilityLabel="Record a voice note for this day" />
            <TextLink label="Photo" onPress={() => capture("photo")} accessibilityLabel="Add a photo to this day" />
          </>
        ) : null}
      </View>
      {hint ? <Text style={styles.small}>{hint}</Text> : null}
    </View>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    block: { gap: space.sm },
    writing: { fontFamily: prose, fontSize: 18, lineHeight: 28, padding: space.lg },
    row: { flexDirection: "row", alignItems: "center", gap: space.xl, flexWrap: "wrap" },
    small: { color: theme.muted, fontSize: 13, lineHeight: 18 },
    problem: { color: theme.danger, fontSize: 15, lineHeight: 21 },
  });
}
