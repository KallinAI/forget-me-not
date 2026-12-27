import { catalogPage, type LookupHit, nextBirthday, type PersonData, type PlaceData, type ThingDTO, type ThingKind, type ThingPageDTO, UNKNOWN_DATE, type WorkData } from "@forget-me-not/schema";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { type ComponentRef, useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Cover } from "@/components/Cover";
import { EntryCard } from "@/components/EntryCard";
import { NamedOnLists } from "@/components/NamedOnLists";
import { OnLists } from "@/components/OnLists";
import { ShowMore } from "@/components/ShowMore";
import { ThingForm } from "@/components/ThingForm";
import { ThingRows } from "@/components/ThingRow";
import { TextLink } from "@/components/ui";
import { WayOut } from "@/components/WayOut";
import { LOOKUPS, useLookupMedia, WorkLookup, workOf } from "@/components/WorkLookup";
import { api, isGone } from "@/lib/api";
import { formatBirthday, formatDate, howMentioned, inDays, lastTime, PLACE_WORDS, plural, WORK_MEDIUM_WORDS } from "@/lib/format";
import { asHeading, heading, MAX_WIDTH, space, type Theme, useTheme } from "@/lib/theme";
import { useEndOfPage } from "@/lib/useBarBelow";
import { type MakeRoom, useBoxInSight, useBringUp } from "@/lib/useBringUp";
import { useHasBack } from "@/lib/useHasBack";
import { useToday } from "@/lib/useToday";

const KIND_LABELS: Record<ThingKind, string> = { person: "Person", place: "Place", dish: "Dish", work: "Book, film or show" };

/** How often something happened, in words that fit each kind. */
const TIMES: Record<ThingKind, (count: number) => string> = {
  person: (count) => `Seen in person ${plural(count, "time", "times")}`,
  place: (count) => plural(count, "visit", "visits"),
  dish: (count) => `Had ${plural(count, "time", "times")}`,
  work: (count) => plural(count, "time", "times"),
};

/** So many days ahead a birthday is said to be coming. */
const SOON = 30;

/** "Birthday Mar 14, 1937 · turns 90 in 6 days". */
function birthdayFact(birthday: string, now: string): string {
  const next = nextBirthday(birthday, now);
  const soon = next && next.away <= SOON ? ` · ${next.turns === null ? "" : `turns ${next.turns} `}${inDays(next.away)}` : "";
  return `Birthday ${formatBirthday(birthday)}${soon}`;
}

/** The few facts kept about a thing, as short lines. */
function facts(thing: ThingDTO, now: string): string[] {
  const lines: (string | null | undefined)[] = [];
  if (thing.aliases.length > 0) lines.push(`Also called ${thing.aliases.join(", ")}`);
  if (thing.kind === "person") {
    const data = thing.data as PersonData;
    lines.push(data.relationship, data.birthday ? birthdayFact(data.birthday, now) : null, data.notes);
  } else if (thing.kind === "place") {
    const data = thing.data as PlaceData;
    lines.push(data.category ? PLACE_WORDS[data.category] : null, [data.city, data.region, data.country].filter(Boolean).join(", "), data.address);
  } else if (thing.kind === "work") {
    const data = thing.data as WorkData;
    lines.push([WORK_MEDIUM_WORDS[data.medium], data.year].filter(Boolean).join(", "), data.creators?.join(", "));
  } else {
    lines.push((thing.data as { cuisine?: string }).cuisine);
  }
  return lines.filter((line): line is string => Boolean(line));
}

/** A person, place, dish or work: when it last came up, and everything logged about it. */
export default function ThingScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const id = typeof params.id === "string" ? params.id : "";
  const theme = useTheme();
  const styles = makeStyles(theme);
  const end = useEndOfPage();
  const router = useRouter();
  const hasBack = useHasBack();
  const headerHeight = useHeaderHeight();
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const bringUp = useBringUp(scroller);
  const typing = useBoxInSight(scroller);
  const page = useQuery({ queryKey: ["thing", id], queryFn: () => api.thing(id), enabled: id !== "" });

  return (
    // On a phone the keyboard would otherwise cover the box being typed in.
    <KeyboardAvoidingView style={styles.screen} behavior="padding" keyboardVerticalOffset={headerHeight}>
      <ScrollView
        ref={scroller}
        {...typing}
        style={styles.screen}
        contentContainerStyle={[styles.content, end]}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={page.isRefetching && !page.isPending} onRefresh={() => void page.refetch()} tintColor={theme.muted} />
        }
      >
        <Stack.Screen options={{ title: page.data?.thing.name ?? (isGone(page.error) ? "No such page" : "") }} />
        {/* Opened straight from its address there is no back arrow, so offer a way to the start. */}
        {hasBack ? null : <TextLink label="Start page" onPress={() => router.replace("/")} />}
        {page.isPending ? <ActivityIndicator color={theme.muted} style={styles.spinner} /> : null}
        {page.error ? (
          <View style={styles.card}>
            <Text style={styles.problem}>{page.error.message}</Text>
            {isGone(page.error) ? null : <TextLink label="Try again" onPress={() => void page.refetch()} />}
          </View>
        ) : null}
        {/* Another one starts afresh, with nothing typed or open from the one before. */}
        {page.data ? (
          <Thing
            key={page.data.thing.id}
            page={page.data}
            theme={theme}
            onGrow={bringUp}
            onDeleted={() => (hasBack ? router.back() : router.replace("/log"))}
            onSame={(other) => router.replace({ pathname: "/thing/[id]", params: { id: other } })}
          />
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Thing({ page, theme, ...form }: { page: ThingPageDTO; theme: Theme; onGrow: MakeRoom; onDeleted: () => void; onSame: (id: string) => void }) {
  const styles = makeStyles(theme);
  const { thing, last, tags, mentioned } = page;
  const work = thing.kind === "work" ? (thing.data as WorkData) : null;
  const isFamous = thing.kind === "person" && (thing.data as PersonData).public === true;
  const label = lastTime({ kind: thing.kind, medium: work?.medium ?? null });
  const cover = work?.cover;
  const [changing, setChanging] = useState(false);
  const now = useToday();

  if (changing) return <ThingForm page={page} onSaved={() => setChanging(false)} onCancel={() => setChanging(false)} {...form} />;
  return (
    <>
      <View style={styles.head}>
        {cover ? <Cover cover={cover} width={104} label={`Cover of ${thing.name}`} /> : null}
        <View style={styles.top}>
          <Text style={styles.kind}>{isFamous ? "Someone famous" : KIND_LABELS[thing.kind]}</Text>
          <Text style={styles.name}>{thing.name}</Text>
          {thing.place ? (
            <Link href={{ pathname: "/thing/[id]", params: { id: thing.place.id } }} asChild>
              <Pressable accessibilityRole="link">
                <Text style={styles.link}>at {thing.place.name}</Text>
              </Pressable>
            </Link>
          ) : null}
          {facts(thing, now).map((line) => (
            <Text key={line} style={styles.muted}>
              {line}
            </Text>
          ))}
          {tags.length > 0 ? (
            <View style={styles.tags}>
              {tags.map((tag) => (
                <Link key={tag} href={{ pathname: "/tag/[name]", params: { name: tag } }} asChild>
                  <Pressable accessibilityRole="link" accessibilityLabel={`Everything with the tag ${tag}`}>
                    <Text style={styles.tag}>#{tag}</Text>
                  </Pressable>
                </Link>
              ))}
            </View>
          ) : null}
          <TextLink label="Change" onPress={() => setChanging(true)} accessibilityLabel={`Change what is known about ${thing.name}`} />
        </View>
      </View>
      {thing.kind === "work" ? <InCatalog page={page} theme={theme} /> : null}
      <OnLists page={page} />

      <View style={styles.card}>
        {/* Nobody expects to have met an author. */}
        {isFamous && page.times === 0 ? null : (
          <>
            <Text style={styles.label}>{label}</Text>
            {last ? (
              <>
                <Text style={styles.lastDate}>{formatDate(last.date)}</Text>
                {last.title ? <Text style={styles.body}>{last.title}</Text> : null}
                <Text style={styles.muted}>{TIMES[thing.kind](page.times)}</Text>
              </>
            ) : page.times > 0 ? (
              <>
                <Text style={styles.lastDate}>{formatDate(UNKNOWN_DATE)}</Text>
                <Text style={styles.muted}>{TIMES[thing.kind](page.times)}. If you remember the year, put it in the entry below.</Text>
              </>
            ) : (
              <Text style={styles.body}>Your log doesn't say when.</Text>
            )}
          </>
        )}
        {mentioned && mentioned.times > 0 ? <Text style={styles.muted}>{howMentioned(mentioned)}</Text> : isFamous && page.times === 0 ? <Text style={styles.muted}>No entry mentions them.</Text> : null}
      </View>

      <NamedOnLists named={page.named} />

      {page.dishes.length > 0 ? (
        <View style={styles.section}>
          <Text {...asHeading} style={styles.heading}>Dishes here</Text>
          <ThingRows things={page.dishes} showPlace={false} />
        </View>
      ) : null}

      <InLog page={page} theme={theme} />
    </>
  );
}

/** Every entry about it, the newest first. Of many the last ones come with the page, and the ones before them when you ask for more. */
function InLog({ page: { thing, entries: last, more }, theme }: { page: ThingPageDTO; theme: Theme }) {
  const styles = makeStyles(theme);
  const [asked, setAsked] = useState(false);
  const before = useInfiniteQuery({
    queryKey: ["log", "about", thing.id],
    queryFn: ({ pageParam }) => api.log({ thing: thing.id, offset: pageParam }),
    initialPageParam: last.length,
    getNextPageParam: ({ more: isMore }, pages) => (isMore ? pages.reduce((count, { entries }) => count + entries.length, last.length) : undefined),
    enabled: asked,
  });
  // Once there are no more than came with the page, what was asked for earlier is out of date.
  const others = (more && before.data?.pages.flatMap(({ entries }) => entries)) || [];
  // An entry saved between two pages moves the rest down by one, and would show up twice.
  const entries = [...new Map([...last, ...others].map((entry) => [entry.id, entry])).values()];
  const isLoading = before.isLoading || before.isFetchingNextPage;

  return (
    <View style={styles.section}>
      <Text {...asHeading} style={styles.heading}>In your log</Text>
      {entries.length === 0 ? <Text style={styles.muted}>Nothing yet.</Text> : null}
      {entries.map((entry) => (
        <EntryCard key={entry.id} entry={entry} />
      ))}
      {more && (before.data === undefined || before.hasNextPage) ? (
        <View style={styles.more}>
          {before.error && !isLoading ? <Text style={styles.problem}>{before.error.message}</Text> : null}
          <ShowMore isLoading={isLoading} onPress={() => (asked ? void before.fetchNextPage() : setAsked(true))} />
        </View>
      ) : null}
    </View>
  );
}

/** Which book or show it is in a public catalog: a link there, or a way to look it up. */
function InCatalog({ page: { thing, catalog }, theme }: { page: ThingPageDTO; theme: Theme }) {
  const styles = makeStyles(theme);
  const client = useQueryClient();
  const { medium } = thing.data as WorkData;
  const canLookUp = useLookupMedia().includes(medium);
  const [open, setOpen] = useState(false);
  const [words, setWords] = useState(thing.name);
  const [asked, setAsked] = useState(thing.name);

  const change = useMutation({
    mutationFn: (hit: LookupHit | null) => api.setCatalog(thing.id, hit && workOf(hit)),
    onSuccess: (changed) => {
      client.setQueryData(["thing", thing.id], changed);
      for (const key of ["log", "things", "lookup"]) void client.invalidateQueries({ queryKey: [key] });
      setOpen(false);
    },
  });

  const there = catalog ? catalogPage(catalog) : null;
  if (!there && !canLookUp) return null;
  const ask = () => {
    if (words.trim()) setAsked(words.trim());
  };

  return (
    <View style={open ? styles.card : styles.links}>
      {there ? (
        <Pressable onPress={() => void Linking.openURL(there.url)} accessibilityRole="link" accessibilityLabel={`${thing.name} on ${there.name}`} hitSlop={8}>
          <Text style={styles.link}>On {there.name} ↗</Text>
        </Pressable>
      ) : null}
      {canLookUp && !open ? (
        <TextLink label={catalog ? "Not the right one?" : `Look it up for its ${LOOKUPS[medium]?.brings}`} onPress={() => setOpen(true)} />
      ) : null}
      {open ? (
        <>
          <View style={styles.searchRow}>
            <TextInput
              style={styles.search}
              value={words}
              onChangeText={setWords}
              onSubmitEditing={ask}
              returnKeyType="search"
              accessibilityLabel="Title to look up"
              placeholder="Title"
              placeholderTextColor={theme.muted}
              autoCorrect={false}
            />
            <TextLink label="Look" onPress={ask} />
          </View>
          <WorkLookup words={asked} medium={medium} onPick={(hit) => change.mutate(hit)} busy={change.isPending} />
          {change.error ? <Text style={styles.problem}>{change.error.message}</Text> : null}
          <View style={styles.links}>
            {catalog ? <TextLink label="It is none of these" onPress={() => change.mutate(null)} disabled={change.isPending} accessibilityLabel={`It is none of these. Take its ${LOOKUPS[medium]?.brings} off again.`} /> : null}
            <WayOut label="Close" onPress={() => setOpen(false)} disabled={change.isPending} />
          </View>
        </>
      ) : null}
    </View>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.background },
    content: { width: "100%", maxWidth: MAX_WIDTH, alignSelf: "center", padding: space.lg, gap: space.lg },
    spinner: { marginVertical: space.xl },
    head: { flexDirection: "row", gap: space.lg, alignItems: "flex-start" },
    top: { flex: 1, gap: space.xs },
    tags: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
    tag: { color: theme.muted, fontSize: 14, lineHeight: 20 },
    links: { flexDirection: "row", flexWrap: "wrap", gap: space.lg },
    searchRow: { flexDirection: "row", alignItems: "center", gap: space.md, paddingTop: space.xs },
    search: {
      flex: 1,
      borderWidth: 1,
      borderColor: theme.border,
      backgroundColor: theme.background,
      color: theme.text,
      borderRadius: 12,
      paddingHorizontal: space.md,
      paddingVertical: space.sm + 2,
      fontSize: 16,
    },
    kind: { color: theme.muted, fontSize: 13, fontWeight: "600" },
    name: { ...heading, color: theme.text, fontSize: 30, lineHeight: 38 },
    muted: { color: theme.muted, fontSize: 15, lineHeight: 21 },
    link: { color: theme.accent, fontSize: 15, fontWeight: "600" },
    card: {
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderWidth: 1,
      borderRadius: 16,
      padding: space.lg,
      gap: space.xs,
    },
    label: { color: theme.muted, fontSize: 13, fontWeight: "600" },
    lastDate: { color: theme.text, fontSize: 22, fontWeight: "700" },
    body: { color: theme.text, fontSize: 15, lineHeight: 22 },
    section: { gap: space.sm },
    more: { alignItems: "center", gap: space.sm, paddingVertical: space.md },
    heading: { ...heading, color: theme.text },
    problem: { color: theme.danger, fontSize: 15, lineHeight: 21 },
  });
}
