import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useLocalSearchParams } from "expo-router";
import { type ComponentRef, useEffect, useEffectEvent, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Brand, library } from "@/components/Brand";
import { GoogleButton } from "@/components/GoogleButton";
import { api, UNREACHABLE, withTimeLimit } from "@/lib/api";
import { authClient, lookAtLogin } from "@/lib/auth";
import { plural } from "@/lib/format";
import { type GoogleLogin, goToGoogle, letGoogleLoginGo, useGoogleLogin } from "@/lib/google";
import { leadsBack, takeSecret } from "@/lib/googleWay";
import { forgetPendingLogin, readPendingLogin, rememberPendingLogin } from "@/lib/pendingLogin";
import { display, space, walnut } from "@/lib/theme";
import { useFocusInFront } from "@/lib/useFocusInFront";

type Step = "email" | "code";

/** How long the page waits to hear whether there is a login with Google, so that nothing moves once it is there. */
const KNOWN_WITHIN_MS = 1000;
/** While the server does not say, it is asked again. */
const ASK_AGAIN_MS = 5000;
const LOGIN_WITHIN_MS = 30_000;
/** The page goes as soon as the app has heard whose login it is. Should that not come, it can be used again. */
const MOVES_ON_WITHIN_MS = 10_000;

/** What the login client says when the server cannot be reached: it throws, and is still waited for if nobody listens. */
const unreached = () => ({ error: { status: 0, message: undefined } });

/** After many tries from one place the server takes no more for a while. For how many seconds, a header says, and only `onError` gets to see that. */
function tooMany({ status, headers }: Response): string {
  if (status !== 429) return "";
  const minutes = Math.ceil(Number(headers.get("X-Retry-After")) / 60);
  return `Too many tries in a short time. Try again in ${minutes ? plural(minutes, "minute", "minutes") : "a few minutes"}.`;
}

/** `ended` is for a login that ended by itself. The page they were on is still there under this one. */
export default function LoginScreen({ ended }: { ended?: boolean }) {
  /** Come from saving something while nobody was logged in. */
  const { saved } = useLocalSearchParams<{ saved?: string }>();
  const wide = useWindowDimensions().width >= 880;

  // If a code was asked for a moment ago, open on the code step: you are probably back from your email.
  const [waitingFor] = useState(() => readPendingLogin());
  const [step, setStep] = useState<Step>(waitingFor ? "code" : "email");
  const [email, setEmail] = useState(waitingFor ?? "");
  const [code, setCode] = useState("");
  /** A code was asked for more than once. */
  const [again, setAgain] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const about = useQuery({ queryKey: ["about"], queryFn: api.about, refetchInterval: ({ state }) => (state.data ? false : ASK_AGAIN_MS) });
  const [hasWaited, setHasWaited] = useState(false);
  useEffect(() => {
    const soon = setTimeout(() => setHasWaited(true), KNOWN_WITHIN_MS);
    return () => clearTimeout(soon);
  }, []);
  const atGoogle = about.data?.google;
  // A browser would leave the pages that are still there under this one, with what is typed in them.
  const google = atGoogle && leadsBack(atGoogle) && !(ended && Platform.OS === "web") ? atGoogle : null;
  const [isAtGoogle, setAtGoogle] = useState(false);
  const googleLogin = useGoogleLogin();
  const isReady = step === "code" || googleLogin !== null || hasWaited || !about.isPending;

  const page = useRef<ComponentRef<typeof ScrollView>>(null);
  const box = useRef<ComponentRef<typeof TextInput>>(null);
  const isInFront = useFocusInFront(box, Boolean(ended));
  // On a phone the keyboard would be over the button for Google.
  const takesFocus = step === "code" || Platform.OS === "web" || !google;
  const autoFocus = takesFocus && (!ended || isInFront);

  const cleanEmail = email.trim().toLowerCase();
  const emailLooksValid = /^\S+@\S+\.\S+$/.test(cleanEmail);

  async function sendCode() {
    if (!emailLooksValid || busy) return;
    setBusy(true);
    setProblem(null);
    let wait = "";
    const { error } = await authClient.emailOtp
      .sendVerificationOtp({ email: cleanEmail, type: "sign-in" }, { onError: ({ response }) => void (wait = tooMany(response)) })
      .catch(unreached);
    setBusy(false);
    if (error) {
      setProblem(wait || (error.status ? (error.message ?? "Could not send a code.") : UNREACHABLE));
      return;
    }
    rememberPendingLogin(cleanEmail);
    setAgain(step === "code");
    setCode("");
    setStep("code");
  }

  async function logIn() {
    if (code.length < 6 || busy) return;
    setBusy(true);
    setProblem(null);
    let wait = "";
    const { error } = await authClient.signIn
      .emailOtp({ email: cleanEmail, otp: code }, { onError: ({ response }) => void (wait = tooMany(response)) })
      .catch(unreached);
    setBusy(false);
    // On success the session changes and the app moves on by itself.
    if (error) setProblem(wait || (error.status ? "That code did not work. Check it, or have another email sent." : UNREACHABLE));
    else {
      forgetPendingLogin();
      // One that was begun at Google is not needed any more.
      takeSecret();
    }
  }

  async function continueWithGoogle(at: string) {
    setAtGoogle(true);
    setProblem(null);
    await goToGoogle(at).catch(() => setProblem("Google's login did not open. Have a code emailed to you instead."));
    setAtGoogle(false);
  }

  const logInWithGoogle = useEffectEvent(async (body: GoogleLogin) => {
    let wait = "";
    const { error } = await withTimeLimit(LOGIN_WITHIN_MS, (signal) =>
      authClient.$fetch("/sign-in/google", { method: "POST", body, signal, onError: ({ response }) => void (wait = tooMany(response)) }),
    ).catch(unreached);
    if (error) setProblem(wait || (error.status ? (error.message ?? "That login with Google did not work.") : UNREACHABLE));
    else {
      forgetPendingLogin();
      lookAtLogin();
      await new Promise((resolve) => setTimeout(resolve, MOVES_ON_WITHIN_MS));
    }
    letGoogleLoginGo();
  });
  useEffect(() => {
    if (googleLogin) void logInWithGoogle(googleLogin);
  }, [googleLogin]);
  // Whoever logs out right away finds the page as it always is.
  useEffect(() => letGoogleLoginGo, []);

  if (!isReady) return <View style={styles.screen} />;
  return (
    <SafeAreaView style={styles.screen} edges={["top", "left", "right"]}>
      <KeyboardAvoidingView behavior="padding" style={styles.layout}>
        <ScrollView ref={page} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.center} style={wide ? styles.side : styles.form}>
          {!wide ? (
            <View style={styles.cover}>
              <Image source={library} style={StyleSheet.absoluteFill} contentFit="cover" />
              <Brand />
            </View>
          ) : null}
          <View style={styles.card}>
            {wide ? <View style={styles.brand}><Brand size={36} /></View> : null}
            <Text accessibilityRole="header" style={styles.title}>{googleLogin ? "Logging you in" : step === "email" ? "Sign in to your journal" : "Check your email"}</Text>

            {googleLogin ? (
              <ActivityIndicator color={walnut.brass} size="large" style={styles.waiting} />
            ) : step === "email" ? (
              <>
                {saved ? <Text style={styles.hint}>Your note is saved on this phone. Log in to add it to your log.</Text> : null}
                {ended ? <Text style={styles.hint}>Your login has ended. Log in again and go on where you were. What you typed is still there.</Text> : null}
                {google ? (
                  <>
                    <GoogleButton onPress={() => void continueWithGoogle(google)} busy={isAtGoogle} />
                    <View style={styles.or}>
                      <View style={styles.line} />
                      <Text style={styles.label}>or</Text>
                      <View style={styles.line} />
                    </View>
                  </>
                ) : null}
                <Text style={styles.label}>Email</Text>
                <TextInput
                  ref={takesFocus ? box : null}
                  accessibilityLabel="Email"
                  style={styles.input}
                  value={email}
                  onChangeText={setEmail}
                  onSubmitEditing={sendCode}
                  placeholder="you@example.com"
                  placeholderTextColor={walnut.quiet}
                  autoCapitalize="none"
                  autoComplete="email"
                  autoCorrect={false}
                  autoFocus={autoFocus}
                  inputMode="email"
                  returnKeyType="send"
                />
                <Button label="Email me a code" onPress={sendCode} disabled={!emailLooksValid} busy={busy} />
              </>
            ) : (
              <>
                {/* The server sends the same code for as long as it is good, and nothing at all after many in a row. It says neither. */}
                <Text style={styles.hint}>
                  {again
                    ? "Another email was asked for. Use the code in the newest one. It can be the same code as before, and works for 10 minutes."
                    : `If ${cleanEmail} has an account, a 6-digit code is on its way. It works for 10 minutes.`}
                </Text>
                <Text style={styles.label}>Code</Text>
                <TextInput
                  ref={box}
                  accessibilityLabel="Code"
                  style={[styles.input, styles.codeInput]}
                  value={code}
                  onChangeText={(text) => setCode(text.replace(/\D/g, "").slice(0, 6))}
                  onSubmitEditing={logIn}
                  placeholder="000000"
                  placeholderTextColor={walnut.quiet}
                  autoComplete="one-time-code"
                  autoFocus={autoFocus}
                  inputMode="numeric"
                  maxLength={6}
                  returnKeyType="go"
                />
                <Button label="Log in" onPress={logIn} disabled={code.length < 6} busy={busy} />
                <Pressable onPress={sendCode} disabled={busy} accessibilityRole="button" hitSlop={8}>
                  <Text style={styles.link}>Send another email</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    forgetPendingLogin();
                    setStep("email");
                    setProblem(null);
                  }}
                  accessibilityRole="button"
                  hitSlop={8}
                >
                  <Text style={styles.link}>Use a different email</Text>
                </Pressable>
              </>
            )}

            {/* On a phone the keyboard may be where this is. */}
            {problem ? <Text style={styles.problem} onLayout={() => page.current?.scrollToEnd()}>{problem}</Text> : null}
          </View>
        </ScrollView>
        {wide ? <Image source={library} style={styles.scene} contentFit="cover" contentPosition={{ left: "78%" }} /> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Button(props: { label: string; onPress: () => void; disabled: boolean; busy: boolean }) {
  const inactive = props.disabled || props.busy;
  return (
    <Pressable
      onPress={props.onPress}
      disabled={inactive}
      accessibilityRole="button"
      style={({ pressed }) => ({
        backgroundColor: walnut.brass,
        borderRadius: 12,
        paddingVertical: space.md,
        alignItems: "center",
        opacity: inactive ? 0.74 : pressed ? 0.85 : 1,
      })}
    >
      {props.busy ? (
        <ActivityIndicator color={walnut.base} />
      ) : (
        <Text style={{ color: walnut.base, fontSize: 16, fontWeight: "600" }}>{props.label}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: walnut.base },
  layout: { flex: 1, flexDirection: "row" },
  center: { flexGrow: 1, justifyContent: "center", alignItems: "center" },
  side: { width: "45%", maxWidth: 660, flexGrow: 0 },
  scene: { flex: 1, backgroundColor: walnut.edge },
  form: { flex: 1 },
  cover: { width: "100%", aspectRatio: 3, backgroundColor: walnut.base, paddingLeft: space.xl, justifyContent: "center" },
  card: { flexGrow: 1, width: "100%", maxWidth: 470, padding: 30, justifyContent: "center", gap: space.md },
  brand: { marginBottom: space.xxl },
  title: { fontFamily: display, fontSize: 31, lineHeight: 37, letterSpacing: -1, color: walnut.ink, marginBottom: space.lg, overflow: "visible" },
  label: { fontSize: 15, fontWeight: "600", color: walnut.quiet },
  hint: { fontSize: 16, lineHeight: 24, color: walnut.quiet, marginBottom: space.sm },
  waiting: { alignSelf: "flex-start" },
  or: { flexDirection: "row", alignItems: "center", gap: space.md, marginVertical: space.sm },
  line: { flex: 1, height: 1, backgroundColor: walnut.edge },
  input: {
    borderWidth: 1, borderColor: "#95724D", backgroundColor: "#413028", color: walnut.ink,
    borderRadius: 11, paddingHorizontal: space.lg, paddingVertical: 14, fontSize: 17,
    ...(Platform.OS === "web" ? { outlineColor: walnut.brass, outlineOffset: 2 } : {}),
  },
  codeInput: { fontSize: 24, letterSpacing: 6, fontVariant: ["tabular-nums"] },
  link: { color: walnut.brass, fontSize: 15, textAlign: "center", paddingVertical: space.sm },
  problem: { color: "#FFB698", fontSize: 15, lineHeight: 21 },
});
