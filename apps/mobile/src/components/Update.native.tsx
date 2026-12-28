import type { AppFile } from "@forget-me-not/schema";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { AppState, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { api } from "@/lib/api";
import { space, type Theme, useTheme } from "@/lib/theme";
import { APP_FILE, dropUpdate, installUpdate, isNewer } from "@/lib/update.native";
import { Icon } from "./Icon";
import { TextLink } from "./ui";

/** The phone's version. Offers the app that is on the server when it is newer than this one, and nothing otherwise. */
export function Update() {
  const { data, refetch } = useQuery({ queryKey: ["about"], queryFn: api.about });
  const app = data?.android ?? null;
  const isOffered = app !== null && isNewer(app);

  // Android keeps the app in memory for days, so it asks again whenever you come back to it.
  useEffect(() => {
    const coming = AppState.addEventListener("change", (state) => {
      if (state === "active") void refetch();
    });
    return () => coming.remove();
  }, [refetch]);

  useEffect(() => {
    if (app && !isOffered) dropUpdate();
  }, [app, isOffered]);

  return isOffered ? <Offer key={app.build} app={app} /> : null;
}

function Offer({ app }: { app: AppFile }) {
  const theme = useTheme();
  const styles = makeStyles(theme);
  /** How much of it is here, while it is loading. */
  const [percent, setPercent] = useState<number | null>(null);
  const [isLoaded, setLoaded] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const leaving = useRef<AbortController | null>(null);
  useEffect(() => () => leaving.current?.abort(), []);
  const isLoading = percent !== null;

  async function install() {
    const left = new AbortController();
    leaving.current = left;
    setProblem(null);
    setPercent(0);
    const wrong = await installUpdate(app, left.signal, (part) => setPercent(Math.floor(part * 100)));
    if (left.signal.aborted) return;
    setPercent(null);
    setLoaded(wrong === null);
    setProblem(wrong);
  }

  return (
    <View style={styles.card}>
      <Pressable
        onPress={() => void install()}
        disabled={isLoading}
        accessibilityRole="button"
        aria-busy={isLoading}
        style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
      >
        <Icon name="download" color={theme.accent} size={24} />
        <View style={styles.words}>
          <Text style={styles.title}>{isLoading ? `Loading the update${percent > 0 ? `, ${percent}%` : ""}` : isLoaded ? "The update is loaded" : "An update is ready"}</Text>
          <Text style={styles.text}>
            {isLoading
              ? "Then Android asks whether to install it."
              : isLoaded
                ? "Press here to install it. The first time, Android wants you to allow that for this app."
                : `Press here to get it, ${Math.ceil(app.bytes / 1_000_000)} MB. You stay logged in.`}
          </Text>
        </View>
      </Pressable>
      {problem ? (
        <>
          <Text style={styles.problem}>{problem}</Text>
          <TextLink label="Load it in the browser instead" onPress={() => void Linking.openURL(APP_FILE)} />
        </>
      ) : null}
    </View>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    card: { gap: space.sm, backgroundColor: theme.tint, borderRadius: 14, padding: space.md },
    row: { flexDirection: "row", alignItems: "center", gap: space.md },
    words: { flex: 1, minWidth: 0, gap: 2 },
    title: { color: theme.text, fontSize: 16, lineHeight: 22, fontWeight: "600", fontVariant: ["tabular-nums"] },
    text: { color: theme.text, fontSize: 14, lineHeight: 20 },
    problem: { color: theme.danger, fontSize: 15, lineHeight: 21 },
  });
}
