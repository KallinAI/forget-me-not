import { router } from "expo-router";
import { useEffect, useEffectEvent } from "react";

/** What Back ends, by the mark on the step of the browser's history that it leads to. */
const ends = new Map<string, () => void>();
/** The step that Back led to last, as it was before the router wrote anything on it, and how far it is from there to the one it came from. */
let led: { url: string; state: { id?: string } | null; back: number } | null = null;

// The router hears nothing of these steps. It would take them for another page where the address has changed since, and
// start that afresh. Whoever listens first can keep them from it, so the layout loads this file.
if (typeof window !== "undefined") {
  // Not every browser has a list of its steps. Without one, Back was most likely pressed once.
  const { navigation } = window as { navigation?: Navigation };
  let back = 1;
  navigation?.addEventListener("currententrychange", ({ from }) => {
    back = from.index - (navigation.currentEntry?.index ?? 0);
  });
  window.addEventListener("popstate", (event) => {
    led = { url: window.location.href, state: window.history.state, back };
    const under = window.history.state?.under;
    const end = ends.get(under);
    if (!end) return;
    event.stopImmediatePropagation();
    ends.delete(under);
    end();
    // The router knows the address by now, and writes it down again where the browser is.
    router.setParams({});
  });
}

/**
 * While something is going on over a page, like picking or a photo open large, the way back ends that first, and only
 * then leaves the page. For a browser that takes a step of its own in its history: the same page a second time. The
 * phone version is useBackEnds.native.ts.
 */
export function useBackEnds(goingOn: boolean, end: () => void) {
  const back = useEffectEvent(end);
  useEffect(() => {
    if (!goingOn) return;
    const { history } = window;
    const under = String(Math.random());
    let page: unknown;
    // A page that was opened just now gets its address a moment later.
    const soon = setTimeout(() => {
      const { state } = history;
      page = state?.id;
      history.replaceState({ ...state, under }, "");
      history.pushState(state, "");
      ends.set(under, () => back());
    });
    return () => {
      clearTimeout(soon);
      if (!ends.has(under)) return;
      // It ended by itself, so its step goes too. Not where the browser is on another page already.
      if (history.state?.id === page) {
        ends.set(under, () => undefined);
        history.back();
      } else ends.delete(under);
    };
  }, [goingOn]);
}

/** The router hears of every step of a browser. */
export function useBackWithNoneUnder(_goingOn: boolean, _end: () => void) {}

/**
 * For a page that stays though Back was pressed. The router then sends the browser back to it, but not from a step of
 * before the page was loaded: on that it writes the address of the page that stays, and the step is lost. So it gets
 * its own address again, and the browser goes back from there.
 */
export function keepTheStep() {
  const its = led;
  // The router writes it right after it says that the page stays.
  setTimeout(() => {
    const { history, location } = window;
    if (!its || location.href === its.url || history.state?.id !== its.state?.id) return;
    history.replaceState(its.state, "", its.url);
    history.go(its.back);
  });
}
