import { randomUUID } from "node:crypto";
import { addDays, weekdayOf } from "@forget-me-not/schema";
import { describe, expect, it } from "vitest";
import { homeIn, homeOn, withHome } from "../src/connect/home.ts";
import type { ImmichPhoto } from "../src/connect/immich.ts";
import { distance, type Point } from "../src/connect/stops.ts";

/** Where somebody lives, going by when and where their photos were taken. These are made-up half years, with what is right for each. */

/** So many metres north and east of a corner in Chicago. */
const spot = (north: number, east = 0): Point => ({ latitude: 41.9 + north / 111_195, longitude: -87.65 + east / 82_800 });
const SPOTS = {
  home: spot(0),
  next: spot(4000, -2000),
  grandma: spot(6000, 3000),
  gym: spot(1200, 300),
  work: spot(-3500, 2500),
  bar: spot(-1500, -700),
  /** Two hours away by car. */
  duluth: { latitude: 46.787, longitude: -92.1 },
  /** Far away, by the sea. */
  beach: { latitude: 20.63, longitude: -87.07 },
};
type Where = keyof typeof SPOTS;

const START = "2026-01-05";
/** Every day of so many weeks, from a Monday on, by its number and the day of the week, where Monday is 1 and Sunday 7. */
const days = (weeks: number, from = 0) => Array.from({ length: weeks * 7 }, (_, at) => ({ date: addDays(START, from * 7 + at), week: from + Math.floor(at / 7), weekday: (at % 7) + 1 }));
/** Indoors a phone knows only about where it is. The same for each photo every time. */
const nearby = ({ latitude, longitude }: Point, at: number): Point => ({ latitude: latitude + (((at * 7) % 11) - 5) * 0.00012, longitude: longitude + (((at * 5) % 13) - 6) * 0.00014 });
let count = 0;
const photo = (where: Where | null, date: string, clock: string, more: Partial<ImmichPhoto> = {}): ImmichPhoto => {
  const at = where && nearby(SPOTS[where], (count += 1));
  return { id: randomUUID(), kind: "photo", takenAt: `${date}T${clock}:00.000Z`, takenLocal: `${date}T${clock}:00`, latitude: at?.latitude ?? null, longitude: at?.longitude ?? null, area: null, town: null, isFromCamera: true, people: [], byteSize: null, app: null, ...more };
};
/** Out and about on weekdays, all over town. */
const about = (weeks: number, from = 0) => days(weeks, from).filter((day) => day.weekday < 6).map(({ date, week, weekday: on }) => photo(on % 2 === 0 ? "work" : "bar", date, week % 2 === 0 ? "12:30" : "18:40"));
/** A photo at home now and then: the cat in the evening, breakfast on a Saturday. */
const atHome = (weeks: number, from = 0, where: Where = "home") =>
  days(weeks, from).flatMap(({ date, week, weekday: on }) => [
    ...(on === (week % 5) + 1 ? [photo(where, date, "21:40")] : []),
    ...(on === 6 && week % 2 === 0 ? [photo(where, date, "08:15")] : []),
  ]);
const nameOf = (found: Point | null) => (found ? ((Object.keys(SPOTS) as Where[]).find((where) => distance(found, SPOTS[where]) <= 100) ?? "nowhere") : null);
const homeOf = (...photos: ImmichPhoto[][]) => nameOf(homeIn(photos.flat()));

describe("where somebody lives", () => {
  it("is looked for from a Monday on", () => {
    expect(weekdayOf(START)).toBe("Monday");
  });

  it("is where they are in the evening and in the morning, week after week", () => {
    expect(homeOf(atHome(20), about(20))).toBe("home");
    // However many photos there are from one night somewhere else.
    expect(homeOf(atHome(20), about(20), Array.from({ length: 300 }, () => photo("bar", "2026-02-06", "22:30")))).toBe("home");
  });

  it("is in the middle of what a phone says, which is not the same each time", () => {
    const home = homeIn([...atHome(20), ...about(20)]);
    expect(home && distance(home, SPOTS.home)).toBeLessThan(30);
    expect(home?.since).toBe("2026-01-05");
  });

  it("is not where they went on vacation, however many photos there are of it", () => {
    const vacation = days(3, 8).flatMap(({ date }) => [photo("beach", date, "07:30"), photo("beach", date, "20:30"), photo("beach", date, "22:15")]);
    expect(homeOf(atHome(20), about(20), vacation)).toBe("home");
    expect(homeOf(about(20), vacation)).toBe(null);
  });

  it("is not where family is, however often they stay there", () => {
    const visits = days(20).filter(({ week, weekday: on }) => week % 2 === 1 && on >= 5).flatMap(({ date }) => [photo("duluth", date, "08:20"), photo("duluth", date, "13:00"), photo("duluth", date, "21:10")]);
    expect(homeOf(atHome(20), about(20), visits)).toBe("home");
    // With hardly a photo from home nobody can tell where that is, only that it is not there: most of their days are somewhere else.
    expect(homeOf(atHome(6), about(20), visits)).toBe(null);
  });

  it("is not where they have dinner every Sunday, or go each morning", () => {
    const sundays = days(24).filter(({ weekday: on }) => on === 7).flatMap(({ date }) => [photo("grandma", date, "17:30"), photo("grandma", date, "20:45"), photo("grandma", date, "21:30")]);
    expect(homeOf(about(24), sundays)).toBe(null);
    expect(homeOf(atHome(14), about(24), sundays)).toBe("home");
    const mornings = days(24).filter(({ weekday: on }) => on < 6).map(({ date }) => photo("gym", date, "06:40"));
    expect(homeOf(about(24), mornings)).toBe(null);
    const nights = days(24).filter(({ weekday: on }) => on > 2).map(({ date }) => photo("bar", date, "23:10"));
    expect(homeOf(about(24), nights)).toBe(null);
  });

  it("is not known from a few photos, or from those that say nothing about where they were", () => {
    expect(homeIn([])).toBe(null);
    expect(homeOf(atHome(4))).toBe(null);
    const without = atHome(20).map((one) => ({ ...one, latitude: null, longitude: null }));
    expect(homeOf(without, about(20))).toBe(null);
    // Somebody sent them, or they came from the internet.
    expect(homeOf(atHome(20).map((one) => ({ ...one, isFromCamera: false })), about(20))).toBe(null);
  });

  it("is where they moved to once most of their nights are there, and nowhere in between", () => {
    expect(homeOf(atHome(20), atHome(5, 20, "next"), about(25))).toBe("home");
    expect(homeOf(atHome(12), atHome(12, 12, "next"), about(24))).toBe(null);
    const moved = homeIn([...atHome(7), ...atHome(18, 7, "next"), ...about(25)]);
    expect(nameOf(moved)).toBe("next");
    expect(moved?.since).toBe("2026-02-25");
  });
});

describe("homes over time", () => {
  const [one, other] = [{ ...SPOTS.home, since: "2026-01-05" }, { ...SPOTS.next, since: "2026-03-01" }];

  it("each have their days, and those from before are of the first one", () => {
    expect(homeOn([], "2026-02-01")).toBe(null);
    expect(nameOf(homeOn([one, other], "2025-06-01"))).toBe("home");
    expect(nameOf(homeOn([one, other], "2026-02-28"))).toBe("home");
    expect(nameOf(homeOn([one, other], "2026-03-01"))).toBe("next");
  });

  it("stay the same when nothing new was found, or the same place a few steps on", () => {
    expect(withHome([one], null)).toEqual([one]);
    expect(withHome([one, other], { ...spot(4040, -2010), since: "2026-04-01" })).toEqual([one, other]);
    expect(withHome([], one)).toEqual([one]);
    expect(withHome([one], other)).toEqual([one, other]);
    // Back where they lived before.
    expect(withHome([one, other], { ...one, since: "2026-08-01" })).toEqual([one, other, { ...one, since: "2026-08-01" }]);
  });

  it("never begin before the one that came before", () => {
    // Half a year back there were nights at both.
    expect(withHome([{ ...one, since: "2026-05-01" }], { ...other, since: "2026-04-20" })).toEqual([{ ...one, since: "2026-05-01" }, { ...other, since: "2026-05-02" }]);
  });
});
