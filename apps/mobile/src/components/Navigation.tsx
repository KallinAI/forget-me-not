import { useQuery } from "@tanstack/react-query";
import { type Href, Link, useGlobalSearchParams, usePathname } from "expo-router";
import { type ComponentRef, type ReactNode, useEffect, useRef, useState } from "react";
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { queue } from "@/capture/queue";
import { api } from "@/lib/api";
import { authClient } from "@/lib/auth";
import { isAnythingUnsaved } from "@/lib/drafts";
import { KIND_HEADINGS, KIND_ORDER, plural } from "@/lib/format";
import { canPickFile } from "@/lib/pickFile";
import { SHARES } from "@/lib/shares";
import { asHeading, caption, space, useTheme, walnut } from "@/lib/theme";
import { useKeyboardVisible } from "@/lib/useBarBelow";
import { useEscape } from "@/lib/useEscape";
import { logOut } from "@/lib/whosePages";
import { Brand, LightSwitch } from "./Brand";
import { Icon, type IconName } from "./Icon";

export function useDesktop() {
  return useWindowDimensions().width >= 1040;
}

const main = [
  { label: "Journal", icon: "book", href: "/" },
  { label: "Search", icon: "search", href: "/log" },
  { label: "Lists", icon: "list", href: "/lists" },
  { label: "Tags", icon: "tag", href: "/tags" },
] as const;

function PrimaryLinks({ compact = false }: { compact?: boolean }) {
  const path = usePathname();
  const params = useGlobalSearchParams();
  return main.map(({ label, icon, href }) => {
    const active = path === href ? !(href === "/log" && params.kind && !compact) :
      (href === "/lists" && path.startsWith("/list/")) || (href === "/tags" && path.startsWith("/tag/"));
    const to = href === "/log" && path !== "/log" ? { pathname: "/log" as const, params: { focus: "1" } } : href;
    return (
      <NavLink
        key={href}
        href={to}
        icon={icon}
        label={label}
        spoken={href === "/log" ? "Search your log" : href === "/tags" ? "Your tags" : label}
        active={active}
        compact={compact}
      />
    );
  });
}

function NavLink({ href, icon, label, spoken, active, compact, count, paper }: {
  href: Href; icon: IconName; label: string; spoken?: string; active?: boolean; compact?: boolean; count?: number; paper?: boolean;
}) {
  const theme = useTheme();
  const [hover, setHover] = useState(false);
  const color = paper ? theme.text : active ? walnut.ink : walnut.quiet;
  const highlighted = active || hover;
  return (
    <Link href={href} asChild>
      <Pressable
        accessibilityLabel={spoken ?? label}
        accessibilityRole="link"
        aria-current={active ? "page" : undefined}
        onHoverIn={() => setHover(true)}
        onHoverOut={() => setHover(false)}
        style={compact ? styles.tab : { ...styles.link, backgroundColor: highlighted ? (paper ? theme.chip : walnut.selected) : "transparent" }}
      >
        <Icon name={icon} color={paper ? theme.warm : highlighted ? walnut.brass : walnut.quiet} size={compact ? 21 : 18} />
        <Text style={[compact ? styles.tabText : styles.linkText, { color: compact && highlighted ? walnut.brass : color }, active && styles.active]}>{label}</Text>
        {count !== undefined ? <Text style={[styles.count, { color: paper ? theme.muted : walnut.quiet }]}>{count}</Text> : null}
      </Pressable>
    </Link>
  );
}

function IndexLinks({ paper = false }: { paper?: boolean }) {
  const filters = useQuery({ queryKey: ["log", "filters"], queryFn: api.logFilters }).data;
  const shared = useQuery({ queryKey: SHARES, queryFn: api.shares }).data?.shares.length ?? 0;
  const path = usePathname();
  const params = useGlobalSearchParams();
  const kinds = KIND_ORDER.filter(kind => filters && filters.kinds[kind] > 0);
  const theme = useTheme();
  if (!kinds.length && !shared) return null;
  return (
    <View style={styles.group}>
      <Text {...asHeading} style={[styles.caption, paper && { color: theme.muted }]}>In your log</Text>
      {filters && kinds.map(kind => (
        <NavLink key={kind} href={{ pathname: "/log", params: { kind } }} icon={kind} label={KIND_HEADINGS[kind]}
          count={filters.kinds[kind]} spoken={`${KIND_HEADINGS[kind]}, ${filters.kinds[kind]}`}
          active={path === "/log" && params.kind === kind} paper={paper} />
      ))}
      {shared > 0 ? <NavLink href="/shared" icon="share" label="Shared pages" spoken={`Shared pages, ${shared}`} count={shared} active={path.startsWith("/shared")} paper={paper} /> : null}
    </View>
  );
}

const UNSAVED = ["Something you wrote or changed is not saved yet", "It is gone when you log out."] as const;

/**
 * What to know before logging out, a title and more about it, or null. Notes that are not sent yet stay on this
 * phone and nobody else gets them, but whoever leaves for good should know. Words that are not saved go.
 */
async function beforeLogOut(): Promise<readonly [title: string, more: string] | null> {
  const left = (await queue.list().catch(() => [])).filter(({ synced }) => !synced).length;
  const isUnsaved = isAnythingUnsaved();
  if (left === 0) return isUnsaved ? UNSAVED : null;
  const stays = `${left === 1 ? "It stays on this phone and is" : "They stay on this phone and are"} sent when you log in here again.`;
  return [`${plural(left, "note is", "notes are")} not sent yet`, isUnsaved ? `${stays}\n\n${UNSAVED.join(". ")}` : stays];
}

function Account({ paper = false }: { paper?: boolean }) {
  const theme = useTheme();
  const email = authClient.useSession().data?.user.email;
  const [asks, setAsks] = useState(false);
  const [busy, setBusy] = useState(false);
  const [didNotGo, setDidNotGo] = useState(false);
  const stay = useRef<ComponentRef<typeof Pressable>>(null);
  const color = paper ? theme.muted : walnut.quiet;
  useEscape(asks || undefined, () => setAsks(false));
  // At the end of a page the question opens out of sight. Whatever gets the focus is brought into sight.
  useEffect(() => {
    if (asks) stay.current?.focus();
  }, [asks]);

  async function leave() {
    setAsks(false);
    setBusy(true);
    setDidNotGo(!(await logOut()));
    setBusy(false);
  }

  async function press() {
    setDidNotGo(false);
    const know = await beforeLogOut();
    if (!know) return leave();
    // A browser has no such window.
    if (Platform.OS === "web") return setAsks(true);
    Alert.alert(
      ...know,
      [
        { text: "Stay logged in", style: "cancel" },
        { text: "Log out", onPress: leave },
      ],
      { cancelable: true },
    );
  }

  const says = asks ? UNSAVED.join(". ") : didNotGo ? "Could not reach the server, so you are still logged in. Check your connection and try again." : null;
  return (
    <View style={[styles.account, paper && { borderTopColor: theme.border }]}>
      <Text style={{ color, fontSize: 13 }} numberOfLines={1}>{email}</Text>
      {says ? <Text style={{ color: paper ? theme.text : walnut.ink, fontSize: 14, lineHeight: 20 }} accessibilityRole="alert">{says}</Text> : null}
      <Pressable onPress={asks ? leave : press} disabled={busy} aria-busy={busy} accessibilityRole="button" hitSlop={6} style={styles.logout}>
        <Icon name="logout" size={16} color={color} />
        <Text style={{ color, fontSize: 14 }}>{asks ? "Yes, log out" : busy ? "Logging out…" : "Log out"}</Text>
      </Pressable>
      {/* Where the button was, so that a second click by mistake does no harm. */}
      {asks ? (
        <Pressable ref={stay} onPress={() => setAsks(false)} accessibilityRole="button" hitSlop={6} style={styles.stay}>
          <Text style={{ color, fontSize: 14 }}>Stay logged in</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Tools({ paper = false }: { paper?: boolean }) {
  const path = usePathname();
  return (
    <View style={styles.group}>
      <NavLink href="/connections" icon="connections" label="Connections" spoken="Open connections" active={path === "/connections"} paper={paper} />
      {canPickFile ? <NavLink href="/import" icon="transfer" label="Import and export" spoken="Open import and export" active={path === "/import"} paper={paper} /> : null}
    </View>
  );
}

export function SmallIndex() {
  return (
    <View style={styles.group}>
      <IndexLinks paper />
      <Tools paper />
      <Account paper />
    </View>
  );
}

function Sidebar() {
  const { top, bottom } = useSafeAreaInsets();
  return (
    <ScrollView role="navigation" style={styles.sidebar} contentContainerStyle={[styles.rail, { paddingTop: top + 26, paddingBottom: bottom + 20 }]}>
      <View style={styles.logo}><Brand size={25} narrow /></View>
      <View style={styles.group}><PrimaryLinks /></View>
      <IndexLinks />
      <View style={styles.space} />
      <Tools />
      <View style={styles.light}><LightSwitch label /></View>
      <Account />
    </ScrollView>
  );
}

function Tabs() {
  const { bottom } = useSafeAreaInsets();
  if (useKeyboardVisible()) return null;
  return (
    <View role="navigation" style={[styles.tabs, { paddingBottom: bottom + 5 }]}>
      <PrimaryLinks compact />
    </View>
  );
}

/** Keep the navigator mounted when rotating or resizing a window with a draft open. */
export function Navigation({ loggedIn, children }: { loggedIn: boolean; children: ReactNode }) {
  const desktop = useDesktop();
  const path = usePathname();
  // In a browser it is on every page, like the sidebar: one that was opened by its address has nothing to go back to.
  const tabs = Platform.OS === "web" || main.some(item => item.href === path);
  return (
    <View style={styles.layout}>
      {desktop && loggedIn ? <Sidebar /> : null}
      <View style={styles.page}>
        <View role="main" style={styles.fill}>{children}</View>
        {!desktop && loggedIn && tabs ? <Tabs /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  layout: { flex: 1, flexDirection: "row", backgroundColor: walnut.base },
  page: { flex: 1, minWidth: 0 },
  fill: { flex: 1 },
  sidebar: { width: 224, flexGrow: 0, flexShrink: 0, backgroundColor: walnut.base, borderRightWidth: 1, borderRightColor: walnut.edge },
  rail: { flexGrow: 1, paddingHorizontal: 15, gap: 22 },
  logo: { paddingLeft: 11, paddingBottom: 18, borderBottomColor: walnut.edge, borderBottomWidth: 1 },
  group: { gap: 3 },
  caption: { ...caption, color: walnut.brass, paddingHorizontal: space.md, marginBottom: 7 },
  link: { flexDirection: "row", alignItems: "center", gap: space.md, borderRadius: 9, paddingHorizontal: space.md, minHeight: 43, paddingVertical: 8 },
  linkText: { fontSize: 15, lineHeight: 20, flex: 1 },
  active: { fontWeight: "600" },
  count: { fontSize: 13, fontVariant: ["tabular-nums"] },
  space: { flex: 1 },
  account: { paddingTop: 17, paddingHorizontal: space.md, gap: space.sm, borderTopColor: walnut.edge, borderTopWidth: 1, alignItems: "flex-start" },
  logout: { flexDirection: "row", gap: space.sm, alignItems: "center", paddingVertical: space.xs },
  stay: { paddingLeft: 16 + space.sm, paddingVertical: space.xs },
  light: { alignItems: "flex-start", paddingLeft: space.md, marginVertical: -14 },
  tabs: { flexDirection: "row", justifyContent: "space-evenly", paddingTop: 5, backgroundColor: walnut.base, borderTopColor: walnut.edge, borderTopWidth: 1 },
  tab: { alignItems: "center", justifyContent: "center", flex: 1, minHeight: 51, gap: 4 },
  tabText: { fontSize: 12 },
});
