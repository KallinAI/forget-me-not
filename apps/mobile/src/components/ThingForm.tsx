import {
  type DishData,
  type PersonData,
  PLACE_CATEGORIES,
  type PlaceData,
  type ThingChange,
  type ThingDTO,
  type ThingKind,
  type ThingPageDTO,
  type ThingSays,
  WORK_MEDIA,
  type WorkMedium,
} from "@forget-me-not/schema";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { BigButton } from "@/capture/ui";
import { ApiError, api, isGone } from "@/lib/api";
import { type DraftThing, norm } from "@/lib/draftThing";
import { formatBirthday, PLACE_WORDS, readBirthday, WORK_MEDIUM_WORDS } from "@/lib/format";
import { refreshLog } from "@/lib/refresh";
import { space, type Theme, useTheme } from "@/lib/theme";
import type { MakeRoom } from "@/lib/useBringUp";
import { useIsChanged } from "@/lib/useIsChanged";
import { SameName } from "./SameName";
import { ThingPicker } from "./ThingPicker";
import { Chip, Field, TextLink } from "./ui";
import { NotSaved, WayOut } from "./WayOut";

/** "Jo, Granny" as two names. */
const several = (text: string) =>
  text
    .split(",")
    .map((one) => one.trim())
    .filter(Boolean);

type Facts = Record<string, unknown>;

/** What is typed as a line of text and kept as something else: a date, a number, a list of names. */
function asTyped({ birthday, year, creators, ...rest }: Facts): Facts {
  return {
    ...rest,
    birthday: typeof birthday === "string" ? formatBirthday(birthday) : "",
    year: year === undefined ? "" : String(year),
    creators: Array.isArray(creators) ? creators.join(", ") : "",
  };
}

/** Only what says something: no empty text, no empty list, and nothing that is merely "no". */
const filledIn = (data: Facts): Facts =>
  Object.fromEntries(
    Object.entries(data)
      .map(([key, value]) => [key, typeof value === "string" ? value.trim() : value] as const)
      .filter(([, value]) => value !== undefined && value !== "" && value !== false && !(Array.isArray(value) && value.length === 0)),
  );

interface Typed {
  name: string;
  aliases: string;
  tagged: string;
  facts: Facts;
}

/** What is typed, the way it is kept. */
function asKept(kind: ThingKind, { name, aliases, tagged, facts }: Typed): ThingSays {
  const year = String(facts.year).trim();
  return {
    name: name.trim(),
    aliases: several(aliases),
    tags: several(tagged).map((tag) => tag.replace(/^#/, "")).filter(Boolean),
    data: {
      ...filledIn({ ...facts, birthday: readBirthday(String(facts.birthday)) ?? undefined, year: year ? Number(year) : undefined, creators: several(String(facts.creators)) }),
      // Said outright, since what is left out stays as it was.
      ...(kind === "person" ? { public: facts.public === true } : {}),
    },
  };
}

/** What is wrong with what was typed, found before anything is sent. */
function whatIsWrong({ birthday, year }: Facts): string | null {
  if (String(birthday).trim() && !readBirthday(String(birthday))) return "Write the birthday like March 14, or March 14, 1950.";
  if (!/^\d{0,4}$/.test(String(year).trim())) return "Write the year as a number, like 1994.";
  return null;
}

/** Who may be the same person: some part of the name begins like one of theirs, as in Wendy and Wendeline. */
function isLike(name: string, { name: other, aliases }: ThingDTO): boolean {
  const beginnings = (one: string) => norm(one).split(/\s+/).map((part) => part.slice(0, 3));
  return [other, ...aliases].flatMap(beginnings).some((theirs) => beginnings(name).some((mine) => theirs.startsWith(mine) || mine.startsWith(theirs)));
}

/** What is known about a person, place, dish or work, to put right by hand. */
export function ThingForm(props: {
  page: ThingPageDTO;
  onSaved: () => void;
  onCancel: () => void;
  onDeleted: () => void;
  /** They are somebody else in the log, whose page has everything about both now. */
  onSame: (id: string) => void;
  onGrow: MakeRoom;
}) {
  const { thing, tags } = props.page;
  const isPerson = thing.kind === "person";
  const theme = useTheme();
  const styles = makeStyles(theme);
  const client = useQueryClient();
  const [typed, setTyped] = useState<Typed>(() => ({ name: thing.name, aliases: thing.aliases.join(", "), tagged: tags.join(", "), facts: asTyped(thing.data) }));
  // What came to be known by the time this is saved stays, and that goes by what it said here.
  const [opened] = useState(() => asKept(thing.kind, typed));
  const isChanged = useIsChanged(typed);
  /** What stands in place of the buttons: a question, or whom to pick. */
  const [asking, setAsking] = useState<"cancel" | "delete" | "who" | { same: DraftThing } | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const things = useQuery({ queryKey: ["things"], queryFn: api.things, enabled: isPerson });
  const change = (more: Partial<Typed>) => {
    setWrong(null);
    setTyped({ ...typed, ...more });
  };

  const save = useMutation({
    mutationFn: async ({ change: yours, same }: { change: ThingChange; same?: string }) => {
      if (!same) return api.changeThing(thing.id, yours);
      try {
        return await api.isSamePerson(thing.id, { id: same, ...(isChanged ? { change: { ...yours, opened } } : {}) });
      } catch (error) {
        // An earlier try got through, and only its answer was lost.
        if (isGone(error)) return api.thing(same);
        throw error;
      }
    },
    onSuccess: (page) => {
      client.setQueryData(["thing", page.thing.id], page);
      if (page.thing.id === thing.id) props.onSaved();
      else props.onSame(page.thing.id);
      forget(page.thing.id);
    },
    onError: () => setAsking(null),
  });
  const remove = useMutation({
    mutationFn: async () => {
      try {
        await api.deleteThing(thing.id);
      } catch (error) {
        if (!isGone(error)) throw error;
      }
    },
    onSuccess: () => {
      props.onDeleted();
      forget(null);
    },
    onError: () => setAsking(null),
  });
  /** Nothing is to ask for somebody who is not there any more. */
  function forget(now: string | null) {
    if (now !== thing.id) client.removeQueries({ queryKey: ["thing", thing.id] });
    void refreshLog(client);
  }
  const busy = save.isPending || remove.isPending;

  function send(more: { allowSameName?: true; same?: string } = {}) {
    const problem = whatIsWrong(typed.facts);
    setWrong(problem);
    if (problem) return setAsking(null);
    const { same, ...said } = more;
    remove.reset();
    save.mutate({ change: { ...asKept(thing.kind, typed), opened, ...said }, same });
  }

  const taken = save.error instanceof ApiError ? save.error.sameName : undefined;
  const problem = wrong ?? (taken && isPerson ? null : save.error?.message) ?? remove.error?.message;
  const them = isPerson ? "them" : "it";
  return (
    <View style={styles.card}>
      <Field label="Name" value={typed.name} onChangeText={(name) => change({ name })} maxLength={200} wraps />
      <Field label="Also called, with commas between" value={typed.aliases} onChangeText={(aliases) => change({ aliases })} maxLength={1000} />
      <KindFacts kind={thing.kind} facts={typed.facts} put={(more) => change({ facts: { ...typed.facts, ...more } })} styles={styles} />
      <Field label="Tags, with commas between" value={typed.tagged} onChangeText={(tagged) => change({ tagged })} autoCapitalize="none" maxLength={1000} />
      {problem ? <Text style={styles.problem}>{problem}</Text> : null}
      {asking === "cancel" ? (
        <NotSaved what="What you changed" onThrowAway={props.onCancel} onKeep={() => setAsking(null)} onGrow={props.onGrow} />
      ) : asking === "delete" ? (
        <View style={styles.question}>
          <Text style={styles.body}>
            Delete {thing.name}? What is known about {them} here goes too.
          </Text>
          <View style={styles.actions}>
            <TextLink label={`Yes, delete ${them}`} danger onPress={() => remove.mutate()} disabled={busy} />
            <WayOut label={`Keep ${them}`} onPress={() => setAsking(null)} disabled={busy} keeps={isChanged} />
          </View>
        </View>
      ) : asking === "who" ? (
        <ThingPicker
          prompt={`Who else is ${thing.name}?`}
          kinds={["person"]}
          things={things.data ?? []}
          fits={(other) => isLike(thing.name, other)}
          taken={new Set([thing.id])}
          takenNote="This page is about them"
          onlyThere
          onPick={(same) => setAsking({ same })}
          onCancel={() => setAsking(null)}
          keeps={isChanged}
          onGrow={props.onGrow}
        />
      ) : asking ? (
        <View style={styles.question}>
          <Text style={styles.body}>
            Are {thing.name} and {asking.same.name} the same person? {ONE_PAGE}
          </Text>
          <View style={styles.actions}>
            <TextLink label="Yes, the same person" onPress={() => send({ same: asking.same.id })} disabled={busy} />
            <WayOut label="No" onPress={() => setAsking(null)} disabled={busy} keeps={isChanged} />
          </View>
        </View>
      ) : (
        <>
          {taken && isPerson ? (
            <View style={styles.group}>
              {taken.map((item) => (
                <SameName key={item.id} item={item} onExisting={({ id }) => send({ same: id })} onNew={() => send({ allowSameName: true })} />
              ))}
              <Text style={styles.note}>{ONE_PAGE}</Text>
            </View>
          ) : null}
          <View style={styles.actions}>
            <View style={styles.grow}>
              <BigButton label="Save" onPress={() => send()} busy={save.isPending} disabled={busy || typed.name.trim() === ""} />
            </View>
            {taken && !isPerson ? <TextLink label="Save it anyway" onPress={() => send({ allowSameName: true })} disabled={busy} /> : null}
            <WayOut label="Cancel" onPress={props.onCancel} disabled={busy} loses={isChanged} onAsk={() => setAsking("cancel")} saving={save.isPending && !save.variables.same} />
          </View>
          <View style={styles.actions}>
            {things.data ? <TextLink label="The same person as…" onPress={() => setAsking("who")} disabled={busy} accessibilityLabel={`Say who else in your log is the same person as ${thing.name}`} /> : null}
            <TextLink label="Delete" danger onPress={() => setAsking("delete")} disabled={busy} accessibilityLabel={`Delete ${thing.name}`} />
          </View>
        </>
      )}
    </View>
  );
}

const ONE_PAGE = "If they are, everything about both goes on one page, and cannot be taken apart again.";

/** The facts that are kept for each kind. */
function KindFacts({ kind, facts, put, styles }: { kind: ThingDTO["kind"]; facts: Facts; put: (more: Facts) => void; styles: ReturnType<typeof makeStyles> }) {
  if (kind === "person") {
    const { relationship = "", birthday = "", notes = "", public: isFamous = false } = facts as PersonData;
    return (
      <>
        <Field
          label={isFamous ? "What they are known for" : "Who they are to you"}
          value={relationship}
          onChangeText={(text) => put({ relationship: text })}
          placeholder={isFamous ? "Author, singer, player" : "Friend, sister, neighbor"}
          maxLength={200}
        />
        <View style={styles.chips}>
          <Chip label="Famous, and not someone you know" selected={isFamous} onPress={() => put({ public: !isFamous })} />
        </View>
        <Field label="Birthday" value={birthday} onChangeText={(text) => put({ birthday: text })} placeholder="March 14, or March 14, 1950" maxLength={40} />
        <Field label="Notes" value={notes} onChangeText={(text) => put({ notes: text })} grow minHeight={72} maxLength={10_000} />
      </>
    );
  }
  if (kind === "place") {
    const { category, city = "", region = "", country = "", address = "", routine = false } = facts as PlaceData;
    return (
      <>
        <View style={styles.group}>
          <Text style={styles.label}>What it is</Text>
          <View style={styles.chips}>
            {PLACE_CATEGORIES.map((one) => (
              <Chip key={one} label={PLACE_WORDS[one]} selected={category === one} onPress={() => put({ category: category === one ? undefined : one })} />
            ))}
          </View>
        </View>
        <Field label="City or town" value={city} onChangeText={(text) => put({ city: text })} maxLength={100} />
        <Field label="State or region" value={region} onChangeText={(text) => put({ region: text })} maxLength={100} />
        <Field label="Country" value={country} onChangeText={(text) => put({ country: text })} maxLength={100} />
        <Field label="Address" value={address} onChangeText={(text) => put({ address: text })} maxLength={300} />
        <View style={styles.chips}>
          <Chip label="Part of your routine, like home or work" selected={routine} onPress={() => put({ routine: !routine })} />
        </View>
      </>
    );
  }
  if (kind === "work") {
    const { medium, creators = "", year = "" } = facts as { medium?: WorkMedium; creators?: string; year?: string };
    return (
      <>
        <View style={styles.group}>
          <Text style={styles.label}>What it is</Text>
          <View style={styles.chips}>
            {WORK_MEDIA.map((one) => (
              <Chip key={one} label={WORK_MEDIUM_WORDS[one]} selected={medium === one} onPress={() => put({ medium: one })} />
            ))}
          </View>
        </View>
        <Field label="Who made it, with commas between" value={creators} onChangeText={(text) => put({ creators: text })} placeholder="The author, director or band" maxLength={500} />
        <Field label="Year" value={year} onChangeText={(text) => put({ year: text })} keyboardType="number-pad" maxLength={4} />
      </>
    );
  }
  const { cuisine = "" } = facts as DishData;
  return <Field label="Cuisine" value={cuisine} onChangeText={(text) => put({ cuisine: text })} placeholder="Japanese, barbecue" maxLength={100} />;
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    card: { backgroundColor: theme.surface, borderColor: theme.accent, borderWidth: 1.5, borderRadius: 16, padding: space.lg, gap: space.md },
    group: { gap: space.xs },
    label: { color: theme.muted, fontSize: 13, fontWeight: "600" },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
    note: { color: theme.muted, fontSize: 13, lineHeight: 18 },
    problem: { color: theme.danger, fontSize: 15, lineHeight: 21 },
    question: { backgroundColor: theme.background, borderColor: theme.border, borderWidth: 1, borderRadius: 12, padding: space.md, gap: space.sm },
    body: { color: theme.text, fontSize: 15, lineHeight: 21 },
    actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.lg },
    grow: { flex: 1, minWidth: 120 },
  });
}
