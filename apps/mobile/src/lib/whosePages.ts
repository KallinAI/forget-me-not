import { createContext, useContext, useEffect, useState, useSyncExternalStore } from "react";
import { Platform } from "react-native";
import { pauseBirthdays } from "@/notify/birthdays";
import { pauseEvening } from "@/notify/evening";
import { withTimeLimit } from "./api";
import { authClient } from "./auth";
import { clearDrafts } from "./drafts";

/**
 * Whose pages are open, and when they go: when somebody logs out, and before somebody else's come.
 * When a login ends by itself they stay as they are under the login page, so that nothing typed in
 * them gets lost. Many boxes do not keep their words by themselves.
 */

/** Whether somebody logged out, here or in another tab of the browser, since the last login. */
let loggedOut = false;
const listeners = new Set<() => void>();

function setLoggedOut(now: boolean): void {
  loggedOut = now;
  for (const listener of listeners) listener();
}

function follow(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// This is how the login client tells the other tabs that somebody logged out.
if (Platform.OS === "web" && typeof window !== "undefined") {
  window.addEventListener("storage", ({ key, newValue }) => {
    if (key === "better-auth.message" && newValue?.includes('"signout"')) setLoggedOut(true);
  });
}

/** Your pages go, with what you wrote in them and what the phone still had to say to you. */
function leave(): void {
  setLoggedOut(true);
  clearDrafts();
  void pauseEvening();
  void pauseBirthdays();
}

/** How long the server may take to log you out. */
const OUT_WITHIN_MS = 20_000;

/**
 * The one way to log out. False when that did not work: a browser cannot let go of its login by itself, so without the
 * server you are still logged in, and everything stays as it is. A phone can, and does so before it asks the server.
 */
export async function logOut(): Promise<boolean> {
  const byItself = Platform.OS !== "web";
  if (byItself) leave();
  const isOut = await withTimeLimit(OUT_WITHIN_MS, (signal) => authClient.signOut({ fetchOptions: { signal } })).then(({ error }) => !error, () => false);
  if (isOut && !byItself) leave();
  return isOut || byItself;
}

/** For the layout: whose pages are open. Null when there are none, and for a moment before somebody else's come. */
export function useWhosePages(): string | null {
  const session = authClient.useSession().data;
  const isLoggedOut = useSyncExternalStore(follow, () => loggedOut);
  const [open, setOpen] = useState<string | null>(null);
  const due = session?.user.id ?? (isLoggedOut ? null : open);
  useEffect(() => {
    if (due !== open) setOpen(open === null ? due : null);
  }, [due, open]);

  const token = session?.session.token;
  useEffect(() => {
    if (token) setLoggedOut(false);
  }, [token]);
  return due === open ? open : null;
}

/** Whose pages are open, as the layout says it. */
export const PagesOf = createContext<string | null>(null);

/**
 * Whose page this is, for what it keeps under their name. The login itself says nobody once it has ended,
 * and a page or a box that goes by it would start afresh after the next one.
 */
export const useUserId = (): string | null => useContext(PagesOf);
