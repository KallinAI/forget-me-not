import type { PhotoRef } from "@forget-me-not/schema";
import { type ComponentRef, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { countOf } from "@/lib/format";
import { usePhotosOff } from "@/lib/photosOff";
import { space, type Theme, useTheme } from "@/lib/theme";
import type { MakeRoom } from "@/lib/useBringUp";
import { PickPhotos } from "./PickPhotos";
import { TextLink } from "./ui";

/** In the place of photos you took off the day a moment ago, for when that was a slip. */
export function JustRemoved({ date, photos, onBack }: { date: string; photos: PhotoRef[]; onBack: () => void }) {
  const styles = makeStyles(useTheme());
  const change = usePhotosOff(date, onBack);
  return (
    <View style={styles.line}>
      <Text style={styles.text}>{change.error ? change.error.message : `${countOf(photos)} removed.`}</Text>
      <TextLink label="Undo" onPress={() => change.mutate({ photos, off: false })} disabled={change.isPending} accessibilityLabel={`Put ${countOf(photos)} back on this day`} />
    </View>
  );
}

/** At the end of a day's photos: the ones you took off it, to put back. */
export function RemovedPhotos({ date, photos, onGrow }: { date: string; photos: PhotoRef[]; onGrow: MakeRoom }) {
  const styles = makeStyles(useTheme());
  const [open, setOpen] = useState(false);
  const whole = useRef<ComponentRef<typeof View>>(null);
  const wasOpen = useRef(false);
  const change = usePhotosOff(date, () => setOpen(false));
  const said = `${countOf(photos)} removed from this day.`;
  return (
    <View
      ref={whole}
      // At the end of the page they open below the end of the screen.
      onLayout={() => {
        if (open && !wasOpen.current && whole.current) onGrow(whole.current, "nearby");
        wasOpen.current = open;
      }}
      style={open ? styles.open : styles.line}
    >
      {open ? (
        <PickPhotos
          photos={photos}
          hint={`${said} Tap what you want back.`}
          does="Put back"
          leave="Close"
          busy={change.isPending}
          problem={change.error?.message ?? null}
          onDone={(picked) => change.mutate({ photos: picked, off: false })}
          onLeave={() => setOpen(false)}
        />
      ) : (
        <>
          <Text style={styles.text}>{said}</Text>
          <TextLink label="Show" quiet onPress={() => setOpen(true)} accessibilityLabel="Show what you removed from this day" />
        </>
      )}
    </View>
  );
}

function makeStyles(theme: Theme) {
  const edge = { borderColor: theme.border, borderWidth: 1, borderStyle: "dashed", borderRadius: 16, paddingHorizontal: space.lg, paddingVertical: space.md } as const;
  return StyleSheet.create({
    line: { ...edge, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md },
    open: edge,
    text: { color: theme.muted, fontSize: 14, lineHeight: 20, flexShrink: 1 },
  });
}
