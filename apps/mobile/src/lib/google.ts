import { CryptoDigestAlgorithm, digestStringAsync, getRandomBytes } from "expo-crypto";
import { useSyncExternalStore } from "react";
import { FROM_HERE, goTo, keepSecret, leftBehind, takeSecret } from "@/lib/googleWay";

/**
 * Login with a Google account. It is begun here with a secret that Google only gets the hash of.
 * What Google says comes back with that hash in it, and the server takes it only together with the
 * secret. So it is of no use to anybody else, and nothing counts that was not begun here.
 */

/** What the server needs to log somebody in. */
export interface GoogleLogin {
  token: string;
  secret: string;
}

/** A login that came back from Google, until the login page is done with it. */
let login: GoogleLogin | null = null;
const listeners = new Set<() => void>();

function hand(next: GoogleLogin | null): void {
  login = next;
  for (const listener of listeners) listener();
}

function follow(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const useGoogleLogin = (): GoogleLogin | null => useSyncExternalStore(follow, () => login);
export const letGoogleLoginGo = (): void => hand(null);

const asHex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

/** Opens Google's login. Done when they are back on this page. */
export async function goToGoogle(page: string): Promise<void> {
  const secret = asHex(getRandomBytes(32));
  const nonce = await digestStringAsync(CryptoDigestAlgorithm.SHA256, secret);
  keepSecret(secret);
  await goTo(`${page}&nonce=${nonce}&state=${FROM_HERE}`);
}

/** Takes what Google said to somebody who comes back from there. That counts once, and only when it was begun here. */
export function cameBackWith(words: string): void {
  const secret = takeSecret();
  // Whoever says no at Google only wants to go back.
  if (!secret || /(?:^|&)error=access_denied(?:&|$)/.test(words)) return;
  // Anything else that Google says in place of a token is turned down by the server, which has the words for it.
  hand({ token: /(?:^|&)id_token=([\w.-]+)/.exec(words)?.[1] ?? "", secret });
}

const left = leftBehind();
if (left) cameBackWith(left);
