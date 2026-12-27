import { useIsFocused } from "expo-router";
import { useEffect, useEffectEvent } from "react";

/** What is open, the one opened last at the end. Each says whether it is on the page that shows, and so whether Escape was for it. */
const open: (() => boolean)[] = [];

if (typeof window !== "undefined") {
  const pressed = (event: KeyboardEvent) => {
    // In the middle of a word, as when writing Japanese, Escape is about that word. A window of its own, like a large photo, closes by itself.
    if (event.key !== "Escape" || event.repeat || event.isComposing || document.querySelector("[aria-modal=true]")) return;
    open.findLast((one) => one());
  };
  // Heard on the way in, since a box keeps to itself what is pressed in it.
  window.addEventListener("keydown", pressed, true);
}

/**
 * Has Escape close what is open on a page, the one opened last first. `mayClose` is undefined while nothing is open
 * here. It is false while that cannot be left, or not without losing what was typed: then Escape does nothing, and
 * does not close what is behind it either. For a browser. The phone version is useEscape.native.ts.
 */
export function useEscape(mayClose: boolean | undefined, close: () => void) {
  const showing = useIsFocused();
  const escape = useEffectEvent(() => {
    if (showing && mayClose) close();
    return showing;
  });
  const isOpen = mayClose !== undefined;
  useEffect(() => {
    if (!isOpen) return;
    const one = () => escape();
    open.push(one);
    return () => void open.splice(open.indexOf(one), 1);
  }, [isOpen]);
}
