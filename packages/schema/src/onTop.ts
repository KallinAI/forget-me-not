import type { z } from "zod";
import type { EntryAsOpened, entrySave } from "./days.ts";
import type { thingChange, ThingSays } from "./lists.ts";

/**
 * An entry can change while you have it open to change it yourself: on another
 * screen, or because the assistant got to it just then. Saving it must not undo
 * that. So the app sends along what the entry said when you opened it, and only
 * what you changed about that is changed, on top of what it says by now. The
 * same goes for what is known about somebody or something.
 */

type Save = Omit<z.output<typeof entrySave>, "opened">;
type Link = Save["links"][number];
type Values = NonNullable<Save["tagValues"]>;

/** What you put there and took off, on top of what is there by now. Yours go first, in your order. `sameAs` says what else of the rest gives way to one of yours. */
function both<T>(opened: readonly T[], yours: readonly T[], now: readonly T[], keyOf: (one: T) => string, sameAs = keyOf): T[] {
  const has = (all: readonly T[], one: T, by = keyOf) => all.some((other) => by(other) === by(one));
  const kept = yours.filter((one) => has(now, one) || !has(opened, one));
  return [...kept, ...now.filter((one) => !has(yours, one) && !has(opened, one) && !has(kept, one, sameAs))];
}

/** The same for the single things that are said about one of them. */
function fields<T extends object>(opened: T, yours: T, now: T): T {
  const [before, mine] = [new Map<string, unknown>(Object.entries(opened)), new Map<string, unknown>(Object.entries(yours))];
  const changed = [...new Set([...before.keys(), ...mine.keys()])].filter((key) => JSON.stringify(before.get(key)) !== JSON.stringify(mine.get(key)));
  const all = { ...now, ...Object.fromEntries(changed.map((key) => [key, mine.get(key)])) };
  return Object.fromEntries(Object.entries(all).filter(([, value]) => value !== undefined)) as T;
}

const linkKey = ({ role, thingId }: Link) => `${role} ${thingId}`;

function links(opened: readonly Link[], yours: readonly Link[], now: readonly Link[]): Link[] {
  const its = (all: readonly Link[], link: Link) => all.find((one) => linkKey(one) === linkKey(link));
  // Somebody you put there was with you, whatever came in about them meanwhile.
  return both(opened, yours, now, linkKey, ({ thingId }) => thingId).map((link) => {
    const [mine, there] = [its(yours, link), its(now, link)];
    return mine && there ? { ...link, detail: fields(its(opened, link)?.detail ?? {}, mine.detail, there.detail) } : link;
  });
}

/** What the details of a tag say. Those of one tag belong together, so they are yours as soon as you changed any. */
function values(opened: Values, yours: Values, now: Values): Values {
  const of = (all: Values, tag: string) => all.filter((value) => value.tag.toLowerCase() === tag);
  const said = (all: Values) => JSON.stringify(all.map((value) => `${value.set ?? 0} ${value.detail} ${value.thingId ?? value.words}`.toLowerCase()).sort());
  const tags = [...new Set([...yours, ...now].map(({ tag }) => tag.toLowerCase()))];
  return tags.flatMap((tag) => (said(of(opened, tag)) === said(of(yours, tag)) ? of(now, tag) : of(yours, tag)));
}

type Words = Pick<EntryAsOpened, "title" | "body">;
const linesOf = ({ title, body }: Words) => `${title ?? ""}\n${body ?? ""}`.split("\n").map((line) => line.trim()).filter(Boolean);

/** Nothing anybody wrote gets lost: where both changed the words, it is yours, and then what else was written there meanwhile. */
function words(opened: Words, yours: Words, now: Words): Words {
  const [before, mine] = [linesOf(opened), linesOf(yours)];
  if (before.join("\n") === mine.join("\n")) return { title: now.title, body: now.body };
  const isTitleNew = (now.title ?? null) !== (opened.title ?? null) && (yours.title ?? null) === (opened.title ?? null) && !before.includes(now.title?.trim() ?? "");
  const more = linesOf({ body: now.body }).filter((line) => !before.includes(line) && !mine.includes(line));
  return { title: isTitleNew ? now.title : yours.title, body: [yours.body, more.join("\n")].filter(Boolean).join("\n\n") || null };
}

/** What you changed about an entry, on top of what it says by now. */
export function onTopOf(now: EntryAsOpened, { opened, ...yours }: z.output<typeof entrySave>): Save {
  if (!opened) return yours;
  const ids = (one: { id: string }) => one.id;
  return {
    ...yours,
    ...words(opened, yours, now),
    date: yours.date === opened.date ? now.date : yours.date,
    tags: both(opened.tags, yours.tags, now.tags, (tag) => tag.toLowerCase()),
    ...(yours.tagValues ? { tagValues: values(opened.tagValues ?? [], yours.tagValues, now.tagValues ?? []) } : {}),
    links: links(opened.links, yours.links, now.links),
    noteIds: both(opened.noteIds, yours.noteIds, now.noteIds, String),
    mediaIds: both(opened.mediaIds, yours.mediaIds, now.mediaIds, String),
    ...(yours.photos ? { photos: both(opened.photos ?? [], yours.photos, now.photos ?? [], ids) } : {}),
    ...(yours.events ? { events: both(opened.events ?? [], yours.events, now.events ?? [], ids) } : {}),
  };
}

/** What you changed about a person, place, dish or work, on top of what is known by now. What you took out goes only where it still says that. */
export function thingOnTopOf(now: ThingSays, { opened, name, aliases, tags, data }: z.output<typeof thingChange>): ThingSays {
  if (!opened) return { name, aliases, tags, data };
  const lower = (one: string) => one.toLowerCase();
  const before = Object.fromEntries(Object.entries(opened.data).filter(([key, value]) => data[key] !== undefined || JSON.stringify(now.data[key]) === JSON.stringify(value)));
  return {
    name: name === opened.name ? now.name : name,
    aliases: both(opened.aliases, aliases, now.aliases, lower),
    tags: both(opened.tags, tags, now.tags, lower),
    data: fields(before, data, now.data),
  };
}
