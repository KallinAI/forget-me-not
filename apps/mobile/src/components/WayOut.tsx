import type { ComponentProps } from "react";
import { useEscape } from "@/lib/useEscape";
import { TextLink } from "./ui";

/** The way out of what is open, like "Cancel" or "Close". Escape does the same in a browser, but not where that `loses` something typed. */
export function WayOut({ loses = false, ...link }: ComponentProps<typeof TextLink> & { loses?: boolean }) {
  useEscape(!loses && !link.disabled, link.onPress);
  return <TextLink {...link} />;
}
