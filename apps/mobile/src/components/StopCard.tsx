import type { PhotoKind, PhotoRef, StopDTO, ThingSummary } from "@forget-me-not/schema";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { clockSpan, countOf, formatClock, listed } from "@/lib/format";
import { usePhotosOff } from "@/lib/photosOff";
import { space, type Theme, useTheme } from "@/lib/theme";
import { Photos } from "./Photos";
import { PickPhotos } from "./PickPhotos";
import { Chip, TextLink } from "./ui";
import { WhoIsThis } from "./WhoIsThis";

/** What you said about a stop before making an entry of it. */
export interface StopAnswers {
  place: ThingSummary | null;
  /** People Immich recognized whom you called someone new. */
  newPeople: { immichId: string; name: string }[];
}

/**
 * A stop: photos taken at one place around one time, with what the log already
 * knows about it, or what you took screenshots of around one time. It is only a
 * suggestion until you make an entry of it.
 */
export function StopCard(props: {
  date: string;
  stop: StopDTO;
  /** Null when no entry is being written. Otherwise whether these photos are part of it. */
  inDraft: boolean | null;
  onMake: (answers: StopAnswers) => void;
  onToggle: () => void;
  /** These have nothing to do with the day, and are off it now. */
  onRemoved: (photos: PhotoRef[]) => void;
}) {
  const { stop, inDraft } = props;
  const theme = useTheme();
  const styles = makeStyles(theme);
  /** Which of several places right there it was. "other" is none of them. */
  const [picked, setPicked] = useState<string | null>(null);
  const [newPeople, setNewPeople] = useState<string[]>([]);
  /** Going through them for what does not belong here. */
  const [sorting, setSorting] = useState(false);
  const remove = usePhotosOff(props.date, (photos) => {
    setSorting(false);
    props.onRemoved(photos);
  });

  const place = stop.places.length === 1 ? (stop.places[0] ?? null) : (stop.places.find((other) => other.id === picked) ?? null);
  const askPlace = stop.places.length > 1 && picked === null;
  const fresh = stop.people.filter((person) => !person.person && newPeople.includes(person.immichId));
  const unknown = stop.people.filter((person) => !person.person && !newPeople.includes(person.immichId));
  // One question at a time. The next comes up when this one is answered.
  const asking = askPlace ? null : (unknown[0] ?? null);
  const names = [...stop.people.flatMap((other) => (other.person ? [other.person.name] : [])), ...fresh.map((other) => `${other.name} (new)`)];

  const what = whatTheyAre(stop.photos);
  const where = place ? `Near ${place.name}` : stop.area ? `In ${stop.area}` : null;

  return (
    <View style={[styles.card, inDraft && styles.cardPicked]}>
      <View style={styles.row}>
        <Text style={styles.time}>{clockSpan(stop.from, stop.to)}</Text>
        <Text style={styles.time}>{countOf(stop.photos)}</Text>
      </View>
      {where ? <Text style={styles.where}>{where}</Text> : null}
      {names.length > 0 ? <Text style={styles.text}>With {listed(names)}</Text> : null}
      {inDraft === null && sorting ? (
        <PickPhotos
          photos={stop.photos}
          hint={`Tap what does not belong to this day. It stays in Immich${stop.usedIn.length > 0 ? ", but comes off your entry too" : ""}.`}
          does="Remove"
          leave="Cancel"
          busy={remove.isPending}
          problem={remove.error?.message ?? null}
          onDone={(photos) => remove.mutate({ photos, off: true })}
          onLeave={() => setSorting(false)}
        />
      ) : (
        <Photos photos={stop.photos} />
      )}

      {askPlace ? (
        <View style={styles.question}>
          <Text style={styles.questionText}>Which place was this?</Text>
          <View style={styles.chips}>
            {stop.places.map((other) => (
              <Chip key={other.id} label={other.name} onPress={() => setPicked(other.id)} />
            ))}
            <Chip label="Somewhere else" onPress={() => setPicked("other")} />
          </View>
        </View>
      ) : null}
      {asking ? (
        <View style={styles.apart}>
          <WhoIsThis key={asking.immichId} person={asking} onNew={() => setNewPeople([...newPeople, asking.immichId])} />
        </View>
      ) : null}

      {stop.usedIn.length > 0 ? (
        <Text style={styles.small}>Used in: {stop.usedIn.map((entry) => entry.title ?? "an entry").join(", ")}</Text>
      ) : null}
      {inDraft !== null ? (
        <View style={styles.actions}>
          <TextLink label={inDraft ? "Take out of the entry" : "Add to the entry"} onPress={props.onToggle} />
        </View>
      ) : sorting ? null : (
        <View style={styles.actions}>
          <TextLink
            label={stop.usedIn.length > 0 ? "Make another entry" : "Make an entry"}
            onPress={() => props.onMake({ place, newPeople: fresh.map(({ immichId, name }) => ({ immichId, name })) })}
            accessibilityLabel={`Make an entry from the ${what} of ${formatClock(stop.from)}`}
          />
          {/* Of one by itself there is nothing to pick. */}
          <TextLink
            label={`Remove ${what}`}
            quiet
            onPress={() => (stop.photos.length === 1 ? remove.mutate({ photos: stop.photos, off: true }) : setSorting(true))}
            disabled={remove.isPending}
            accessibilityLabel={`Remove the ${what} of ${formatClock(stop.from)} from this day`}
          />
          {remove.error ? <Text style={styles.problem}>{remove.error.message}</Text> : null}
        </View>
      )}
    </View>
  );
}

const NAMES: Record<PhotoKind, [one: string, many: string]> = { photo: ["photo", "photos"], video: ["video", "videos"], screenshot: ["screenshot", "screenshots"] };

/** "photos", "video", "screenshots". Several sorts together are photos. */
function whatTheyAre(photos: readonly PhotoRef[]): string {
  const kinds = new Set(photos.map(({ kind }) => kind));
  const [one, many] = NAMES[kinds.size === 1 ? (photos[0]?.kind ?? "photo") : "photo"] ?? NAMES.photo;
  return photos.length === 1 ? one : many;
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    card: {
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderWidth: 1,
      borderRadius: 16,
      padding: space.lg,
      gap: space.xs,
    },
    cardPicked: { borderColor: theme.accent, borderWidth: 1.5 },
    row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space.md },
    time: { color: theme.muted, fontSize: 13, fontWeight: "600" },
    where: { color: theme.text, fontSize: 16, fontWeight: "600", lineHeight: 23 },
    text: { color: theme.text, fontSize: 15, lineHeight: 22 },
    small: { color: theme.muted, fontSize: 13, lineHeight: 18, marginTop: space.xs },
    problem: { color: theme.danger, fontSize: 14, lineHeight: 20 },
    question: { backgroundColor: theme.background, borderRadius: 12, padding: space.md, gap: space.sm, marginTop: space.sm },
    questionText: { color: theme.text, fontSize: 15, lineHeight: 21 },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
    apart: { marginTop: space.sm },
    actions: { flexDirection: "row", alignItems: "center", gap: space.xl, marginTop: space.sm, flexWrap: "wrap" },
  });
}
