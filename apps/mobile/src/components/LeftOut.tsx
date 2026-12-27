import type { LeftOutDTO } from "@forget-me-not/schema";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { api } from "@/lib/api";
import { norm } from "@/lib/draftThing";
import { hasMoved, useThereForAMoment } from "@/lib/oneTap";
import { refreshLog } from "@/lib/refresh";
import { space, type Theme, useTheme } from "@/lib/theme";
import { TextLink } from "./ui";

/** How many names to show before "Show all". The last one is first, and is mostly the one to take back. */
const FIRST_NAMES = 3;

/** Names you said to leave out from now on, each with the way back. Then they are on your entries again, and you are asked who they are. */
export function LeftOut({ names }: { names: readonly LeftOutDTO[] }) {
  const styles = makeStyles(useTheme());
  const client = useQueryClient();
  const takeBack = useMutation({ mutationFn: api.takeBackLeftOut, onSettled: () => refreshLog(client).then(hasMoved) });
  // The same name in two notes that are one entry by now is taken back once.
  const each = [...new Map(names.map((one) => [norm(one.name), one])).values()];
  const isNew = !useThereForAMoment(each.map(({ id }) => id).join());
  if (each.length === 0) return null;
  return (
    <View>
      {each.map(({ id, name }) => (
        <View key={id} style={styles.row}>
          <Text style={styles.text}>You left out “{name}”.</Text>
          <TextLink label="Take it back" onPress={() => takeBack.mutate(id)} disabled={takeBack.isPending} isNew={isNew} accessibilityLabel={`Take it back that you left out “${name}”`} />
        </View>
      ))}
      {takeBack.error ? <Text style={styles.problem}>{takeBack.error.message}</Text> : null}
    </View>
  );
}

/** All of them, wherever they were left out. With `q`, only the one that is called just so. */
export function LeftOutNames({ q = "" }: { q?: string }) {
  const styles = makeStyles(useTheme());
  const [all, setAll] = useState(false);
  const { data = [] } = useQuery({ queryKey: ["questions", "left-out"], queryFn: api.leftOut });
  const names = q === "" ? data : data.filter(({ name }) => norm(name) === norm(q));
  if (names.length === 0) return null;
  return (
    <View style={styles.names}>
      <LeftOut names={all ? names : names.slice(0, FIRST_NAMES)} />
      {!all && names.length > FIRST_NAMES ? <TextLink label={`Show all ${names.length} names you left out`} onPress={() => setAll(true)} /> : null}
    </View>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    names: { gap: space.sm },
    row: { flexDirection: "row", alignItems: "center", gap: space.md, marginTop: space.xs },
    text: { color: theme.muted, fontSize: 15, lineHeight: 21, flexShrink: 1, minWidth: 0 },
    problem: { color: theme.danger, fontSize: 15, lineHeight: 21 },
  });
}
