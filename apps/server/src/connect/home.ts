import { addDays, daysBetween, weekdayOf } from "@forget-me-not/schema";
import type { ImmichPhoto } from "./immich.ts";
import { distance, middle, type Point, pointOf, SAME_SPOT_M } from "./stops.ts";

/**
 * Where you live, going by your photos: where you are in the evening and in the
 * morning, week after week. Rules alone, no database and no network.
 *
 * Much happens at home in a day, so a photo from there says little about any one
 * thing you told of (assist/signals.ts). It is nobody else's place either. When
 * in doubt it is not known: what was at your parents' would be passed over
 * otherwise.
 */
export interface Home extends Point {
  /** The first night there. The days before are of the home before that, if there was one. */
  since: string;
}

/** Photos from so many days back say where you live. */
export const LOOK_BACK_DAYS = 180;
/** People are at home from this hour in the evening until that one in the morning, more than anywhere else. */
const [EVENING, NIGHT_ENDS, MORNING_ENDS] = [20, 4, 10];
/** So many nights there are photos from, at least, in so many weeks: a vacation is over before that. */
const [MANY_NIGHTS, MANY_WEEKS] = [10, 5];
/** On so many days of the week, or it is where you have dinner every Sunday. */
const MANY_WEEKDAYS = 4;
/** So many evenings, and so many mornings: nobody has breakfast at the bar, or goes to the gym at ten at night. */
const SOME = 2;
/** That much more than at any other spot that could be home. */
const AHEAD = 1.5;
/** Where most of your days are, and as far around it as people live. Family may be somewhere else, and you there every other week. */
const AROUND_M = 40_000;

/** Somewhere you were, and when. */
interface Seen {
  spot: Point;
  /** The date, or for a night the one of its evening. */
  day: string;
  hour: number;
}

interface Often {
  center: Point;
  seen: Seen[];
  days: Set<string>;
}

/** The circle this wide with the most days in it, of all around somewhere you were. */
function mostSeen(all: readonly Seen[], within: number): Often | null {
  // A few steps more or less make no difference, and there are not so many circles then.
  const step = within / 5 / 111_195;
  const cells = [
    ...Map.groupBy(all, ({ spot: { latitude, longitude } }) => {
      const row = Math.round(latitude / step);
      return `${row} ${Math.round((longitude * Math.cos((row * step * Math.PI) / 180)) / step)}`;
    }).values(),
  ].flatMap((seen) => {
    const center = middle(seen.map(({ spot }) => spot));
    return center ? [{ center, seen, days: new Set(seen.map(({ day }) => day)) }] : [];
  });
  let most: Often | null = null;
  for (const { center } of cells) {
    const near = cells.filter((cell) => distance(cell.center, center) <= within);
    const days = new Set(near.flatMap((cell) => [...cell.days]));
    if (most && days.size <= most.days.size) continue;
    const seen = near.flatMap((cell) => cell.seen);
    most = { center: middle(seen.map(({ spot }) => spot)) ?? center, seen, days };
  }
  return most;
}

/** Every spot with enough nights, the one with the most first. */
function oftenAt(nights: readonly Seen[]): Often[] {
  const found: Often[] = [];
  let left = nights;
  for (;;) {
    const its = mostSeen(left, SAME_SPOT_M);
    if (!its || its.days.size < MANY_NIGHTS) return found;
    found.push(its);
    left = left.filter(({ spot }) => distance(spot, its.center) > 2 * SAME_SPOT_M);
  }
}

const isEvening = ({ hour }: Seen) => hour >= EVENING || hour < NIGHT_ENDS;
const isMorning = ({ hour }: Seen) => hour >= NIGHT_ENDS && hour < MORNING_ENDS;
const daysOf = (seen: readonly Seen[]) => new Set(seen.map(({ day }) => day)).size;

function couldBeHome({ seen, days }: Often): boolean {
  const weeks = new Set([...days].map((day) => Math.floor(daysBetween("2000-01-03", day) / 7)));
  const weekdays = new Set([...days].map(weekdayOf));
  return weeks.size >= MANY_WEEKS && weekdays.size >= MANY_WEEKDAYS && daysOf(seen.filter(isEvening)) >= SOME && daysOf(seen.filter(isMorning)) >= SOME;
}

/** Null when that cannot be told from these photos. */
export function homeIn(photos: readonly ImmichPhoto[]): Home | null {
  const seen = photos.flatMap((photo): Seen[] => {
    const spot = photo.isFromCamera ? pointOf(photo) : null;
    return spot ? [{ spot, day: photo.takenLocal.slice(0, 10), hour: Number(photo.takenLocal.slice(11, 13)) }] : [];
  });
  const around = mostSeen(seen, AROUND_M);
  if (!around) return null;
  const nights = seen.flatMap((one): Seen[] => {
    if ((!isEvening(one) && !isMorning(one)) || distance(one.spot, around.center) > AROUND_M) return [];
    return [{ ...one, day: one.hour < MORNING_ENDS ? addDays(one.day, -1) : one.day }];
  });
  const [home, other] = oftenAt(nights).filter(couldBeHome);
  if (!home || (other && home.days.size < AHEAD * other.days.size)) return null;
  return { ...home.center, since: [...home.days].sort()[0] ?? "" };
}

/** Where you lived on a day. Before the first one that is known it was there, too. */
export function homeOn(homes: readonly Home[], day: string): Point | null {
  const its = homes.findLast(({ since }) => since <= day) ?? homes[0];
  return its ? { latitude: its.latitude, longitude: its.longitude } : null;
}

/** The homes there were, with the one that was found now. What it is not known for goes on as it was. */
export function withHome(homes: readonly Home[], found: Home | null): Home[] {
  const last = homes.at(-1);
  if (!found || (last && distance(last, found) <= SAME_SPOT_M)) return [...homes];
  // There may have been nights there while you still lived at the other.
  return [...homes, last && found.since <= last.since ? { ...found, since: addDays(last.since, 1) } : found];
}
