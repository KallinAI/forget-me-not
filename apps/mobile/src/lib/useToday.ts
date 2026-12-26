import { useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { today } from "./format";

/** Looks again when the next minute begins, which is when midnight comes, and when you come back to the app. */
function follow(look: () => void): () => void {
  let timer: ReturnType<typeof setTimeout>;
  const wait = () => {
    timer = setTimeout(() => {
      look();
      wait();
    }, 60_000 - (Date.now() % 60_000));
  };
  wait();
  const app = AppState.addEventListener("change", (state) => {
    if (state === "active") look();
  });
  return () => {
    clearTimeout(timer);
    app.remove();
  };
}

/**
 * Today's date where this device is, for whatever shows it or goes by it. A page
 * can stay open past midnight, until the next morning, or over a flight, and a
 * plain `today()` on it is worked out once and kept.
 */
export const useToday = (): string => useSyncExternalStore(follow, today);
