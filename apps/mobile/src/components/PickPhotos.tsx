import type { PhotoRef } from "@forget-me-not/schema";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { countOf } from "@/lib/format";
import { space, type Theme, useTheme } from "@/lib/theme";
import { photoSource } from "./Photos";
import { PhotoToggles } from "./PhotoToggles";
import { TextLink } from "./ui";
import { WayOut } from "./WayOut";

/** How many to show before "+12". */
const AT_FIRST = 39;

/** Photos of a day to tick, and a button for what is to become of the ticked ones. */
export function PickPhotos(props: {
  photos: readonly PhotoRef[];
  /** What to tick, and what becomes of it. */
  hint: string;
  /** What the button does, "Remove" or "Put back". */
  does: string;
  /** What leaves everything as it is, "Cancel" or "Close". */
  leave: string;
  busy: boolean;
  problem: string | null;
  onDone: (picked: PhotoRef[]) => void;
  onLeave: () => void;
}) {
  const { photos, does, busy } = props;
  const theme = useTheme();
  const styles = makeStyles(theme);
  const [on, setOn] = useState<string[]>([]);
  const picked = photos.filter(({ id }) => on.includes(id));
  const isFull = picked.length === photos.length;
  return (
    <View style={styles.all}>
      <Text style={styles.hint}>{props.hint}</Text>
      <PhotoToggles photos={photos} on={on} isOffer atFirst={AT_FIRST} source={({ id }, headers) => photoSource(id, "small", headers)} onChange={setOn} />
      {props.problem ? <Text style={styles.problem}>{props.problem}</Text> : null}
      <View style={styles.actions}>
        <TextLink label={picked.length > 0 ? `${does} ${countOf(picked)}` : does} onPress={() => props.onDone(picked)} disabled={busy || picked.length === 0} />
        {photos.length > 1 ? <TextLink label={isFull ? "None of them" : "All of them"} onPress={() => setOn(isFull ? [] : photos.map(({ id }) => id))} disabled={busy} /> : null}
        <WayOut label={props.leave} quiet onPress={props.onLeave} disabled={busy} loses={picked.length > 0} />
      </View>
    </View>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    all: { gap: space.sm },
    hint: { color: theme.muted, fontSize: 14, lineHeight: 20 },
    problem: { color: theme.danger, fontSize: 14, lineHeight: 20 },
    actions: { flexDirection: "row", alignItems: "center", columnGap: space.xl, rowGap: space.sm, flexWrap: "wrap", marginTop: space.xs },
  });
}
