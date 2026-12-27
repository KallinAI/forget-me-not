import { useGoOn } from "@/lib/useYourPlace";
import { TextLink } from "./ui";

/** The button under the first of many things that brings in more of them. With the keyboard you go on at the first of those. */
export function ShowMore({ isLoading = false, onPress, accessibilityLabel }: { isLoading?: boolean; onPress: () => void; accessibilityLabel?: string }) {
  const goOn = useGoOn(isLoading);
  function press() {
    goOn();
    onPress();
  }
  return <TextLink label={isLoading ? "Loading…" : "Show more"} disabled={isLoading} onPress={press} accessibilityLabel={accessibilityLabel} />;
}
