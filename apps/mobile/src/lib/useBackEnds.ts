import { router } from "expo-router";
import { useEffect, useEffectEvent } from "react";

/** What Back ends, by the mark on the step of the browser's history that it leads to. */
const ends = new Map<string, () => void>();

// The router hears nothing of these steps. It would take them for another page where the address has changed since, and
// start that afresh. Whoever listens first can keep them from it, so the layout loads this file.
if (typeof window !== "undefined") {
  window.addEventListener("popstate", (event) => {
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
