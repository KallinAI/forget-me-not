import { Link } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { space, type Theme, useTheme } from "@/lib/theme";

/** Any address that is none of the app's pages, typed wrong or from a link that is cut off. */
export default function NotFoundScreen() {
  const styles = makeStyles(useTheme());
  return (
    <View style={styles.screen}>
      <Text style={styles.muted}>There is no page at this address.</Text>
      <Link href="/" style={styles.link}>
        Back to the start
      </Link>
    </View>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    screen: { flex: 1, alignItems: "center", justifyContent: "center", gap: space.md, padding: space.xl, backgroundColor: theme.background },
    muted: { color: theme.muted, fontSize: 15 },
    link: { color: theme.accent, fontSize: 15, fontWeight: "600" },
  });
}
