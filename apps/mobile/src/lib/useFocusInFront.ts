import { type ComponentRef, type RefObject, useEffect, useState } from "react";
import { AppState, Platform, type TextInput } from "react-native";

/**
 * Has a window that opens over the rest of the app start with the cursor in its box, and answers
 * with the `autoFocus` for that. Android gives the keyboard only to the window in front, and a new one
 * is in front a moment after the one with the rest of the app no longer is. When the app itself has only
 * just come to the front, that one never was, and there is nothing to go by but the time.
 */
export function useFocusInFront(input: RefObject<ComponentRef<typeof TextInput> | null>, isOpen: boolean): boolean {
  const [isInFront, setInFront] = useState(Platform.OS !== "android");
  useEffect(() => {
    if (!isOpen || Platform.OS !== "android") return;
    let soon: ReturnType<typeof setTimeout> | undefined;
    const focusIn = (ms: number) => {
      clearTimeout(soon);
      soon = setTimeout(() => {
        setInFront(true);
        input.current?.focus();
      }, ms);
    };
    // What opens while the app is in the back is on the screen only once the app is.
    const follow = () => (AppState.currentState === "active" ? focusIn(600) : clearTimeout(soon));
    follow();
    const app = AppState.addEventListener("change", follow);
    const behind = AppState.addEventListener("blur", () => focusIn(200));
    return () => {
      app.remove();
      behind.remove();
      clearTimeout(soon);
      setInFront(false);
    };
  }, [input, isOpen]);
  return isInFront;
}
