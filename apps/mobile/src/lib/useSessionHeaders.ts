import { useEffect, useState } from "react";
import { authClient, sessionHeaders } from "./auth";

/**
 * Where a picture or recording of yours is loaded from. `headers` are those of useSessionHeaders.
 * A browser sends the login along by itself, so there is nothing to give it, and an empty set does
 * harm: expo-image then loads each picture by hand, again whenever the page is drawn anew, and one
 * that comes in twice while it fades in stays invisible.
 */
export const fromServer = (uri: string, headers: Record<string, string> | null) => ({ uri, headers: headers && Object.keys(headers).length > 0 ? headers : undefined });

/**
 * The headers that let this device fetch your photos and recordings from the
 * server. Null until they are loaded: until then there is nothing to fetch a file with.
 * Another login has others, and a page can stay open from one to the next.
 */
export function useSessionHeaders(): Record<string, string> | null {
  const token = authClient.useSession().data?.session.token;
  const [headers, setHeaders] = useState<Record<string, string> | null>(null);
  useEffect(() => {
    let active = true;
    void sessionHeaders().then((loaded) => {
      if (active) setHeaders(loaded);
    });
    return () => {
      active = false;
    };
  }, [token]);
  return headers;
}
