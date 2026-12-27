import { useRouter } from "expo-router";
import { authClient } from "./auth";

/**
 * Leaves a page that is also opened from outside the app: for the one under it,
 * or for the start page when there is none. While nobody is logged in there is no
 * start page either, only the one where you log in. `saved` has that one say that
 * what you just wrote is not lost.
 */
export function useClose(): (saved: boolean) => void {
  const router = useRouter();
  const { data: session } = authClient.useSession();
  return (saved) => {
    if (!session) router.dismissTo({ pathname: "/login", params: saved ? { saved: "yes" } : {} });
    else if (router.canGoBack()) router.back();
    else router.replace("/");
  };
}
