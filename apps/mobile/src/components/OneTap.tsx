import type { ReactNode } from "react";
import { isLeftOver } from "@/lib/oneTap";

if (typeof window !== "undefined") {
  // Heard on the way in, before any button hears of it.
  window.addEventListener(
    "click",
    (event) => {
      // Enter and Space are clicks too, at no place on the page.
      if (event.detail === 0 || !(event.target instanceof Element)) return;
      if (!isLeftOver({ at: event.timeStamp, x: event.clientX, y: event.clientY, on: event.target.closest("a, button, input, textarea, [role=button], [role=link], [tabindex]") })) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    },
    true,
  );
}

/** Around the whole app: two quick taps never press two buttons that came to stand in the same place. For a browser. The phone version is OneTap.native.tsx. */
export const OneTap = ({ children }: { children: ReactNode }) => children;
