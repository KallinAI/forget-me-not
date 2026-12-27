import { StyleSheet, Text, View } from "react-native";
import { space, useTheme } from "@/lib/theme";
import { TextLink } from "./ui";

/** In place of every page, as long as the server has not said whether anybody is logged in. */
export function NoAnswer({ onTryAgain }: { onTryAgain: () => void }) {
  const theme = useTheme();
  return (
    <View role="main" style={[styles.page, { backgroundColor: theme.background }]}>
      <Text accessibilityLiveRegion="polite" style={[styles.text, { color: theme.text }]}>
        The server did not answer. This page tries again every few seconds.
      </Text>
      <TextLink label="Try again" onPress={onTryAgain} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, alignItems: "center", justifyContent: "center", gap: space.md, padding: space.xl },
  text: { fontSize: 15, lineHeight: 21, textAlign: "center" },
});
