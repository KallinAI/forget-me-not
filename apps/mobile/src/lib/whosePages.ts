import { createContext, useContext, useEffect, useState, useSyncExternalStore } from "react";
import { Platform } from "react-native";
import { authClient } from "./auth";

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

/** The one way to log out. Your pages go with it. */
export function logOut() {
  setLoggedOut(true);
  return authClient.signOut();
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
