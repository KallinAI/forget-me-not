import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { oneOf } from "@/lib/format";
import { space, type Theme, useTheme } from "@/lib/theme";
import { type FileSource, PictureViewer } from "./PictureViewer";
import { VideoPlayer } from "./VideoPlayer";

export interface NoteFile {
  key: string;
  kind: "photo" | "video" | "audio";
  mimeType: string;
  durationMs: number | null;
  /** Null while the file is on neither the phone nor the server in a form that can be shown. */
  source: FileSource | null;
}

function clock(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** The photos, recordings and videos attached to one note. */
export function NoteFiles({ files }: { files: NoteFile[] }) {
  const theme = useTheme();
  const styles = makeStyles(theme);
  const [viewing, setViewing] = useState<FileSource | null>(null);
  const photos = files.filter((file) => file.kind === "photo");
  const others = files.filter((file) => file.kind !== "photo");

  return (
    <>
      {photos.length > 0 ? (
        <View style={styles.photos}>
          {photos.map((photo, at) =>
            photo.source ? (
              <Pressable
                key={photo.key}
                onPress={() => setViewing(photo.source)}
                accessibilityRole="button"
                accessibilityLabel={`${oneOf("Photo", at, photos.length)}. Tap to see it larger.`}
              >
                <Image
                  source={photo.source}
                  style={styles.thumb}
                  contentFit="cover"
                  cachePolicy="disk"
                  recyclingKey={photo.key}
                  transition={120}
                />
              </Pressable>
            ) : (
              <View key={photo.key} style={[styles.thumb, styles.thumbEmpty]}>
                <Text style={styles.thumbText}>Photo</Text>
              </View>
            ),
          )}
        </View>
      ) : null}

      {others.length > 0 ? (
        <View style={styles.chips}>
          {others.map((file) =>
            file.kind === "audio" ? (
              <Voice key={file.key} file={file} theme={theme} />
            ) : (
              <Video key={file.key} file={file} theme={theme} />
            ),
          )}
        </View>
      ) : null}

      <PictureViewer source={viewing} onClose={() => setViewing(null)} />
    </>
  );
}

function Voice({ file, theme }: { file: NoteFile; theme: Theme }) {
  const styles = makeStyles(theme);
  const [open, setOpen] = useState(false);
  const length = clock((file.durationMs ?? 0) / 1000);

  if (!file.source) return <Text style={styles.chip}>Voice {length}</Text>;
  // The player is only made when asked for, so a long page does not open a player per recording.
  if (open) return <Player source={file.source} length={length} theme={theme} />;
  return (
    <Pressable onPress={() => setOpen(true)} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Play voice note, ${length}`}>
      <Text style={[styles.chip, styles.play]}>Play voice {length}</Text>
    </Pressable>
  );
}

/** Made when asked for, like the player of a recording. When it cannot show the video it closes and says why. */
function Video({ file, theme }: { file: NoteFile; theme: Theme }) {
  const styles = makeStyles(theme);
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  function close(why: string | null) {
    setProblem(why);
    setOpen(false);
  }

  if (!file.source) return <Text style={styles.chip}>Video</Text>;
  if (open) return <VideoPlayer source={file.source} mimeType={file.mimeType} onClose={close} />;
  return (
    <>
      <Pressable onPress={() => setOpen(true)} hitSlop={6} accessibilityRole="button" accessibilityLabel="Play video">
        <Text style={[styles.chip, styles.play]}>Play video</Text>
      </Pressable>
      {problem ? (
        <Text style={styles.problem} accessibilityRole="alert">
          {problem}
        </Text>
      ) : null}
    </>
  );
}

function Player({ source, length, theme }: { source: FileSource; length: string; theme: Theme }) {
  const styles = makeStyles(theme);
  const player = useAudioPlayer(source);
  const status = useAudioPlayerStatus(player);

  useEffect(() => {
    player.play();
  }, [player]);

  const ended = status.didJustFinish || (status.duration > 0 && status.currentTime >= status.duration - 0.05);

  function toggle() {
    if (status.playing) {
      player.pause();
    } else if (ended) {
      void player.seekTo(0).then(() => player.play());
    } else {
      player.play();
    }
  }

  const label = !status.isLoaded
    ? `Loading voice ${length}`
    : status.playing
      ? `Pause ${clock(status.currentTime)} of ${status.duration > 0 ? clock(status.duration) : length}`
      : ended
        ? `Play again ${length}`
        : `Play ${clock(status.currentTime)} of ${status.duration > 0 ? clock(status.duration) : length}`;

  return (
    <Pressable onPress={toggle} hitSlop={6} accessibilityRole="button" accessibilityLabel={label}>
      <Text style={[styles.chip, styles.play]}>{label}</Text>
    </Pressable>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    photos: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, marginTop: space.xs },
    thumb: { width: 84, height: 84, borderRadius: 12, backgroundColor: theme.chip },
    thumbEmpty: { alignItems: "center", justifyContent: "center" },
    thumbText: { color: theme.muted, fontSize: 13 },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, marginTop: space.xs },
    chip: {
      backgroundColor: theme.chip,
      color: theme.text,
      fontSize: 13,
      paddingHorizontal: space.md,
      paddingVertical: space.xs,
      borderRadius: 999,
      overflow: "hidden",
      fontVariant: ["tabular-nums"],
    },
    play: { color: theme.accent, fontWeight: "600" },
    problem: { width: "100%", color: theme.danger, fontSize: 15, lineHeight: 21 },
  });
}
