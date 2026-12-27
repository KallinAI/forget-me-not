import { MOST_TAG_VALUES } from "@forget-me-not/schema";
import { inOwnWords } from "../placing.ts";
import type { ByHand, Shown } from "../shown.ts";
import type { Save } from "./change.ts";
import { mergedDetail, once } from "./join.ts";
import { type BuiltLink, type KnownThing, nameKey, nearlyCalled, nearNames, norm } from "./match.ts";
import type { NotePart } from "./readNote.ts";

/**
 * A note about old photos: what your words say and what the photos show, put
 * together by rules. And an entry that you wrote by hand: what your words say,
 * and what you put there yourself. No database.
 */

/** A name means the one in the photos, or the one you put there, when that is the only one there who could go by it. What you answered for that day counts for more. */
export function namedByPhotos({ links }: Shown, parts: readonly Pick<NotePart, "links">[], mine: readonly KnownThing[], decided: Record<string, string>): Record<string, string> {
  const there = mine.filter(({ id }) => links.some(({ thingId }) => thingId === id));
  const settled: Record<string, string> = {};
  for (const { role, kind: its, name } of parts.flatMap((part) => part.links)) {
    const kind = role === "with" ? "person" : role === "at" ? "place" : its;
    if (kind !== "person" && kind !== "place") continue;
    const want = { kind, name, placeId: null };
    const [only, another] = new Set([...nearNames(there, want), ...nearlyCalled(there, want)]);
    if (only && !another) settled[nameKey(want)] = only.id;
  }
  return { ...settled, ...decided };
}

const unique = <T>(values: readonly T[], keyOf: (value: T) => string) => [...new Map(values.map((value) => [keyOf(value), value])).values()];

/** What parts say for the details of their tags, each thing by itself: who gave the one did not give the other. */
function apart(all: readonly NonNullable<Save["tagValues"]>[]): NonNullable<Save["tagValues"]> {
  const sets = all.flatMap((its) => [...Map.groupBy(its, ({ tag, set = 0 }) => `${tag} ${set}`).values()]);
  return unique(sets, (its) => JSON.stringify(its.map(({ set: _, ...value }) => value))).flatMap((its, set) => its.map((value) => ({ ...value, set })));
}

/** The parts of a note as one entry with all of its words: one group of photos is one entry, however much there is to tell. */
export function asOne([first, ...others]: readonly [Save, ...Save[]], words: string): Save {
  if (others.length === 0) return first;
  const all = [first, ...others];
  return {
    ...first,
    ...inOwnWords(words),
    tags: unique(all.flatMap(({ tags }) => tags), norm),
    links: once(all.flatMap(({ links }) => links)),
    newThings: unique(all.flatMap(({ newThings }) => newThings), ({ id }) => id),
    tagValues: apart(all.map(({ tagValues = [] }) => tagValues)),
  };
}

/** Adds what the photos show. Who is in them was there, however the words put it, and a place you name counts for more than one that is only near. */
export function withShown(save: Save, { links, tags, photos, towns }: Shown): Save {
  const isExact = ({ role, thingId }: Save["links"][number]) => role === "at" && !towns.has(thingId);
  const says = save.links.some(isExact);
  const missing = tags.filter((tag) => !save.tags.some((one) => norm(one) === norm(tag)));
  return {
    ...save,
    links: once([...save.links, ...links.filter((link) => !(says && isExact(link)))]).slice(0, 60),
    tags: [...save.tags.slice(0, 30 - missing.length), ...missing],
    photos,
  };
}

type Link = Save["links"][number];

/**
 * Who and what takes the place of a slip that you put right (writtenSince.ts):
 * Celia, on the entry and in what its tags say, wherever "Celai" was. What was
 * had at a place that was meant goes along. As long as it has to be asked which
 * one is meant, nobody is there. A slip that nothing takes the place of stays.
 */
export function inPlaceOf(slips: readonly KnownThing[], onIt: readonly Link[], known: readonly KnownThing[], found: readonly BuiltLink[], isRight: (before: readonly string[], now: string) => boolean) {
  const meant = new Map(slips.flatMap((slip) => found.filter(({ said, link }) => link.thing.kind === slip.kind && isRight([slip.name, ...slip.aliases], said)).slice(0, 1).map((one) => [slip.id, one] as const)));
  for (const { id, kind, name, placeId } of known) {
    if (kind !== "dish" || placeId === null || !meant.has(placeId) || !onIt.some(({ thingId }) => thingId === id)) continue;
    const same = found.find(({ link: { thing } }) => thing.kind === "dish" && norm(thing.name) === norm(name));
    if (same) meant.set(id, same);
  }
  const now = (id: string) => {
    const one = meant.get(id);
    return one && !one.candidates ? one.link.thing.id : null;
  };
  return {
    link: <T extends { thingId: string }>(link: T): T[] => {
      const thingId = now(link.thingId);
      return !meant.has(link.thingId) ? [link] : thingId === null ? [] : [{ ...link, thingId }];
    },
    value: <T extends { thingId: string | null; words: string | null }>(value: T): T => {
      const one = value.thingId === null ? undefined : meant.get(value.thingId);
      const thingId = value.thingId === null ? null : now(value.thingId);
      return one ? { ...value, thingId, words: thingId === null ? one.said : null } : value;
    },
  };
}

/**
 * Adds what your words say to an entry that you wrote by hand. What you put
 * there stays the way you put it, and what is found about one of those is only
 * added to it. `now` is the entry as it is: it keeps a title it has, and what it
 * has from photos and the calendar until those are looked at again.
 */
export function withGiven(save: Save, links: readonly Link[], byHand: ByHand, now: { title: string | null; links: readonly Link[] }): Save {
  const isIn = (all: readonly Link[], { thingId }: Link) => all.some((other) => other.thingId === thingId);
  const yours = links.map((link) => {
    const found = save.links.find(({ role, thingId }) => role === link.role && thingId === link.thingId);
    return { ...link, detail: found ? mergedDetail(found.detail, link.detail) : link.detail };
  });
  const found = save.links.filter((link) => !isIn(yours, link));
  const outside = now.links.filter((link) => link.detail.from !== undefined && !isIn([...yours, ...found], link));
  const all = [...yours, ...found, ...outside].slice(0, 60);
  const values: NonNullable<Save["tagValues"]> = [
    ...byHand.values.map(({ tag, detail, thingId, words, set }) => ({ tag, detail, ...(thingId ? { thingId } : { words: words ?? "" }), set })),
    ...(save.tagValues ?? []).filter(({ tag }) => !byHand.detailed.includes(norm(tag))),
  ];
  const used = new Set([...all.map(({ thingId }) => thingId), ...values.flatMap(({ thingId }) => thingId ?? [])]);
  const isUsed = ({ id }: { id: string }) => used.has(id) || save.newThings.some((dish) => dish.placeId === id && used.has(dish.id));
  // A short note is its own title. Here you said yourself what is the title and what is not.
  const isPut = byHand.title !== null || byHand.body !== null;
  const made = save.body === null ? null : save.title;
  return {
    ...save,
    ...(isPut ? { title: byHand.title ?? now.title ?? made, body: byHand.body } : {}),
    links: all,
    newThings: save.newThings.filter(isUsed),
    tagValues: values.slice(0, MOST_TAG_VALUES),
  };
}
