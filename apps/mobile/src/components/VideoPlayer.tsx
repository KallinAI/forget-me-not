import { useEffect, useRef } from "react";
import { View } from "react-native";
import type { FileSource } from "./PictureViewer";

const NOT_PLAYED = "This browser could not play the video. Try again, or watch it in another browser or in the app on a phone.";

/** The browser version: a video in the browser's own player. The phone's is in VideoPlayer.native.tsx. */
export function VideoPlayer({ source, onClose }: { source: FileSource; mimeType: string; onClose: (problem: string | null) => void }) {
  const player = useRef<HTMLVideoElement>(null);
  // It takes the place of the button that was pressed, so the keyboard goes on from here.
  useEffect(() => player.current?.focus({ preventScroll: true }), []);
  return (
    <View style={{ width: "100%", alignItems: "flex-start" }}>
      <video
        ref={player}
        src={source.uri}
        controls
        autoPlay
        playsInline
        onError={() => onClose(NOT_PLAYED)}
        style={{ maxWidth: "100%", maxHeight: "70vh", borderRadius: 12, backgroundColor: "#000" }}
      />
    </View>
  );
}
