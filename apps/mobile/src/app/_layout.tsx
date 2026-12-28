import { Fraunces_500Medium } from "@expo-google-fonts/fraunces/500Medium";
import { SourceSerif4_400Regular } from "@expo-google-fonts/source-serif-4/400Regular";
import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, usePathname } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { BackHandler, Modal, Platform } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Navigation, useDesktop } from "@/components/Navigation";
import { NoAnswer } from "@/components/NoAnswer";
import { OneTap } from "@/components/OneTap";
import { useSyncTriggers } from "@/capture/hooks";
import { queue } from "@/capture/queue";
import { isGone } from "@/lib/api";
import { authClient, mayHaveLogin } from "@/lib/auth";
import { refreshLog } from "@/lib/refresh";
import { PagesOf, useUserId, useWhosePages } from "@/lib/whosePages";
import { refreshEvening } from "@/notify/evening";
import { restoreQuickAdd } from "@/notify/quickAdd";
import { useNotificationTaps } from "@/notify/taps";
import { display, ReadingLight, useReadingLight, walnut } from "@/lib/theme";
import "@/lib/useBackEnds"; // Before the router listens to the browser's Back.
import { useYourPlace } from "@/lib/useYourPlace";
import { restoreWidget } from "@/widget/restore";
import LoginScreen from "./login";

SplashScreen.preventAutoHideAsync();

/** Pages that are there without a login. */
const OPEN_TO_ALL = ["/login", "/capture", "/share"];
/** How long to wait before the server is asked once more whether anybody is logged in. */
const ASK_AGAIN_MS = 4000;

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: (failures, error) => failures < 1 && !isGone(error) } },
});

export default function RootLayout() {
  const pagesOf = useWhosePages();
  return <QueryClientProvider client={queryClient}><PagesOf.Provider value={pagesOf}><OneTap><App /></OneTap></PagesOf.Provider></QueryClientProvider>;
}

const NAME = "Forget Me Not";

/** Gives the browser's tab the title of the page that shows, and so its history and a bookmark. The router leaves that to the app. */
function TabTitle({ page }: { page: string | undefined }) {
  useEffect(() => {
    if (Platform.OS === "web") document.title = page && page !== NAME ? `${page} · ${NAME}` : NAME;
  }, [page]);
  return null;
}

function App() {
  const light = useReadingLight();
  const { theme } = light;
  const path = usePathname();
  const desktop = useDesktop();
  const [loaded, fontError] = useFonts({ Fraunces_500Medium, SourceSerif4_400Regular });
  const { data: session, isPending, error, refetch } = authClient.useSession();
  const loggedIn = Boolean(session);
  const pagesAreOpen = useUserId() !== null;
  /** The login ended by itself. The pages stay as they are, with what is typed in them, under the login page. */
  const ended = pagesAreOpen && !loggedIn;
  const underLogin = ended && !OPEN_TO_ALL.includes(path);

  // Only the first login check holds the app back, and on a phone only until it is known
  // whether that has a login: the server can take minutes to answer on a bad connection,
  // and if it says that the login has ended, the login page comes up then. The check runs
  // again every time you come back to the page, and blanking the app then would rebuild the
  // login screen and lose the code step while you were fetching the code from your email.
  const [checked, setChecked] = useState(false);
  const [hasNoLogin, setHasNoLogin] = useState(false);
  const checking = isPending && !loggedIn && !hasNoLogin;
  useEffect(() => {
    void mayHaveLogin().then((may) => setHasNoLogin(!may), () => {});
  }, []);
  // A browser does not know by itself whether it has a login. When the server does not say, the login page would be wrong for whoever has one.
  const isUntold = Platform.OS === "web" && !checked && !loggedIn && error !== null && error.status !== 401;
  const [noAnswer, setNoAnswer] = useState(false);
  useEffect(() => {
    if (!isUntold) return;
    setNoAnswer(true);
    const again = setTimeout(() => void refetch(), ASK_AGAIN_MS);
    return () => clearTimeout(again);
  }, [isUntold, refetch]);
  useEffect(() => {
    if (checking || isUntold || loggedIn !== pagesAreOpen || (!loaded && !fontError)) return;
    setChecked(true);
    SplashScreen.hideAsync();
  }, [checking, isUntold, loggedIn, pagesAreOpen, loaded, fontError]);

  useSyncTriggers(session ? { account: session.user.id, token: session.session.token } : null);
  useNotificationTaps();
  useYourPlace(path, underLogin);

  useEffect(() => {
    void restoreQuickAdd();
    void restoreWidget();
  }, []);

  // The evening reminder says how many questions there are, so it is worked out again whenever the app opens.
  useEffect(() => {
    if (loggedIn) void refreshEvening();
  }, [loggedIn]);

  // A note is an entry as soon as it is sent, so whatever is on screen may have to show it.
  useEffect(() => queue.subscribe(() => void refreshLog(queryClient)), []);

  // Under the login page nothing is read, since all that a page would hear is that nobody is logged in. Afterwards it is.
  useEffect(() => focusManager.setFocused(ended ? false : undefined), [ended]);

  // Records belong to whoever is logged in, so drop them when that changes. What the server says to anybody
  // stays, since the login page has just asked for it.
  useEffect(() => {
    if (!pagesAreOpen) {
      queryClient.removeQueries({ predicate: ({ queryKey }) => queryKey[0] !== "about" && (queryKey[0] !== "on this phone" || queryKey[1] !== "appearance") });
      queryClient.getMutationCache().clear();
    }
  }, [pagesAreOpen]);

  if (!checked) {
    // It stays while the server is asked again, or it would come and go.
    return noAnswer ? (
      <ReadingLight.Provider value={light}>
        <NoAnswer onTryAgain={() => void refetch()} />
      </ReadingLight.Provider>
    ) : null;
  }

  return (
    <ReadingLight.Provider value={light}>
      <ThemeProvider value={theme.dark ? DarkTheme : DefaultTheme}>
        <StatusBar style={!desktop || theme.dark || path === "/login" || underLogin ? "light" : "dark"} />
        <Navigation loggedIn={loggedIn}>
          <Stack
            screenOptions={{
              headerStyle: { backgroundColor: desktop ? theme.paper : walnut.base },
              headerTintColor: desktop ? theme.text : walnut.ink,
              headerTitleStyle: { fontFamily: display, fontSize: 22, fontWeight: "normal" },
              headerShadowVisible: false,
              contentStyle: { backgroundColor: theme.background },
            }}
            layout={({ state, descriptors, children }) => (
              <>
                {/* The login page over a page does not say whose that is. */}
                <TabTitle page={underLogin ? undefined : descriptors[state.routes[state.index]?.key ?? ""]?.options.title} />
                {children}
              </>
            )}
          >
            <Stack.Protected guard={pagesAreOpen}>
              <Stack.Screen name="index" options={{ title: NAME, headerShown: false }} />
              <Stack.Screen name="log" options={{ title: "Your log" }} />
              <Stack.Screen name="day/[date]" options={{ title: "Day" }} />
              <Stack.Screen name="questions" options={{ title: "Questions" }} />
              <Stack.Screen name="photos" options={{ title: "Old photos" }} />
              <Stack.Screen name="thing/[id]" options={{ title: "" }} />
              <Stack.Screen name="entry/[id]" options={{ title: "Entry" }} />
              <Stack.Screen name="lists" options={{ title: "Your lists" }} />
              <Stack.Screen name="list/[id]" options={{ title: "" }} />
              <Stack.Screen name="tags" options={{ title: "Your tags" }} />
              <Stack.Screen name="tag/[name]" options={{ title: "" }} />
              <Stack.Screen name="trips" options={{ title: "Trips" }} />
              <Stack.Screen name="shared" options={{ title: "Shared pages" }} />
              <Stack.Screen name="shared/[id]" options={{ title: "Shared page" }} />
              <Stack.Screen name="connections" options={{ title: "Connections" }} />
              <Stack.Screen name="import" options={{ title: "Import and export" }} />
              <Stack.Screen name="+not-found" options={{ title: "No such page" }} />
              <Stack.Screen name="_sitemap" options={{ title: "No such page" }} />
            </Stack.Protected>
            <Stack.Protected guard={!loggedIn || !pagesAreOpen}>
              <Stack.Screen name="login" options={{ headerShown: false }} />
            </Stack.Protected>
            {/* Open to the widget whether or not a session is loaded yet. */}
            <Stack.Screen name="capture" options={{ title: "Capture", presentation: "modal" }} />
            {/* Where the share sheet lands. Also open without a session: the note waits on the phone. */}
            <Stack.Screen name="share" options={{ title: "Add to your log", presentation: "modal" }} />
          </Stack>
        </Navigation>
        {underLogin ? (
          // A window of its own: it lies over any other that is open, and the keyboard and a screen reader stay in it.
          <Modal visible presentationStyle="fullScreen" onRequestClose={() => BackHandler.exitApp()}>
            <StatusBar style="light" />
            <SafeAreaProvider>
              <LoginScreen ended />
            </SafeAreaProvider>
          </Modal>
        ) : null}
      </ThemeProvider>
    </ReadingLight.Provider>
  );
}
