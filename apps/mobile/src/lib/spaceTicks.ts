import { Platform, type PressableProps } from "react-native";

const pressed: NonNullable<PressableProps["onKeyDown"]> = (event) => {
  const { key, repeat } = event.nativeEvent as unknown as KeyboardEvent;
  if (key !== " ") return;
  event.preventDefault();
  if (!repeat) (event.currentTarget as unknown as HTMLElement).click();
};

/**
 * For whatever there is to tick (the role "checkbox"): Space ticks it, as everywhere else in a browser. By itself the
 * browser version of React Native takes that key only for buttons, and the page scrolls away instead.
 */
export const SPACE_TICKS = Platform.OS === "web" ? { onKeyDown: pressed } : {};
