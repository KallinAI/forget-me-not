import { addDays, isDay, lastOfMonth } from "./dates.ts";

/** A holiday in one year. */
export interface Holiday {
  name: string;
  /** The day it is called after. */
  date: string;
  /** The first and the last day of it: Christmas begins on the 24th, and New Year's Eve is over in the morning. */
  from: string;
  to: string;
}

/** A holiday that is coming, with what the log has of the last one. */
export interface HolidayDTO extends Holiday {
  last: {
    /** Of the holiday. New Year's Eve of 2025 may have its only entry in 2026. */
    year: number;
    /** The day in the log to look at. */
    date: string;
    /** What a few of its entries are called, and how many there are besides. */
    said: string[];
    more: number;
  };
}

const two = (value: number) => String(value).padStart(2, "0");
const weekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();
const [SUNDAY, MONDAY, THURSDAY] = [0, 1, 4];

/** The second Sunday of May is `the(2, SUNDAY, 5)`. */
const the = (which: number, day: number, month: number) => (year: number) => {
  const first = `${year}-${two(month)}-01`;
  return addDays(first, ((day - weekday(first) + 7) % 7) + (which - 1) * 7);
};
const lastMonday = (month: number) => (year: number) => {
  const end = lastOfMonth(`${year}-${two(month)}`);
  return addDays(end, -((weekday(end) - MONDAY + 7) % 7));
};
const always = (monthDay: string) => (year: number) => `${year}-${monthDay}`;

/** The Sunday after the first full moon of spring, by the rule of the calendar we use. */
function easter(year: number): string {
  const [golden, century] = [year % 19, Math.floor(year / 100)];
  const leap = Math.floor(century / 4);
  const epact = (19 * golden + century - leap - Math.floor((century - Math.floor((century + 8) / 25) + 1) / 3) + 15) % 30;
  const [quarter, rest] = [Math.floor((year % 100) / 4), year % 4];
  const toSunday = (32 + 2 * (century % 4) + 2 * quarter - epact - rest) % 7;
  const late = Math.floor((golden + 11 * epact + 22 * toSunday) / 451);
  const all = epact + toSunday - 7 * late + 114;
  return `${year}-${two(Math.floor(all / 31))}-${two((all % 31) + 1)}`;
}

/** The ones that people in the United States do something on, in the order they come, and how many days before and after the day itself belong to it. */
const HOLIDAYS: readonly { name: string; on: (year: number) => string; before?: number; after?: number }[] = [
  { name: "Valentine's Day", on: always("02-14") },
  { name: "St. Patrick's Day", on: always("03-17") },
  { name: "Easter", on: easter },
  { name: "Mother's Day", on: the(2, SUNDAY, 5) },
  { name: "Memorial Day", on: lastMonday(5), before: 2 },
  { name: "Father's Day", on: the(3, SUNDAY, 6) },
  { name: "Fourth of July", on: always("07-04") },
  { name: "Labor Day", on: the(1, MONDAY, 9), before: 2 },
  { name: "Halloween", on: always("10-31") },
  { name: "Thanksgiving", on: the(4, THURSDAY, 11) },
  { name: "Christmas", on: always("12-25"), before: 1 },
  { name: "New Year's Eve", on: always("12-31"), after: 1 },
];

const inYear = ({ name, on, before = 0, after = 0 }: (typeof HOLIDAYS)[number], year: number): Holiday => {
  const date = on(year);
  return { name, date, from: addDays(date, -before), to: addDays(date, after) };
};

/** All of them in one year, in the order they come. */
export const holidaysIn = (year: number): Holiday[] => HOLIDAYS.map((holiday) => inYear(holiday, year));

/** How people say them, with the days they mean by it, and what else each goes by. Christmas Eve is only one of the two days of Christmas. */
const SPOKEN: readonly ((typeof HOLIDAYS)[number] & { said: string; called: readonly string[] })[] = [
  { name: "Christmas Eve", said: "(?:christmas|xmas) eve", called: ["christmas eve", "xmas eve"], on: always("12-24") },
  { name: "Christmas Day", said: "(?:christmas|xmas) day", called: ["christmas day", "xmas day"], on: always("12-25") },
  { name: "Christmas", said: "christmas|xmas", called: ["christmas", "xmas"], on: always("12-25"), before: 1 },
  { name: "New Year's Eve", said: "new year['’]?s['’]? eve|nye", called: ["new year's eve", "nye"], on: always("12-31"), after: 1 },
  { name: "New Year's Day", said: "new year['’]?s['’]? day", called: ["new year's day"], on: always("01-01") },
  { name: "New Year's", said: "(?<!\\b(?:an?|the|this|every|each) )new year(?!['’]?s?['’]? resolution)(?:['’]?s['’]?)?", called: ["new year's"], on: always("12-31"), after: 1 },
  { name: "Valentine's Day", said: "valentine['’]?s['’]?(?: day)?", called: ["valentine's"], on: always("02-14") },
  { name: "St. Patrick's Day", said: "(?:st\\.?|saint) (?:patrick|paddy)['’]?s?(?: day)?", called: ["patrick's day", "paddy's day"], on: always("03-17") },
  { name: "Easter", said: "easter(?: sunday)?(?! island)", called: ["easter"], on: easter },
  { name: "Mother's Day", said: "mothers?['’]?s?['’]? day", called: ["mother's day"], on: the(2, SUNDAY, 5) },
  { name: "Memorial Day", said: "memorial day", called: ["memorial day"], on: lastMonday(5), before: 2 },
  { name: "Father's Day", said: "fathers?['’]?s?['’]? day", called: ["father's day"], on: the(3, SUNDAY, 6) },
  { name: "Fourth of July", said: "(?:the )?(?:fourth|4th) of july|july (?:fourth|4th)|independence day", called: ["fourth of july", "4th of july", "july fourth", "july 4th", "independence day"], on: always("07-04") },
  { name: "Labor Day", said: "labou?r day", called: ["labor day", "labour day"], on: the(1, MONDAY, 9), before: 2 },
  { name: "Halloween", said: "hallowe['’]?en", called: ["halloween"], on: always("10-31") },
  { name: "Thanksgiving", said: "thanksgiving(?: day)?", called: ["thanksgiving"], on: the(4, THURSDAY, 11) },
];
const SAID = SPOKEN.map((one) => ({ one, words: new RegExp(`(?<![\\p{L}\\d])(?:${one.said})(?![\\p{L}\\d])`, "giu") }));

/** A holiday that some words name. */
export interface HolidaySaid {
  name: string;
  /** As it stands there: "xmas eve". */
  said: string;
  /** Where it begins. */
  at: number;
  /** What it goes by, in small letters. Not everybody writes the apostrophe. */
  called: readonly string[];
}

/** The holidays that some words name, in their order: "New Year's Eve" in "the New Year's Eve hats". */
export function holidaysSaid(text: string): HolidaySaid[] {
  const found = SAID.flatMap(({ one: { name, called }, words }) =>
    // Somebody may be called Nye.
    [...text.matchAll(words)].filter(([said]) => said !== "Nye").map(({ 0: said, index: at }) => ({ name, said, at, called })),
  );
  const isIn = (one: HolidaySaid, other: HolidaySaid) => one.said.length < other.said.length && one.at >= other.at && one.at + one.said.length <= other.at + other.said.length;
  return found.filter((one) => !found.some((other) => isIn(one, other))).sort((a, b) => a.at - b.at);
}

/** When that is in one year. */
export function holidayIn({ name }: Pick<HolidaySaid, "name">, year: number): Holiday {
  const its = SPOKEN.find((one) => one.name === name);
  if (!its) throw new Error(`No holiday is called ${name}`);
  return inYear(its, year);
}

/** Whether a day is one of it, in whatever year. New Year's Eve goes on into the next one. */
export const isOnHoliday = (day: string, holiday: Pick<HolidaySaid, "name">): boolean =>
  isDay(day) &&
  [0, 1].some((back) => {
    const { from, to } = holidayIn(holiday, Number(day.slice(0, 4)) - back);
    return day >= from && day <= to;
  });

/** Those at most so many days away, the nearest first. Today counts. */
export function comingHolidays(today: string, within: number): Holiday[] {
  const [year, until] = [Number(today.slice(0, 4)), addDays(today, within)];
  return [...holidaysIn(year), ...holidaysIn(year + 1)].filter(({ date }) => date >= today && date <= until);
}

/** "Last year: Dinner at Grandma's · 2 more", or "In 2019: …". */
export const lastTimeInWords = ({ date, last }: Pick<HolidayDTO, "date" | "last">): string =>
  `${last.year === Number(date.slice(0, 4)) - 1 ? "Last year" : `In ${last.year}`}: ${[...last.said, ...(last.more > 0 ? [`${last.more} more`] : [])].join(" · ")}`;
