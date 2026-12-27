import { type RefObject, useEffect, useRef } from "react";

/** What had the focus on the pages, the latest at the end. The menu beside them shows all the time and is not in it. */
let trail: HTMLElement[] = [];
const LONGEST = 200;
/** You go by the keys, or have a page read to you, and not by mouse or finger, for which nothing here moves the focus. Letters say nothing about that, everybody types. */
let byKey = false;

if (typeof window !== "undefined") {
  window.addEventListener("keydown", ({ key }) => void (byKey ||= key === "Tab" || key === "Enter"), true);
  window.addEventListener("pointerdown", () => void (byKey = false), true);
  // What reads a page aloud presses a button without either of the two.
  window.addEventListener("click", ({ detail }) => void (byKey ||= detail === 0), true);
  window.addEventListener("focusin", ({ target }) => {
    const stop = target as HTMLElement;
    if (stop.closest("main")) trail = [...trail.filter((other) => other !== stop && other.isConnected), stop].slice(-LONGEST);
  });
}

/** Whatever Tab stops at on the page that shows, from top to bottom. */
const stops = () => [...document.querySelectorAll<HTMLElement>("main :is(a[href], button, input, textarea, [tabindex='0']):not(:disabled)")].filter((stop) => stop.getClientRects().length > 0);
const isFree = () => document.activeElement === null || document.activeElement === document.body;

/**
 * For the layout: when you come back to a page, or the login page that lay over it goes, the keyboard goes on where
 * you were there. Otherwise nothing has the focus then, and the next Tab is at the very top. What opens and closes on
 * a page needs none of this, there a browser goes on by itself. The phone version is useYourPlace.native.ts.
 */
export function useYourPlace(path: string, isCovered: boolean): void {
  const wasCovered = useRef(false);
  useEffect(() => {
    if (isCovered) {
      wasCovered.current = true;
      return;
    }
    const soon = setTimeout(() => {
      // A page that was opened under the login page has nothing you were at. There you begin at its top.
      const top = wasCovered.current ? stops().slice(0, 1) : [];
      wasCovered.current = false;
      if (!byKey || !isFree()) return;
      // What is on another page, switched off or gone does not take the focus.
      [...top, ...trail].findLast((stop) => {
        stop.focus();
        return document.activeElement === stop;
      });
    });
    return () => clearTimeout(soon);
  }, [path, isCovered]);
}

type Pressed = { button: Element | null; there: ReadonlySet<unknown> };

function goOn(pressed: RefObject<Pressed | null>): void {
  const { current } = pressed;
  if (!current) return;
  const { button, there } = current;
  // Nothing, when you went somewhere else meanwhile.
  const its = byKey && (isFree() || document.activeElement === button) ? stops() : [];
  // While there is nothing new, or when it did not work, the button is the place to be.
  const next = its.findLast((stop, at) => !there.has(stop) && there.has(its[at - 1])) ?? its.find((stop) => stop === button);
  if (next !== button) pressed.current = null;
  next?.focus();
}

/** For a button that brings in more above it. Call what this gives when it is pressed, and the keyboard goes on at the first of what comes in, and not behind all of it. */
export function useGoOn(isLoading: boolean): () => void {
  const pressed = useRef<Pressed | null>(null);
  useEffect(() => {
    if (!isLoading) goOn(pressed);
  });
  // With the last of them the button goes.
  useEffect(() => () => goOn(pressed), []);
  return () => {
    pressed.current = byKey ? { button: document.activeElement, there: new Set(stops()) } : null;
  };
}
