import { FROM_APP } from "@forget-me-not/schema";
import { openBrowserAsync } from "expo-web-browser";
import { AppState, Linking } from "react-native";
import Storage from "./storage.native";
import { walnut } from "./theme";

/**
 * Phone version of googleWay: Google's login opens in a tab of the browser over the app, since Google
 * takes no logins inside of apps. It comes back as a link into the app (see src/app/+native-intent.ts).
 */

const SECRET = "forget-me-not.googleSecret";

export const FROM_HERE = FROM_APP;

export const leadsBack = (_page: string): boolean => true;

/** Done when they are back in the app, with or without a login. */
export async function goTo(address: string): Promise<void> {
  let isBack = () => {};
  const back = new Promise<void>((resolve) => (isBack = resolve));
  const coming = AppState.addEventListener("change", (state) => {
    if (state === "active") isBack();
  });
  try {
    // As a part of the app and not beside it, the tab is gone once the link opens the app.
    await openBrowserAsync(address, { createTask: false, toolbarColor: walnut.base }).catch(() => Linking.openURL(address));
    await back;
  } finally {
    coming.remove();
  }
}

/** On the phone, since Android may close the app while they are at Google. */
export const keepSecret = (secret: string): void => Storage.setItemSync(SECRET, secret);

export function takeSecret(): string | null {
  try {
    const kept = Storage.getItemSync(SECRET);
    Storage.removeItemSync(SECRET);
    return kept;
  } catch {
    return null;
  }
}

export const leftBehind = (): string | null => null;
