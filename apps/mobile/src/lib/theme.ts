import { createContext, useContext, useEffect } from "react";
import { Appearance, Platform, useColorScheme } from "react-native";
import { readAppearance, writeAppearance } from "./appearance";
import { usePhoneSetting } from "./usePhoneSetting";

const light = {
  dark: false,
  background: "#F5F0E8",
  surface: "#FFFCF6",
  paper: "#F9F4EB",
  border: "#DED3C3",
  text: "#322720",
  muted: "#726354",
  accent: "#27584A",
  onAccent: "#FFFCF0",
  tint: "#DFEAE1",
  chip: "#F0EAE0",
  warm: "#88481E",
  warmTint: "#F3E5D2",
  danger: "#A93B27",
};

const dark: typeof light = {
  dark: true,
  background: "#28211E",
  surface: "#362D28",
  paper: "#302823",
  border: "#55463A",
  text: "#F6EBD8",
  muted: "#C6B7A5",
  accent: "#A7D5BF",
  onAccent: "#173D33",
  tint: "#344B40",
  chip: "#473A32",
  warm: "#EDBE80",
  warmTint: "#4F3927",
  danger: "#FFA492",
};

// The case around the pages stays walnut in either reading light.
export const walnut = { base: "#30211C", edge: "#51392B", selected: "#51382A", ink: "#FFF0D9", quiet: "#D2BFA7", brass: "#EAC181" };

export type Theme = typeof light;
export const ReadingLight = createContext({ theme: light, toggle: () => {}, busy: false, problem: null as string | null });

export function useReadingLight() {
  const system = useColorScheme();
  const setting = usePhoneSetting("appearance", readAppearance, writeAppearance);
  const theme = (setting.value ?? system) === "dark" ? dark : light;
  // What the phone shows by itself goes by it too: its bar with the three buttons, and its questions.
  // Said each time the app is opened, because Expo has every new window go by the phone again.
  useEffect(() => {
    if (Platform.OS !== "web" && setting.value) Appearance.setColorScheme(setting.value);
  }, [setting.value]);
  /** What you press holds from then on, unless the phone has it like that anyway. Then the app goes by the phone again. */
  async function toggle() {
    const wish = theme.dark ? "light" : "dark";
    if (Platform.OS !== "web" && setting.value) {
      // As long as something is chosen the phone only answers with that.
      Appearance.setColorScheme("auto");
      await new Promise((done) => setTimeout(done, 100));
    }
    setting.change(wish === Appearance.getColorScheme() ? null : wish);
  }
  return { theme, toggle, busy: setting.busy, problem: setting.problem };
}

export function useTheme(): Theme {
  return useContext(ReadingLight).theme;
}

// Both faces are bundled with the app. Controls keep the device typeface.
export const display = "Fraunces_500Medium";
export const prose = "SourceSerif4_400Regular";
// Android cuts off what reaches out of a line, and with larger letters set on the phone a line grows
// less than what is in it. So whatever is in this face says "visible", or g and y lose their tails.
export const heading = { fontFamily: display, fontSize: 23, lineHeight: 30, letterSpacing: -0.65, overflow: "visible" } as const;

/** Goes on every heading of a part of a page, so that whoever has pages read to them can go from one to the next. The title at the top is the first level. */
export const asHeading = { accessibilityRole: "header", "aria-level": 2 } as const;
export const caption = { fontSize: 11, lineHeight: 16, fontWeight: "700", letterSpacing: 1.45, textTransform: "uppercase" } as const;
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const MAX_WIDTH = 744;
