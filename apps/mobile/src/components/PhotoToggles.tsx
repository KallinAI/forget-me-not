import type { PhotoKind } from "@forget-me-not/schema";
import { Image } from "expo-image";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { plural } from "@/lib/format";
import { SPACE_TICKS } from "@/lib/spaceTicks";
import { space, type Theme, useTheme } from "@/lib/theme";
import { useSessionHeaders } from "@/lib/useSessionHeaders";
import { useGoOn } from "@/lib/useYourPlace";

type Source = { uri: string; headers?: Record<string, string> };

/**
 * Small pictures to tick. What is not ticked is faded, or, where nothing is
 * meant until you say so (`isOffer`), it has an empty ring. A long strip starts
 * with its first few, unless one of those behind them is ticked already.
 */
export function PhotoToggles<Photo extends { id: string; kind?: PhotoKind }>(props: {
  photos: readonly Photo[];
  on: readonly string[];
  isOffer?: boolean;
  atFirst: number;
  source: (photo: Photo, headers: Record<string, string>) => Source;
  onChange: (on: string[]) => void;
}) {
  const { photos, on, isOffer = false, atFirst } = props;
  const theme = useTheme();
  const styles = makeStyles(theme);
  const headers = useSessionHeaders();
  const [all, setAll] = useState(false);
  const goOn = useGoOn();
  // What is ticked is to be seen, and what is open stays open.
  if (!all && isOffer && photos.slice(atFirst).some(({ id }) => on.includes(id))) setAll(true);
  // Never a strip that ends in "1 more": that one fits where the words would be.
  const shown = all || photos.length <= atFirst + 1 ? photos : photos.slice(0, atFirst);
  const hidden = photos.length - shown.length;
  function showAll() {
    goOn();
    setAll(true);
  }
  return (
    <View style={styles.strip}>
      {shown.map((photo, at) => {
        const isIn = on.includes(photo.id);
        return (
          <Pressable
            key={photo.id}
            {...SPACE_TICKS}
            onPress={() => props.onChange(isIn ? on.filter((id) => id !== photo.id) : [...on, photo.id])}
            accessibilityRole="checkbox"
            accessibilityLabel={`${NAMES[photo.kind ?? "photo"] ?? NAMES.photo} ${at + 1} of ${photos.length}`}
            aria-checked={isIn}
          >
            {headers ? (
              <Image
                source={props.source(photo, headers)}
                style={isIn || isOffer ? styles.photo : styles.photoOut}
                contentFit="cover"
                // The top of a chat says whom it is with.
                contentPosition={photo.kind === "screenshot" ? "top" : "center"}
                cachePolicy="disk"
                recyclingKey={photo.id}
              />
            ) : (
              <View style={styles.photo} />
            )}
            {photo.kind === "video" ? <Text style={styles.badge}>Video</Text> : null}
            {isIn ? (
              <View style={styles.tick}>
                <Text style={styles.tickText}>✓</Text>
              </View>
            ) : isOffer ? (
              <View style={styles.ring} />
            ) : null}
          </Pressable>
        );
      })}
      {hidden > 0 ? (
        <Pressable onPress={showAll} style={styles.more} accessibilityRole="button" accessibilityLabel={`Show ${plural(hidden, "more photo", "more photos")}`}>
          <Text style={styles.moreText}>+{hidden}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const NAMES: Record<PhotoKind, string> = { photo: "Photo", video: "Video", screenshot: "Screenshot" };

function makeStyles(theme: Theme) {
  const photo = { width: 84, height: 84, borderRadius: 12, backgroundColor: theme.chip } as const;
  const corner = { position: "absolute", top: 5, right: 5, width: 22, height: 22, borderRadius: 11 } as const;
  return StyleSheet.create({
    strip: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, marginTop: space.xs },
    photo,
    photoOut: { ...photo, opacity: 0.3 },
    more: { ...photo, alignItems: "center", justifyContent: "center" },
    moreText: { color: theme.accent, fontSize: 17, fontWeight: "700" },
    tick: { ...corner, alignItems: "center", justifyContent: "center", backgroundColor: theme.accent },
    // It has to be seen on any photo, light or dark.
    ring: { ...corner, borderWidth: 2, borderColor: "#fff", backgroundColor: "rgba(0, 0, 0, 0.3)" },
    tickText: { color: theme.onAccent, fontSize: 13, lineHeight: 17, fontWeight: "700" },
    badge: {
      position: "absolute",
      left: 6,
      bottom: 6,
      backgroundColor: "rgba(0,0,0,0.6)",
      color: "#FFFFFF",
      fontSize: 11,
      fontWeight: "600",
      paddingHorizontal: 6,
      paddingVertical: 1,
      borderRadius: 6,
      overflow: "hidden",
    },
  });
}
