import { router, useIsFocused, usePreventRemove } from "expo-router";
import { type ComponentProps, type ComponentRef, useEffect, useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useUnsaved } from "@/lib/drafts";
import { space, type Theme, useTheme } from "@/lib/theme";
import { keepTheStep, useBackWithNoneUnder } from "@/lib/useBackEnds";
import type { MakeRoom } from "@/lib/useBringUp";
import { useEscape } from "@/lib/useEscape";
import { TextLink } from "./ui";

/**
 * The way out of what is open, like "Cancel" or "Close". Escape does the same in a browser, but not where that `loses`
 * something typed. Then logging out asks first, and where there is `onAsk`, so does pressing it and whatever else
 * leaves the page: Back, and the arrow at the top.
 */
export function WayOut({ loses = false, onAsk, mayLeave = false, keeps = false, saving = false, ...link }: ComponentProps<typeof TextLink> & {
  loses?: boolean;
  /** Shows `NotSaved`. */
  onAsk?: () => void;
  /** The page may be left all the same, since what is typed is there again when you come back. */
  mayLeave?: boolean;
  /** Leads back to something typed that is not saved, like "Keep it" where a form asks whether to delete. Then Back does the same. */
  keeps?: boolean;
  /** What is typed is on its way to the server. Whoever leaves now does so once it is there. Until then it may still go wrong, and then it is all here. */
  saving?: boolean;
}) {
  const press = loses && onAsk ? onAsk : link.onPress;
  const leaveWhenSaved = useLeavesWhenSaved(saving);
  useEscape(!loses && !link.disabled, link.onPress);
  useUnsaved(loses || keeps);
  useStays(saving || (!link.disabled && (keeps || (loses && onAsk !== undefined && !mayLeave))), saving ? leaveWhenSaved : press);
  return <TextLink {...link} onPress={press} />;
}

/** In place of the buttons of a form: "Cancel" stands right beside "Save", and would throw away what was typed. */
export function NotSaved({ what, onThrowAway, onKeep, onGrow }: {
  /** "What you wrote" */
  what: string;
  onThrowAway: () => void;
  onKeep: () => void;
  /** Left out where the page is only there in a browser. */
  onGrow?: MakeRoom | undefined;
}) {
  const styles = makeStyles(useTheme());
  const its = useRef<ComponentRef<typeof View>>(null);
  useUnsaved(true);
  const letGo = useStays(true, onKeep);
  /** Back asks wherever you are in a long form, and this is at its end. */
  function intoSight() {
    if (!its.current) return;
    if (onGrow) onGrow(its.current, "nearby");
    else (its.current as unknown as Partial<Element>).scrollIntoView?.({ block: "nearest" });
  }
  return (
    <View ref={its} style={styles.question} onLayout={intoSight}>
      <Text style={styles.text} accessibilityRole="alert">
        {what} is not saved.
      </Text>
      <View style={styles.answers}>
        <TextLink
          label="Throw it away"
          danger
          onPress={() => {
            letGo();
            onThrowAway();
          }}
        />
        <WayOut label="Go on with it" onPress={onKeep} />
      </View>
    </View>
  );
}

/** What it gives has the page left as soon as its form closes, which it does once it is saved. When that goes wrong, nothing is left. */
function useLeavesWhenSaved(saving: boolean): () => void {
  const isLeaving = useRef(false);
  useEffect(() => {
    if (!saving) isLeaving.current = false;
  }, [saving]);
  useEffect(
    () => () => {
      // The page holds until all of the form is gone.
      if (isLeaving.current) setTimeout(() => (router.canGoBack() ? router.back() : router.replace("/")));
    },
    [],
  );
  return () => {
    isLeaving.current = true;
  };
}

/** Has whatever would leave the page, while it shows, do `instead`. What it gives lets the page go after all. */
function useStays(stays: boolean, instead: () => void): () => void {
  useBackWithNoneUnder(stays, instead);
  return usePreventRemove(useIsFocused() && stays, ({ data }) => {
    // The browser's Back or Forward, and nothing else.
    if (data.action.type === "RESET") keepTheStep();
    instead();
  });
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    question: { backgroundColor: theme.background, borderColor: theme.border, borderWidth: 1, borderRadius: 12, padding: space.md, gap: space.sm },
    text: { color: theme.text, fontSize: 15, lineHeight: 21 },
    answers: { flexDirection: "row", flexWrap: "wrap", columnGap: space.xl, rowGap: space.sm },
  });
}
