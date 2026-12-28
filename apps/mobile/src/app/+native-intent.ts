import { cameBackWith } from "@/lib/google";

/**
 * Runs before the router sees a link that opened the app.
 *
 * Something shared into the app from another app arrives as "<scheme>://expo-sharing/...".
 * That is sent to the share screen. A login with Google comes back as "<scheme>://login#...",
 * and is for the login page, which is in front already or comes up by itself. So the router
 * only hears of it when the app has to start for it. Every other link, such as the widget's
 * capture links, is passed through untouched.
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string {
  if (/^[a-z][a-z0-9+.-]*:\/\/expo-sharing(?:[/?#]|$)/i.test(path)) return "/share";
  const google = /^[a-z][a-z0-9+.-]*:\/\/login\/?#(.+)$/i.exec(path)?.[1];
  if (!google) return path;
  cameBackWith(google);
  return initial ? "/" : "";
}
