import { useGoOn } from "@/lib/useYourPlace";
import { TextLink } from "./ui";

/** The button under the first of many things that brings in more of them. With the keyboard you go on at the first of those. */
export function ShowMore({ label = "Show more", isLoading = false, onPress, accessibilityLabel }: { label?: string; isLoading?: boolean; onPress: () => void; accessibilityLabel?: string }) {
  const goOn = useGoOn(isLoading);
  function press() {
    goOn();
    onPress();
  }
  return <TextLink label={isLoading ? "Loading…" : label} disabled={isLoading} onPress={press} accessibilityLabel={accessibilityLabel} />;
}
