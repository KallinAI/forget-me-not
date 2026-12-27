import { addDays, type EntryDTO } from "@forget-me-not/schema";
import { and, eq, inArray, sql } from "drizzle-orm";
import { isFamily } from "./assist/relations.ts";
import { changeImmich, homesKept, lookAgain, type OpenImmich } from "./connect/connections.ts";
import { type Home, homeIn, LOOK_BACK_DAYS, withHome } from "./connect/home.ts";
import { ImmichProblem } from "./connect/immich.ts";
import { distance, middle, type Point, pointOf, SAME_SPOT_M } from "./connect/stops.ts";
import type { Db, DbOrTx } from "./db/client.ts";
import { things } from "./db/schema.ts";
import { GOOGLE_PLACE } from "./import/timeline.ts";

/**
 * Where your places are, which they learn from photos. From then on every photo
 * from there may say that you were at that place, so a wrong spot is worse than
 * none. What an entry names may have come from somewhere else than its photos:
 * the varnish from the shop, on a kayak at the lake.
 *
 * Every function here is scoped to one owner. Nothing reads or writes across accounts.
 */

/** Somewhere you were on so many other days, which nobody called by the name of that place, is most likely called something else. */
const OFTEN = 6;
/** On so many days with photos from there it was named, and then it is there after all. */
const NAMED = 2;
/** Where you live is looked up so often. */
const HOMES_LAST_MS = 7 * 86_400_000;

const SOMEBODYS = /^(.+?)['’]s?(\s+(?:house|home|place|apartment|apt|flat|condo|cabin|cottage|farm))?$/iu;
/** "Mom and Dad's", "Omar's place", "my parents' house": where you stay with somebody, and nothing that was brought there. */
function isSomebodys(name: string): boolean {
  const [, whose, house] = SOMEBODYS.exec(name.trim()) ?? [];
  return whose !== undefined && (house !== undefined || whose.split(/\s+(?:and|&)\s+/iu).every(isFamily));
}

const HOME = /^(?:(?:my|our|the)\s+)?(?:home|house|place|apartment|apt|flat|condo)$/iu;
/** Whether a place is called your home, whatever you said of it otherwise. */
export const isHome = ({ name, data }: { name: string; data: Record<string, unknown> }): boolean => data.category === "home" || (data.category === undefined && HOME.test(name.trim()));

/** A whole town has a point on the map too, but nobody is "at" it. */
const isNoTown = sql`${things.data} ->> 'category' is distinct from 'city'`;
const spotOf = ({ latitude, longitude }: Record<string, unknown>): Point | null => (typeof latitude === "number" && typeof longitude === "number" ? { latitude, longitude } : null);

/** Whether a spot is where you live or work, as far as your photos or your log say so. */
async function isRoutine(tx: DbOrTx, ownerId: string, spot: Point): Promise<boolean> {
  const mine = await tx.select({ data: things.data }).from(things).where(and(eq(things.ownerId, ownerId), eq(things.kind, "place"), sql`${things.data} -> 'routine' = 'true'::jsonb`));
  return [...(await homesKept(tx, ownerId)), ...mine.flatMap(({ data }) => spotOf(data) ?? [])].some((one) => distance(one, spot) <= SAME_SPOT_M);
}

/** Whether you are often at a spot without a word of this place: going by the photos of your entries, your places there, where you wrote notes, and the old photos you have not told about. */
async function isElsewhere(tx: DbOrTx, ownerId: string, placeId: string, spot: Point): Promise<boolean> {
  const { rows } = await tx.execute<{ day: string; latitude: number; longitude: number; named: boolean }>(sql`
    with named as (
      select distinct e.day from entry_links as l join entries as e on e.id = l.entry_id where l.thing_id = ${placeId} and l.role = 'at' and e.status = 'confirmed' and e.day is not null)
    select distinct its.day::text as day, its.lat as latitude, its.lng as longitude, its.day in (select day from named) as named
    from (
      select e.day, p.lat, p.lng from entry_photos as p join entries as e on e.id = p.entry_id where e.owner_id = ${ownerId} and e.status = 'confirmed'
      union all
      select e.day, (t.data ->> 'latitude')::float8, (t.data ->> 'longitude')::float8
      from entry_links as l join entries as e on e.id = l.entry_id join things as t on t.id = l.thing_id
      where e.owner_id = ${ownerId} and e.status = 'confirmed' and l.role = 'at' and t.data ? 'latitude' and t.data ->> 'category' is distinct from 'city'
      union all
      select n.day, n.lat, n.lng from notes as n where n.owner_id = ${ownerId} and n.status <> 'dismissed'
      union all
      select g.day, (g.spot ->> 'latitude')::float8, (g.spot ->> 'longitude')::float8 from photo_groups as g where g.owner_id = ${ownerId}
    ) as its
    where its.day is not null and its.lat between ${spot.latitude - 0.01}::float8 and ${spot.latitude + 0.01}::float8`);
  const there = rows.filter((one) => distance(one, spot) <= SAME_SPOT_M);
  const days = (named: boolean) => new Set(there.flatMap((one) => (one.named === named ? [one.day] : []))).size;
  return days(false) >= OFTEN && days(true) < NAMED;
}

/**
 * A place learns where it is from the photos of the first entry at it that has
 * any, so that a later stop there can suggest it. What it already knows is
 * never changed, and photos from all over town teach it nothing. The town it is
 * in may be on the entry too, but with two places there is no telling which. It
 * is no change of yours, so `updated_at` stays.
 */
export async function learnWhere(tx: DbOrTx, ownerId: string, placeIds: readonly string[], photos: readonly { latitude: number | null; longitude: number | null }[]): Promise<void> {
  const points = photos.map(pointOf).filter((point) => point !== null);
  const center = middle(points);
  if (placeIds.length === 0 || !center || points.some((point) => distance(point, center) > SAME_SPOT_M)) return;
  const its = await tx.select({ id: things.id, name: things.name, data: things.data }).from(things).where(and(eq(things.ownerId, ownerId), inArray(things.id, [...placeIds]))).for("update");
  const [place, another] = its.filter(({ data }) => data.category !== "city");
  if (!place || another || place.data.latitude !== undefined || place.data.longitude !== undefined) return;
  // Home and work are where you are most days, and are called that.
  const isYours = place.data.routine === true || isHome(place);
  if (!isYours && ((await isRoutine(tx, ownerId, center)) || (!isSomebodys(place.name) && (await isElsewhere(tx, ownerId, place.id, center))))) return;
  const round = (degrees: number) => Math.round(degrees * 1e6) / 1e6;
  await tx
    .update(things)
    .set({ data: { ...place.data, latitude: round(center.latitude), longitude: round(center.longitude) }, updatedAt: sql`${things.updatedAt}` })
    .where(eq(things.id, place.id));
}

/**
 * You took a place off an entry that only the photos had put there. So it is not
 * where they were taken, and no other photo from there is to say so. When you
 * put another in its place, both may be right there, next door to each other,
 * but no shop is in somebody's cabin. Where a phone was, going by a Timeline, is
 * known for sure.
 */
export async function forgetWhere(tx: DbOrTx, ownerId: string, before: EntryDTO, now: EntryDTO): Promise<void> {
  const at = ({ links }: EntryDTO) => links.filter(({ role }) => role === "at");
  const off = at(before).filter(({ detail, thing }) => detail.from === "photos" && !at(now).some((link) => link.thing.id === thing.id));
  if (off.length === 0) return;
  const left = at(now).map(({ thing }) => thing.id);
  const others = left.length === 0 ? [] : await tx.select({ name: things.name, data: things.data }).from(things).where(and(inArray(things.id, left), isNoTown));
  const isAHouse = (place: (typeof others)[number]) => isHome(place) || isSomebodys(place.name);
  if (others.every(isAHouse) && (await forget(tx, ownerId, off.map(({ thing }) => thing.id)))) await lookAgain(tx, ownerId);
}

/** False when none of them had a spot to forget. */
async function forget(tx: DbOrTx, ownerId: string, placeIds: readonly string[]): Promise<boolean> {
  if (placeIds.length === 0) return false;
  const gone = await tx
    .update(things)
    .set({ data: sql`${things.data} - 'latitude' - 'longitude'`, updatedAt: sql`${things.updatedAt}` })
    .where(and(eq(things.ownerId, ownerId), inArray(things.id, [...placeIds]), sql`${things.data} ? 'latitude'`, isNoTown, sql`not exists (select 1 from thing_ids as i where i.thing_id = ${things.id} and i.source = ${GOOGLE_PLACE})`))
    .returning({ id: things.id });
  return gone.length > 0;
}

/**
 * Where you live and lived, going by your photos (connect/home.ts). That is
 * looked up in them once a week. When they cannot be read just now, what was
 * known before will do. It is kept with your key and goes with it.
 */
export async function homesOf(db: Db, ownerId: string, { immich, key, userId, homes }: OpenImmich, now: Date): Promise<Home[]> {
  const known = homes?.its ?? [];
  if (!key || (homes && Math.abs(now.getTime() - Date.parse(homes.at)) < HOMES_LAST_MS)) return known;
  const today = now.toISOString().slice(0, 10);
  try {
    const its = withHome(known, homeIn(await immich.photosOn(key, userId, addDays(today, -LOOK_BACK_DAYS), today)));
    const fresh = its.length > known.length ? its.at(-1) : undefined;
    await db.transaction(async (tx) => {
      const isKept = await changeImmich(tx, ownerId, (data) => (data.userId === userId ? { ...data, homes: { at: now.toISOString(), its } } : data));
      if (!isKept || !fresh) return;
      // Before that was known, whatever you brought home may have been taken for where you were.
      const mine = await tx.select({ id: things.id, name: things.name, data: things.data }).from(things).where(and(eq(things.ownerId, ownerId), eq(things.kind, "place"), isNoTown));
      const isThere = (spot: Point | null) => spot !== null && distance(spot, fresh) <= SAME_SPOT_M;
      await forget(tx, ownerId, mine.flatMap((place) => (isThere(spotOf(place.data)) && place.data.routine !== true && !isHome(place) ? [place.id] : [])));
      // Photos from there say something else now, whatever day they are from.
      await lookAgain(tx, ownerId);
    });
    return its;
  } catch (error) {
    if (error instanceof ImmichProblem) return known;
    throw error;
  }
}
