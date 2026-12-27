import { belongsOn, type ListPageDTO, type OnListDTO, type ThingPageDTO } from "@forget-me-not/schema";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Crypto from "expo-crypto";
import { Link } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { ranksByAsking } from "@/lib/lists";
import { type Moved, moveItem, putBack } from "@/lib/moving";
import { space, type Theme, useTheme } from "@/lib/theme";
import { useEscape } from "@/lib/useEscape";
import { ListChips } from "./ListChips";
import { MovedTo } from "./MovedTo";
import { Placing } from "./Placing";
import { TextLink } from "./ui";
import { WayOut } from "./WayOut";

/** The lists something is on, each a way there, moving it from one of them to another, and putting it on one more. */
export function OnLists({ page: { thing, lists: on } }: { page: ThingPageDTO }) {
  const theme = useTheme();
  const styles = makeStyles(theme);
  const client = useQueryClient();
  /** What a list is being picked for: to put it on that as well, or to move it there from this one. */
  const [picking, setPicking] = useState<"add" | OnListDTO | null>(null);
  const [moved, setMoved] = useState<Moved | null>(null);
  /** The ranked list it was just put on, to find its place there. */
  const [placing, setPlacing] = useState<{ list: ListPageDTO; item: string } | null>(null);
  useEscape(placing ? true : undefined, () => setPlacing(null));
  const lists = useQuery({ queryKey: ["log", "lists"], queryFn: api.lists, enabled: picking !== null });

  const add = useMutation({
    mutationFn: ({ list, item }: { list: string; item: string }) => api.addToList(list, item, { thingId: thing.id }),
    onSuccess: (page: ListPageDTO, { item }) => {
      if (ranksByAsking(page) && page.items.length > 1) setPlacing({ list: page, item });
      client.setQueryData(["log", "list", page.id], page);
      for (const key of ["log", "thing"]) void client.invalidateQueries({ queryKey: [key] });
      setPicking(null);
    },
  });
  const move = useMutation({
    mutationFn: async ({ from, to }: { from: OnListDTO; to: string }) => {
      // The whole list says what is known of it there, and where it is, to put it back like that.
      const list = await api.list(from.id);
      const item = list.items.find(({ id }) => id === from.itemId);
      return item ? (await moveItem(client, list, item, to)).moved : null;
    },
    onSuccess: (its) => {
      setMoved(its);
      setPlacing(null);
      setPicking(null);
      refresh();
    },
  });
  const undo = useMutation({
    mutationFn: (its: Moved) => putBack(client, its),
    onSuccess: () => {
      setMoved(null);
      refresh();
    },
  });
  function refresh() {
    for (const key of ["log", "thing", "day"]) void client.invalidateQueries({ queryKey: [key] });
  }
  function pick(what: typeof picking) {
    add.reset();
    move.reset();
    setPicking(what);
  }

  const from = picking === "add" ? null : picking;
  const others = (lists.data ?? []).filter((list) => list.tag === null && (from ? list.id !== from.id : !on.some(({ id }) => id === list.id)));
  const none = from ? "You have no other list." : on.length > 0 ? "It is on every list you have." : "You have no lists yet.";
  const busy = add.isPending || move.isPending;
  const problem = lists.error ?? add.error ?? move.error;

  return (
    <View style={styles.block}>
      <View style={styles.lists}>
        {on.map((list) => (
          <View key={list.id} style={styles.on}>
            <Link href={{ pathname: "/list/[id]", params: { id: list.id } }} asChild>
              <Pressable style={styles.way} accessibilityRole="link" accessibilityLabel={`Open the list ${list.name}`}>
                <Text style={styles.chip}>
                  {list.rank === null ? "On" : list.provisional ? `About number ${list.rank} on` : `Number ${list.rank} on`} “{list.name}”{list.ticksOff && list.done ? `, done ${formatDate(list.done)}` : ""}
                </Text>
              </Pressable>
            </Link>
            {picking ? null : <TextLink label="Move" onPress={() => pick(list)} accessibilityLabel={`Move ${thing.name} from ${list.name} to another list`} />}
          </View>
        ))}
        {picking ? null : <TextLink label={on.length > 0 ? "Add to another list" : "Add to a list"} onPress={() => pick("add")} />}
      </View>
      {/* Until the page has it too, the list it was on is still up there. */}
      {moved && !on.some(({ id }) => id === moved.from.id) ? <MovedTo moved={moved} busy={undo.isPending} problem={undo.variables === moved ? (undo.error?.message ?? null) : null} onUndo={() => undo.mutate(moved)} /> : null}
      {picking ? (
        <View style={styles.card}>
          <View style={styles.head}>
            <Text style={styles.muted}>{lists.data && others.length === 0 ? none : from ? `Move it from “${from.name}” to which list?` : "Put it on which list?"}</Text>
            <WayOut label="Cancel" onPress={() => pick(null)} />
          </View>
          <View style={styles.chips}>
            <ListChips
              lists={others}
              fits={(list) => belongsOn(list.suggests, thing)}
              says={(name) => (from ? `Move ${thing.name} to the list ${name}` : `Put it on ${name}`)}
              onPick={({ id }) => (busy ? undefined : from ? move.mutate({ from, to: id }) : add.mutate({ list: id, item: Crypto.randomUUID() }))}
            />
            {lists.data ? (
              <Link href="/lists" asChild>
                <Pressable hitSlop={8} accessibilityRole="link">
                  <Text style={styles.link}>Make a list ›</Text>
                </Pressable>
              </Link>
            ) : null}
          </View>
          {problem ? <Text style={styles.problem}>{problem.message}</Text> : null}
        </View>
      ) : null}
      {placing ? <Placing key={placing.item} list={placing.list} thing={thing} itemId={placing.item} start="found" instead="undo" onClose={() => setPlacing(null)} /> : null}
    </View>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    block: { gap: space.sm },
    chips: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.sm },
    lists: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: space.lg, rowGap: space.sm },
    on: { flexDirection: "row", alignItems: "center", gap: space.sm, maxWidth: "100%" },
    way: { flexShrink: 1 },
    chip: { backgroundColor: theme.chip, color: theme.text, fontSize: 14, paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: 999, overflow: "hidden" },
    card: { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1, borderRadius: 16, padding: space.lg, gap: space.sm },
    head: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: space.md },
    muted: { color: theme.muted, fontSize: 14, lineHeight: 20, flexShrink: 1 },
    link: { color: theme.accent, fontSize: 15, fontWeight: "600" },
    problem: { color: theme.danger, fontSize: 15, lineHeight: 21 },
  });
}
