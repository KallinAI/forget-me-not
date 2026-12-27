import { useEffect, useEffectEvent, useState } from "react";
import { Text, View } from "react-native";
import { showVideo } from "@/lib/showVideo.native";
import { space, useTheme } from "@/lib/theme";
import type { FileSource } from "./PictureViewer";
import { TextLink } from "./ui";

/** The phone's version. The app has no player for videos, but the phone has one. This is there until that opens. */
export function VideoPlayer({ source, mimeType, onClose }: { source: FileSource; mimeType: string; onClose: (problem: string | null) => void }) {
  const theme = useTheme();
  const [percent, setPercent] = useState(0);
  const show = useEffectEvent((left: AbortSignal) => showVideo(source, mimeType, left, (part) => setPercent(Math.floor(part * 100))));
  const close = useEffectEvent(onClose);

  useEffect(() => {
    const leaving = new AbortController();
    void show(leaving.signal).then((problem) => {
      if (!leaving.signal.aborted) close(problem);
    });
    return () => leaving.abort();
  }, []);

  return (
    <View style={{ width: "100%", flexDirection: "row", alignItems: "center", gap: space.lg }}>
      <Text style={{ color: theme.muted, fontSize: 15, fontVariant: ["tabular-nums"] }}>{percent > 0 ? `Loading the video, ${percent}%` : "Loading the video"}</Text>
      <TextLink label="Stop" onPress={() => onClose(null)} accessibilityLabel="Stop loading the video" />
    </View>
  );
}
