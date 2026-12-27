import { Link } from "expo-router";
import { StyleSheet, Text } from "react-native";
import { type ListChange, namesOf } from "@/lib/lists";
import { type Theme, useTheme } from "@/lib/theme";

/** More than this many things on a new list are counted: the list itself is one tap away. */
const NAMED = 3;

/** What a note did to a list, in a sentence that leads there: "“Milk” and “Eggs” are on Shopping list." Or what was there already, which may be the list. */
export function OnList({ change: { list, made, tag, items, already } }: { change: ListChange }) {
  const theme = useTheme();
  const styles = makeStyles(theme);
  if (already === "gone") {
    // The list may be gone too, so there is no way there.
    return (
      <Text style={styles.text}>
        {made ? `You had a list called ${list.name}.` : `${namesOf(items)} ${items.length === 1 ? "was" : "were"} on ${list.name}.`}
      </Text>
    );
  }
  const itself = (
    <Link href={{ pathname: "/list/[id]", params: { id: list.id } }} style={styles.link}>
      {list.name}
    </Link>
  );
  if (made && already) return <Text style={styles.text}>You have a list called {itself} already.</Text>;
  return made ? (
    <Text style={styles.text}>
      You have a new list, {itself}
      {tag !== null ? `. Everything tagged #${tag} is on it.` : items.length === 0 ? "." : `, with ${items.length > NAMED ? `${items.length} things` : namesOf(items)} on it.`}
    </Text>
  ) : (
    <Text style={styles.text}>
      {namesOf(items)} {items.length === 1 ? "is" : "are"} on {itself}
      {already === "there" ? " already." : already === "done" ? " already, ticked off." : "."}
    </Text>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    text: { color: theme.text, fontSize: 15, lineHeight: 22, flexShrink: 1 },
    link: { color: theme.accent, fontWeight: "600" },
  });
}
