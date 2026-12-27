import { Link } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import type { Moved } from "@/lib/moving";
import { space, type Theme, useTheme } from "@/lib/theme";
import { TextLink } from "./ui";

/** Says that something is on another list now, with the way there and the way back. */
export function MovedTo({ moved: { item, from, to }, busy, problem, onUndo }: { moved: Moved; busy: boolean; problem: string | null; onUndo: () => void }) {
  const styles = makeStyles(useTheme());
  const { name } = item.thing;
  return (
    <View style={styles.moved} aria-live="polite">
      <View style={styles.row}>
        <Text style={styles.text}>
          “{name}” is on “
          <Link href={{ pathname: "/list/[id]", params: { id: to.id } }} style={styles.link}>
            {to.name}
          </Link>
          ” now.
        </Text>
        <TextLink label="Undo" onPress={onUndo} disabled={busy} accessibilityLabel={`Put ${name} back on ${from.name}`} />
      </View>
      {problem ? <Text style={styles.problem}>{problem}</Text> : null}
    </View>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    moved: { backgroundColor: theme.chip, borderRadius: 14, padding: space.md, gap: space.xs },
    row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md },
    text: { color: theme.text, fontSize: 15, lineHeight: 21, flexShrink: 1, minWidth: 0 },
    link: { color: theme.accent, fontWeight: "600" },
    problem: { color: theme.danger, fontSize: 15, lineHeight: 21 },
  });
}
