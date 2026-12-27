import { useEffect, useState } from "react";

/** A tap this soon after the one before it, and this close to it, is the second of two for one thing. */
const SOON_MS = 500;
const NEAR = 24;
/** Nobody has read what came up so short a time ago. */
const MOMENT_MS = 400;

export interface Tap {
  /** In milliseconds. Taps are only compared with each other, so any clock will do. */
  at: number;
  x: number;
  y: number;
  /** The button it meets, or what of it. Null for none. */
  on: unknown;
}

let last: Tap | null = null;

const holds = (one: unknown, other: unknown) => (one as Partial<Node> | null)?.contains?.(other as Node) === true;
const isSame = (one: unknown, other: unknown) => one === other || holds(one, other) || holds(other, one);

/**
 * Whether a tap is the second of two quick ones and meets another button than the first did, since the page has changed
 * under the finger. Whoever taps twice by habit means one thing, and must not answer the next question as well. Twice
 * the same button is meant.
 */
export function isLeftOver(tap: Tap): boolean {
  const is = last !== null && last.on !== null && tap.at - last.at < SOON_MS && Math.hypot(tap.x - last.x, tap.y - last.y) < NEAR && !isSame(tap.on, last.on);
  // Of a whole row of quick taps all are for what the first one met.
  last = is ? { ...tap, on: last?.on } : tap;
  return is;
}

/** For a button that people press several times in a row though it is another one each time, like the day before. Also once it was no tap after all. */
export function mayTapAgain(): void {
  last = null;
}

/** Everything on the pages that waits for a moment before it can be pressed. */
const waiting = new Set<() => void>();

/** Something is gone from the page, like a question that was answered, and what was below it is in its place now. */
export function hasMoved(): void {
  for (const again of waiting) again();
}

/**
 * Whether something has been where it is for a moment. Until then a tap was meant for what stood there before, and came
 * late because the connection is slow. `what` tells the questions apart that follow each other in one component.
 */
export function useThereForAMoment(what = ""): boolean {
  const [seen, setSeen] = useState<string | null>(null);
  useEffect(() => {
    let soon: ReturnType<typeof setTimeout>;
    const again = () => {
      clearTimeout(soon);
      setSeen(null);
      soon = setTimeout(() => setSeen(what), MOMENT_MS);
    };
    again();
    waiting.add(again);
    return () => {
      waiting.delete(again);
      clearTimeout(soon);
    };
  }, [what]);
  return seen === what;
}
