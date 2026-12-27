import { useState } from "react";
import { keepWords, keptWords } from "./keep";

/**
 * The words in a box that are not saved yet, still there when you come back to
 * it: after leaving with Back, and after the phone closed the app. `saved` is
 * what the box has as long as nothing else was typed. The last of the three is
 * for once they are saved.
 */
export function useKeptWords(place: string, saved = ""): [words: string, change: (words: string) => void, forget: () => void] {
  const [words, setWords] = useState(() => keptWords(place) || saved);
  function change(next: string) {
    setWords(next);
    keepWords(place, next === saved ? "" : next);
  }
  return [words, change, () => keepWords(place, "")];
}
