import { type aboutPhotos, PHOTOS_SOURCE } from "@forget-me-not/schema";
import { and, eq, exists, inArray, isNull, notExists, sql, type SQLWrapper } from "drizzle-orm";
import type { z } from "zod";
import { freshId } from "./assist/match.ts";
import { knownFaces, setFace } from "./connect/connections.ts";
import { placesAt } from "./connect/photos.ts";
import type { DbOrTx } from "./db/client.ts";
import { entries, entryEvents, entryLinks, entryPhotos, entrySources, type GivenByHand, importRecords, notes, photoGroups, type ShownInPhotos, tagDetails, taggings, taggingValues, tags, things } from "./db/schema.ts";
import { photosTakenOff } from "./photosOff.ts";
import { addThings, tagTarget, townAmong } from "./things.ts";

/**
 * What a note about old photos gets from them: the photos themselves, who is in
 * them, where that was, and the tags you put on. It is kept with the group they
 * were in (connect/queue.ts), and goes on the entry of the note whenever that is
 * made, next to what your words say. Your words stay your own.
 *
 * What you put on an entry that you wrote or changed by hand (byHand.ts) goes on
 * it in the same way.
 *
 * Every function here is scoped to one owner. Nothing reads or writes across accounts.
 */

type Group = typeof photoGroups.$inferSelect;

const PLACE = "place:";
/** How one of your places goes among the places of a group. A town goes by the key it has in the photo import. */
export const placeKey = (placeId: string) => `${PLACE}${placeId}`;

const norm = (text: unknown) => (typeof text === "string" ? text.trim().toLowerCase() : "");

/**
 * Ties a note that has just arrived to the photos it is about. When those are
 * not there any more, or were written about on another device a moment ago, it
 * is a note of that day like any other.
 */
export async function claimGroup(tx: DbOrTx, ownerId: string, noteId: string, about: z.output<typeof aboutPhotos>): Promise<void> {
  const [group] = await tx.select().from(photoGroups).where(and(eq(photoGroups.id, about.group), eq(photoGroups.ownerId, ownerId))).for("update");
  if (!group || group.state === "done") return;

  const faces = await knownFaces(tx, ownerId, group.people.map(({ id }) => id));
  const there = group.people.filter(({ id }) => about.people.includes(id));
  for (const { id: immichId, name } of there) {
    if (faces.has(immichId) || !about.newPeople.includes(immichId)) continue;
    // Who it could be was asked. This is someone else, whatever the name.
    const person = { id: freshId(noteId, `face|${immichId}`), kind: "person" as const, name: name.slice(0, 200) };
    await addThings(tx, ownerId, [{ ...person, allowSameName: true }]);
    await setFace(tx, ownerId, immichId, person.id);
    faces.set(immichId, person);
  }

  const mine = await tx.select({ id: things.id, kind: things.kind, name: things.name, aliases: things.aliases, placeId: things.placeId, data: things.data }).from(things).where(and(eq(things.ownerId, ownerId), eq(things.kind, "place")));
  const town = group.town && (await townIn(tx, ownerId, group.town, mine));
  const around = group.spot ? placesAt(group.spot, mine).map(({ id }) => id) : [];
  const where = around.filter((id) => about.where.includes(placeKey(id)));
  if (group.town && about.where.includes(group.town.key)) where.push(town ?? (await addTown(tx, ownerId, group.town)));

  const tagged = await replaceImported(tx, ownerId, group, new Set([...[...faces.values()].map(({ id }) => id), ...around, ...(town ? [town] : [])]));
  const shown: ShownInPhotos = {
    links: [
      ...new Map(there.flatMap(({ id }) => faces.get(id)?.id ?? []).map((thingId) => [thingId, { role: "with" as const, thingId, detail: { medium: "in_person" as const } }])).values(),
      ...where.map((thingId) => ({ role: "at" as const, thingId, detail: {} })),
    ],
    tags: [...about.tags, ...tagged],
    photos: group.photos,
  };
  await tx.update(photoGroups).set({ state: "done", laterAt: null, noteId, shown }).where(eq(photoGroups.id, group.id));
  // It is about these photos, so it stays an entry by itself.
  await tx.update(notes).set({ alone: true }).where(eq(notes.id, noteId));
}

type Town = NonNullable<Group["town"]>;
interface MyPlace {
  id: string;
  kind: "person" | "place" | "dish" | "work";
  name: string;
  aliases: string[];
  placeId: string | null;
  data: Record<string, unknown>;
}

/** Which of your places a town is: what the photo import took it for, or the one town of that name. */
async function townIn(tx: DbOrTx, ownerId: string, town: Town, mine: readonly MyPlace[]): Promise<string | null> {
  const [before] = await tx
    .select({ id: importRecords.targetId })
    .from(importRecords)
    .where(and(eq(importRecords.ownerId, ownerId), eq(importRecords.source, PHOTOS_SOURCE), eq(importRecords.type, "thing"), eq(importRecords.sourceId, `town:${town.key}`)));
  const made = mine.find(({ id }) => id === before?.id || id === townId(ownerId, town));
  return (made ?? townAmong(mine, town))?.id ?? null;
}

const townId = (ownerId: string, { key }: Town) => freshId(ownerId, `town|${key}`);

async function addTown(tx: DbOrTx, ownerId: string, town: Town): Promise<string> {
  const id = townId(ownerId, town);
  const [latitude, longitude] = [town.center.latitude, town.center.longitude].map((degrees) => Number(degrees.toFixed(4)));
  const data = { category: "city", latitude, longitude, ...(town.region ? { region: town.region } : {}), ...(town.country ? { country: town.country } : {}) };
  // Whatever else goes by that name is somewhere else, or no town.
  await addThings(tx, ownerId, [{ id, kind: "place", name: town.name, data, allowSameName: true }]);
  return id;
}

/**
 * An entry the photo import made of these photos has no words, only who and
 * where. The one you write takes its place, and gets the tags you put on it,
 * which are the answer. When it says something more than these photos do, it
 * keeps that, with the photos that are left.
 */
async function replaceImported(tx: DbOrTx, ownerId: string, { photoIds }: Group, said: ReadonlySet<string>): Promise<string[]> {
  const isIn = and(eq(entryPhotos.entryId, entries.id), sql`${entryPhotos.immichId} = any(${sql.param(photoIds)}::uuid[])`);
  const its = await tx
    .select({ id: entries.id })
    .from(entries)
    .where(
      and(
        eq(entries.ownerId, ownerId),
        eq(entries.source, PHOTOS_SOURCE),
        isNull(entries.title),
        isNull(entries.body),
        exists(tx.select({ id: entryPhotos.immichId }).from(entryPhotos).where(isIn)),
        notExists(tx.select({ id: entrySources.id }).from(entrySources).where(eq(entrySources.entryId, entries.id))),
        notExists(tx.select({ id: entryEvents.eventId }).from(entryEvents).where(eq(entryEvents.entryId, entries.id))),
        notExists(tx.select({ id: taggingValues.id }).from(taggingValues).where(and(eq(taggingValues.targetType, "entry"), eq(taggingValues.targetId, entries.id)))),
      ),
    )
    .for("update");
  if (its.length === 0) return [];
  const ids = its.map(({ id }) => id);
  const tagged = await tx.selectDistinct({ name: tags.name }).from(taggings).innerJoin(tags, eq(tags.id, taggings.tagId)).where(and(eq(taggings.targetType, "entry"), inArray(taggings.targetId, ids)));
  const links = await tx.select({ entryId: entryLinks.entryId, thingId: entryLinks.thingId }).from(entryLinks).where(inArray(entryLinks.entryId, ids));
  const more = new Set(links.filter(({ thingId }) => !said.has(thingId)).map(({ entryId }) => entryId));
  const gone = ids.filter((id) => !more.has(id));
  if (gone.length > 0) {
    await tx.delete(taggings).where(and(eq(taggings.targetType, "entry"), inArray(taggings.targetId, gone)));
    await tx.delete(entries).where(inArray(entries.id, gone));
  }
  if (more.size > 0) await tx.delete(entryPhotos).where(and(inArray(entryPhotos.entryId, [...more]), sql`${entryPhotos.immichId} = any(${sql.param(photoIds)}::uuid[])`));
  return tagged.map(({ name }) => name);
}

export interface Shown extends ShownInPhotos {
  /** Which of all your places are towns: someone can be at one and at a place in it. */
  towns: ReadonlySet<string>;
  /** The note is about old photos, and whoever it names was there. */
  aboutPhotos: boolean;
  /** Only when you put all of it on the entry by hand. */
  byHand: ByHand | null;
}

/** What else you put on an entry by hand, and what you took off it. */
export interface ByHand extends Pick<GivenByHand, "title" | "body" | "events" | "off"> {
  /** By the names that tags and details have by now. */
  values: (GivenByHand["values"][number] & { tag: string; detail: string })[];
  detailed: string[];
}

/** Whether you took that off the entry. Then nobody puts it there again, whatever your words say. */
export const isTakenOff = (shown: Shown | null, { id, kind, name }: GivenByHand["off"][number]): boolean =>
  shown?.byHand?.off.some((one) => one.id === id || (one.kind === kind && norm(one.name) === norm(name))) === true;

/** The words of an entry as those of its note. */
export const asWords = ({ title, body }: { title: string | null; body: string | null }) => [title, body].filter(Boolean).join("\n\n");

/** Whether a note is only there for an entry that you wrote by hand, and is not shown as one. By its `given`. */
export const isBehind = (given: SQLWrapper) => sql<boolean>`(${given} is not null and not ${given} ? 'entry')`;

/** Whether the entry of a note has no whole date. Then the note's day is only when it was written, or the one the entry had before. By its `given`. */
export const isOfNoDay = (given: SQLWrapper) => sql<boolean>`(${given} is not null and ${given} ? 'date')`;

/** What there is on the entry of a note besides what its words say: what its photos show, or what you put there by hand. Null when there is no such thing. */
export async function shownIn(tx: DbOrTx, ownerId: string, noteId: string): Promise<Shown | null> {
  const [found] = await tx
    .select({ shown: photoGroups.shown, group: photoGroups.id, given: notes.given, text: notes.text, tagsOff: notes.tagsOff })
    .from(notes)
    .leftJoin(photoGroups, eq(photoGroups.noteId, notes.id))
    .where(and(eq(notes.id, noteId), eq(notes.ownerId, ownerId)));
  const its = found?.given ? { ...found.given, tags: [] } : found?.shown;
  if (!found || !its) return null;
  const { links, tags: put, photos } = its;
  const { given } = found;
  // Once the note itself says something else, there is no telling which of it is the title.
  const isAsPut = given !== null && (given.entry !== undefined || asWords(given) === found.text);
  const mine = await tx.select({ id: things.id, isTown: sql<boolean>`${things.kind} = 'place' and ${things.data} ->> 'category' is not distinct from 'city'` }).from(things).where(eq(things.ownerId, ownerId));
  const isThere = (id: string | null) => id === null || mine.some((thing) => thing.id === id);
  const off = found.tagsOff.map(norm);
  const takenOff = await photosTakenOff(tx, ownerId);
  const names = given && given.detailed.length > 0 ? await tx.select({ name: tags.name }).from(tags).where(and(eq(tags.ownerId, ownerId), inArray(tags.id, given.detailed))) : [];
  return {
    // Two people who became one are there once.
    links: links.filter(({ role, thingId }, at) => isThere(thingId) && links.findIndex((one) => one.role === role && one.thingId === thingId) === at),
    tags: put.filter((tag) => !off.includes(norm(tag))),
    photos: photos.filter(({ id }) => !takenOff.has(id)),
    towns: new Set(mine.flatMap(({ id, isTown }) => (isTown ? [id] : []))),
    aboutPhotos: found.group !== null,
    byHand: given && { ...given, ...(isAsPut ? {} : { title: null, body: null }), values: (await valuesNow(tx, ownerId, given.values)).filter(({ thingId }) => isThere(thingId)), detailed: names.map(({ name }) => norm(name)) },
  };
}

/** What you said for the details of tags. Those that are gone say nothing any more. */
async function valuesNow(tx: DbOrTx, ownerId: string, values: GivenByHand["values"]): Promise<ByHand["values"]> {
  if (values.length === 0) return [];
  const known = await tx
    .select({ id: tagDetails.id, detail: tagDetails.name, tag: tags.name })
    .from(tagDetails)
    .innerJoin(tags, and(eq(tags.id, tagDetails.tagId), eq(tags.ownerId, ownerId)))
    .where(inArray(tagDetails.id, values.map(({ detailId }) => detailId)));
  return values.flatMap((value) => {
    const its = known.find(({ id }) => id === value.detailId);
    return its ? [{ ...value, tag: its.tag, detail: its.detail }] : [];
  });
}

/** Puts that on the entry of a note, which so far has nothing but your words and the tags you put there. */
export async function putShown(tx: DbOrTx, ownerId: string, noteId: string, entryId: string): Promise<void> {
  const shown = await shownIn(tx, ownerId, noteId);
  if (!shown) return;
  if (shown.links.length > 0) await tx.insert(entryLinks).values(shown.links.map(({ role, thingId, detail }, position) => ({ entryId, role, thingId, detail, position })));
  if (shown.photos.length > 0) {
    await tx
      .insert(entryPhotos)
      .values(shown.photos.map(({ id, kind, takenAt, latitude, longitude }) => ({ entryId, immichId: id, kind, takenAt: new Date(takenAt), lat: latitude, lng: longitude })))
      .onConflictDoNothing();
  }
  await tagTarget(tx, ownerId, "entry", entryId, shown.tags);
  const { events = [], values = [] } = shown.byHand ?? {};
  if (events.length > 0) await tx.insert(entryEvents).values(events.map(({ id, title, startsAt }) => ({ entryId, eventId: id, title, startsAt: startsAt === null ? null : new Date(startsAt) })));
  if (values.length === 0) return;
  const its = await tx
    .select({ id: tagDetails.id, tagId: tagDetails.tagId })
    .from(tagDetails)
    .innerJoin(taggings, and(eq(taggings.tagId, tagDetails.tagId), eq(taggings.targetType, "entry"), eq(taggings.targetId, entryId)))
    .where(inArray(tagDetails.id, values.map(({ detailId }) => detailId)));
  const rows = values.flatMap(({ detailId, thingId, words, set }, position) => its.filter(({ id }) => id === detailId).map(({ tagId }) => ({ tagId, detailId, targetType: "entry" as const, targetId: entryId, thingId, words, set, position })));
  if (rows.length > 0) await tx.insert(taggingValues).values(rows);
}
