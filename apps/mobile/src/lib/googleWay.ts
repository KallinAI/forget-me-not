import { FROM_BROWSER, GOOGLE_SAID } from "@forget-me-not/schema";

/**
 * The way to Google's login and back. Browser version: this very tab goes there. Google sends it
 * back to a page of the server, and that one leaves here what Google said and opens the login page.
 */

const SECRET = "forget-me-not.googleSecret";

export const FROM_HERE = FROM_BROWSER;

/** Google sends people back to one address only. Whoever is here under another name of the server would come out on a page that knows nothing of this one. */
export const leadsBack = (page: string): boolean => new URL(page).searchParams.get("redirect_uri")?.startsWith(`${location.origin}/`) ?? false;

/** Done only when they are back without a login: a browser may keep the page they left and show it again. */
export const goTo = (address: string): Promise<void> =>
  new Promise((resolve) => {
    window.addEventListener("pageshow", () => resolve(), { once: true });
    location.assign(address);
  });

/** Kept for as long as the tab is open. */
export const keepSecret = (secret: string): void => sessionStorage.setItem(SECRET, secret);

const take = (name: string): string | null => {
  try {
    const kept = sessionStorage.getItem(name);
    sessionStorage.removeItem(name);
    return kept;
  } catch {
    return null; // Some browsers keep nothing when they are told to.
  }
};
export const takeSecret = (): string | null => take(SECRET);
/** What Google said, when that page has just left it here. */
export const leftBehind = (): string | null => take(GOOGLE_SAID) || null;
