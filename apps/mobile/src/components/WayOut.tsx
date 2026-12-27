import type { ComponentProps } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useUnsaved } from "@/lib/drafts";
import { space, type Theme, useTheme } from "@/lib/theme";
import { useEscape } from "@/lib/useEscape";
import { TextLink } from "./ui";

/**
 * The way out of what is open, like "Cancel" or "Close". Escape does the same in a browser, but not where that `loses`
 * something typed. Logging out asks first then, and so does pressing it where there is `onAsk`, which shows `NotSaved`.
 */
export function WayOut({ loses = false, onAsk, ...link }: ComponentProps<typeof TextLink> & { loses?: boolean; onAsk?: () => void }) {
  useEscape(!loses && !link.disabled, link.onPress);
  useUnsaved(loses);
  return <TextLink {...link} onPress={loses && onAsk ? onAsk : link.onPress} />;
}

/** In place of the buttons of a form: "Cancel" stands right beside "Save", and would throw away what was typed. */
export function NotSaved({ what, onThrowAway, onKeep }: { /** "What you wrote" */ what: string; onThrowAway: () => void; onKeep: () => void }) {
  const styles = makeStyles(useTheme());
  useUnsaved(true);
  return (
    <View style={styles.question}>
      <Text style={styles.text} accessibilityRole="alert">
        {what} is not saved.
      </Text>
      <View style={styles.answers}>
        <TextLink label="Throw it away" danger onPress={onThrowAway} />
        <WayOut label="Go on with it" onPress={onKeep} />
      </View>
    </View>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    question: { backgroundColor: theme.background, borderColor: theme.border, borderWidth: 1, borderRadius: 12, padding: space.md, gap: space.sm },
    text: { color: theme.text, fontSize: 15, lineHeight: 21 },
    answers: { flexDirection: "row", flexWrap: "wrap", columnGap: space.xl, rowGap: space.sm },
  });
}
