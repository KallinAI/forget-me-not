import * as Crypto from "expo-crypto";
import { useEffect, useState } from "react";
import { keepWords, keptWords, onKeptElsewhere } from "./keep";

/**
 * Every box that is on a page, by its place. The same one can be there more than once, since a page can be open twice:
 * the start page under another one, or in two tabs. They are one box with one text all the same.
 */
const boxes = new Map<string, Set<(words: string) => void>>();
const say = (place: string, words: string) => boxes.get(place)?.forEach((show) => show(words));
onKeptElsewhere(say);

/**
 * The words in a box that are not saved yet, still there when you come back to
 * it: after leaving with Back, and after the phone closed the app. `saved` is
 * what the box has as long as nothing else was typed. The last of the three is
 * for once they are saved.
 */
export function useKeptWords(place: string, saved = ""): [words: string, change: (words: string) => void, forget: () => void] {
  const [words, setWords] = useState(() => keptWords(place) || saved);
  useEffect(() => {
    // Nothing kept is what is saved.
    const show = (now: string) => setWords(now || saved);
    const its = boxes.get(place) ?? new Set();
    boxes.set(place, its.add(show));
    return () => {
      its.delete(show);
      if (its.size === 0) boxes.delete(place);
    };
  }, [place, saved]);
  function change(next: string) {
    const kept = next === saved ? "" : next;
    keepWords(place, kept);
    say(place, kept);
    // An emptied box is empty, also where something is saved.
    setWords(next);
  }
  return [words, change, () => keepWords(place, "")];
}

/** The note that the words of a box become, by its place. The same one until it is known to be sent, so that pressing the button again after a lost answer adds nothing twice. */
const ids = new Map<string, string>();

/** A box whose words become a note. `sent` is for once they are one: the box is empty then, and what is typed next is another note. */
export function useNoteBox(place: string): { text: string; change: (words: string) => void; id: () => string; sent: () => void } {
  const [text, change] = useKeptWords(place);
  return {
    text,
    change,
    id: () => {
      const id = ids.get(place) ?? Crypto.randomUUID();
      ids.set(place, id);
      return id;
    },
    sent: () => {
      ids.delete(place);
      change("");
    },
  };
}
