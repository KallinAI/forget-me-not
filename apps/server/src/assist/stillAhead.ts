import { addDays, daysBetween, daysInWords, holidayIn, holidaysSaid, isDay, lastOfMonth, readSpan, type Span } from "@forget-me-not/schema";
import { back, COUNT, countOf, DATES, IN_THE_PAST, isAhead, isAheadAnyDay, isForNow, NO_DATE, THE_NTH, VAGUE, weekOf, withoutWill, yearOf } from "./askedDays.ts";
import { hasBeen, IS_WEEKDAY } from "./hasBeen.ts";
import { sentencesOf } from "./oldNoteRules.ts";

/**
 * Days that are still to come. An entry speaks of some ("The oven comes on the
 * 29th"), and a question asks about some ("What am I doing next Tuesday?"). Both
 * are read by the same rules, each as seen from its own day, so that the one
 * leads to the other whatever the two call that day. Rules alone: no database,
 * no network, no model.
 */

/** Some days still to come, as a text names them. */
interface Coming extends Span {
  /** These words never mean days that were: "tomorrow", "next year". "On Thursday" may. */
  isSure: boolean;
  /** Where the text names them, and in which words. */
  at: number;
  said: string;
}

const two = (value: number) => String(value).padStart(2, "0");
const monthOf = (day: string) => Number(day.slice(5, 7));
const wholeMonth = (year: number, month: number): Span => ({ from: `${year}-${two(month)}-01`, to: lastOfMonth(`${year}-${two(month)}`) });
const wholeYear = (year: number): Span => ({ from: `${year}-01-01`, to: `${year}-12-31` });
const later = ({ from, to }: Span, days: number): Span => ({ from: addDays(from, days), to: addDays(to, days) });
/** What a text names without its year, and is further off than that, has most likely just been: "for Christmas", on December 27. */
const FAR_OFF = 300;
const unlessFar = (its: Span | null | undefined, day: string, isQuestion: boolean): Span | null => (its && (isQuestion || daysBetween(day, its.from) <= FAR_OFF) ? its : null);
/** A date that is no further off than that is hardly the one of a year ago: "We got the cabin from January 8 to 10", in December. */
const SOON = 90;

const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const FIRST_MONTHS: Record<string, number> = { spring: 3, summer: 6, fall: 9, autumn: 9, winter: 12 };
const SEASON = "spring|summer|fall|autumn|winter";

/** The next time a season comes, or the one that is going on, unless it has to be another. */
function season(name: string, day: string, isNext: boolean): Span {
  const first = FIRST_MONTHS[name.toLowerCase()] ?? 12;
  const its = [-1, 0, 1, 2].map((years) => {
    const year = yearOf(day) + years;
    return { from: `${year}-${two(first)}-01`, to: first === 12 ? lastOfMonth(`${year + 1}-02`) : lastOfMonth(`${year}-${two(first + 2)}`) };
  });
  return its.find(({ from, to }) => (isNext ? from > day : to >= day)) ?? wholeYear(yearOf(day));
}

/** A week, a month and so on, `ahead` of the one that a day is in. */
function unitOf(unit: string, day: string, ahead: number): Span {
  if (unit === "week" || unit === "weekend") return later(weekOf(day, unit === "weekend"), 7 * ahead);
  if (unit === "year") return wholeYear(yearOf(day) + ahead);
  const month = back(`${day.slice(0, 7)}-01`, -ahead, "month");
  return wholeMonth(yearOf(month), monthOf(month));
}

const daysTo = (weekday: string, day: string) => (WEEKDAYS.indexOf(weekday.slice(0, 3).toLowerCase()) - new Date(`${day}T00:00:00Z`).getUTCDay() + 7) % 7;
/** "Next Friday" on a Tuesday is one of two. On a Sunday it can only be the first. */
function weekday(name: string, day: string, isNext: boolean): Span[] {
  const away = daysTo(name, day) || 7;
  const first = addDays(day, away);
  const second = addDays(first, 7);
  const days = isNext && first <= weekOf(day, false).to ? [first, second] : [first];
  return days.map((one) => ({ from: one, to: one }));
}

/** "In two weeks" is some day around then. */
function inSoMany(count: string, unit: string, day: string): Span {
  const many = countOf(count);
  const [few, most] = VAGUE[count.toLowerCase()] ?? [many, many];
  if (unit === "year") return { from: wholeYear(yearOf(day) + few).from, to: wholeYear(yearOf(day) + most).to };
  const around = few !== most ? 0 : unit === "month" ? 15 : unit === "week" ? 3 : 0;
  return { from: addDays(back(day, -few, unit), -around), to: addDays(back(day, -most, unit), around) };
}

/** The next day of a month that has this number. "Friday the 8th" also has to be a Friday. */
function theNext(date: number, day: string, weekday?: string): string | null {
  for (let count = 0; count < (weekday ? 13 : 3); count += 1) {
    const its = `${back(`${day.slice(0, 7)}-01`, -count, "month").slice(0, 7)}-${two(date)}`;
    if (isDay(its) && its >= day && (!weekday || daysTo(weekday, its) === 0)) return its;
  }
  return null;
}

/** A way to name days, and which these are, as seen from a day. */
interface Way {
  said: RegExp;
  isSure?: (said: string) => boolean;
  /** Most often this is what has been until now: "this year". Then it takes something that is still to be, or a question. */
  isUntilNow?: true;
  days: (found: RegExpExecArray, day: string, isQuestion: boolean) => (Span | null)[];
}

const NOT_OVER = "(?<!\\b(?:last|past|previous|since|(?:every|each)(?: single| other)?|back in|earlier in)\\s)";
/** "Every Christmas", "since Easter", "merry Christmas". */
const NOT_THIS_ONE = /\b(?:last|past|previous|since|(?:every|each)(?: single| other)?|merry|happy)\s+$/i;
/** "10/10, would row again". A day has a small word before it, or an hour behind it. */
const isRating = ({ input, index, 0: said }: RegExpExecArray) =>
  /^(?:\d|1[01])\/10$|^[0-5]\/5$/.test(said) && !/\b(?:on|by|for|until|till?|from|before|after|since|due|b-?day|birthday)(?: is)?:?\s+$/i.test(input.slice(0, index)) && !/^\s*(?:at|@|from)\s*\d/i.test(input.slice(index + said.length));
/** "1/2 a mile". */
const isPart = ({ input, index, 0: said }: RegExpExecArray) => /^(?:1\/[2348]|2\/3|3\/4)$/.test(said) && /^\s*(?:an?|of|the|my|our|cups?|tsp|tbsp|(?:tea|table)spoons?|inch(?:es)?|lbs?|pounds?|gallons?|full|empty|done|off|price)\b/i.test(input.slice(index + said.length));
/** "I'd go back tomorrow" says how good it was. */
const THAT_GOOD = /(?<!\b(?:said|told \p{L}+|promised(?: \p{L}+)?)(?: that)? )(?:\bi['’]?d|(?:^|[^\p{L}\s]\s*|\b(?:but|and) )would)\b[^.!?\n]{0,30}\b(?:back|again)\b[^.!?\n]{0,12}$/iu;
/** "The Thursday Murder Club", and not "the Friday Night crew". */
const isInATitle = ({ input, index, 0: said }: RegExpExecArray) => /\bthe $/i.test(input.slice(0, index)) && /^ (?!(?:I|Night|Morning|Afternoon|Evening)\b(?! \p{Lu}))\p{Lu}/u.test(input.slice(index + said.length));
const AFTER_A_SMALL_WORD = "(?:in|by|until|till|for|from|before|after|next|this|coming|early|mid|late|of|through|around|during)";
const ANY_MONTH = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
/** Each takes out what it has read, so "January 8" is no January to the ones after it. */
const WAYS: readonly Way[] = [
  // "In the new year", and what somebody means to do in it.
  { said: /\b(?:the|this) new year\b(?!['’]?s\b)|\bnew year['’]?s?['’]? resolutions?\b/gi, days: (_, day) => [wholeYear(yearOf(day) + (monthOf(day) > 2 ? 1 : 0))] },
  {
    said: new RegExp(DATES.source, "gi"),
    isSure: (said) => /(?:19|20)\d\d/.test(said),
    days: (found, day, isQuestion) => {
      const [said, first, last] = found;
      if (NO_DATE.test(said) || (!isQuestion && (isRating(found) || isPart(found)))) return [];
      const its = readSpan([first, last].filter(Boolean).join(" to ").replace(/\b(?:of|the)\s+/gi, ""), addDays(day, 364));
      return [/(?:19|20)\d\d/.test(said) ? its : unlessFar(its, day, isQuestion)];
    },
  },
  {
    said: /\b((?:mon|tues|wednes|thurs|fri|satur|sun)day),? (?:the )?(\d{1,2})(?:st|nd|rd|th)\b/gi,
    days: ([, name, date], day) => {
      const its = theNext(Number(date), day, name);
      return [its ? { from: its, to: its } : null];
    },
  },
  {
    said: new RegExp(THE_NTH.source, "gi"),
    days: ([, , first, last, month], day) => {
      const from = month?.toLowerCase() === "last" ? null : theNext(Number(first), day);
      const to = from && theNext(Number(last ?? first), from);
      return [from && to ? { from, to } : null];
    },
  },
  {
    said: /\b(the day after )?(?:tomorrow|tmrw)\b/gi,
    isSure: () => true,
    days: ({ input, index, 1: after }, day) => (THAT_GOOD.test(input.slice(0, index)) ? [] : [{ from: addDays(day, after ? 2 : 1), to: addDays(day, after ? 2 : 1) }]),
  },
  // "What did we do the next week" is about one that was.
  {
    said: new RegExp(`\\b(?:the )?(?:next|coming|following) (week|weekend|month|year|${SEASON})\\b`, "gi"),
    isSure: (said) => !/^the/i.test(said),
    days: ([, unit = ""], day) => {
      if (unit.toLowerCase() in FIRST_MONTHS) return [season(unit, day, true)];
      const its = unitOf(unit.toLowerCase(), day, 1);
      // And "next weekend", on a Tuesday, may be this one.
      return unit.toLowerCase() === "weekend" && weekOf(day, true).from > day ? [weekOf(day, true), its] : [its];
    },
  },
  { said: /\bthe rest of (?:the|this) (week|weekend|month|year)\b/gi, days: ([, unit = ""], day) => [{ from: day, to: unitOf(unit.toLowerCase(), day, 0).to }] },
  { said: /\b(?:by |before |until |till? |at |toward )?the end of (?:the|this) (week|month|year)\b/gi, days: ([, unit = ""], day) => [unitOf(unit.toLowerCase(), day, 0)] },
  { said: /\b(?:this|the) weekend\b(?! of\b)/gi, days: (_, day) => [weekOf(day, true)] },
  { said: new RegExp(`\\bthis (week|month|year|${SEASON})\\b`, "gi"), isUntilNow: true, days: ([, unit = ""], day) => [unit.toLowerCase() in FIRST_MONTHS ? season(unit, day, false) : unitOf(unit.toLowerCase(), day, 0)] },
  { said: /\b(?:today|tonight)\b/gi, isUntilNow: true, days: (_, day) => [{ from: day, to: day }] },
  {
    said: new RegExp(`${NOT_OVER}\\b(next )?((?:mon|tues|wednes|thurs|fri|satur|sun)day|tues|weds|thurs|(?<=\\b(?:on|this|next|by|until|till?|for) )(?:mon|tue|wed|thur?|fri|sat|sun))\\b(?! (?:morning|night)s\\b)`, "gi"),
    isSure: (said) => /^next/i.test(said),
    days: (found, day) => (isInATitle(found) ? [] : weekday(found[2] ?? "", day, found[1] !== undefined)),
  },
  { said: new RegExp(`\\bin (?:about |around |another )?${COUNT} (day|week|month|year)s?\\b(?! of\\b)|\\b${COUNT} (day|week|month|year)s? from (?:now|today)\\b`, "gi"), days: ([, many, unit, other, its], day) => [inSoMany(many ?? other ?? "", (unit ?? its ?? "").toLowerCase(), day)] },
  {
    said: new RegExp(`${NOT_OVER}\\b(?:${AFTER_A_SMALL_WORD}[ -](?:early |mid-?|late |the \\w+ of )?(${ANY_MONTH})|(january|february|july|september|october|november|december))\\b\\.?(?! \\d)`, "gi"),
    isSure: (said) => /^next/i.test(said),
    days: ([said, one, other], day, isQuestion) => {
      // "This may be the last time."
      if (/^\w+ may$/.test(said) && !/^(?:in|by|until|till|next) /i.test(said)) return [];
      const month = MONTHS.indexOf((one ?? other ?? "").slice(0, 3).toLowerCase()) + 1;
      return [unlessFar(wholeMonth(yearOf(day) + (month < monthOf(day) || (month === monthOf(day) && /^next/i.test(said)) ? 1 : 0), month), day, isQuestion || /^next/i.test(said))];
    },
  },
  { said: new RegExp(`${NOT_OVER}\\b${AFTER_A_SMALL_WORD} (?:the )?(?:early |mid-?|late )?(${SEASON})\\b`, "gi"), days: ([, name = ""], day) => [season(name, day, false)] },
  // Nobody makes plans for the year of "Blade Runner 2049".
  { said: /(?<![\d/.,$€£-])20\d\d(?![\d/%-]|[.,]\d)/g, isSure: () => true, days: ([year], day) => [Number(year) > yearOf(day) && Number(year) <= yearOf(day) + 10 ? wholeYear(Number(year)) : null] },
];

/** "Later this week", "Dana lands tonight". What was booked this week is not this week. */
const LATER = /\blater\s+$/i;
const COMES = /\b(?:com|arriv|leav|land|visit|mov|start|open|fly)ing\b|\b(?:comes|arrives|leaves|lands|visits|moves|starts|opens|flies|due|appointments?|for tonight)\b/i;
/** Somebody means to do something, or it is to be done. */
const MEANT =
  /\b(?:want(?:s|ed)?|hop(?:e|es|ed|ing)|wish(?:es)?|goals?|resolutions?|plan(?:s|ned|ning)?|aim(?:s|ed|ing)?|intend(?:s|ed)?|mean(?:s|t)? to|will|won['’]t|going to|gonna|should|must|needs?|(?:have|has|got|supposed|would (?:like|love)) to|looking forward|sa(?:y|ys|id) (?:i|we|he|she|they)(?:['’]d| would))\b|['’](?:ll|d (?:like|love) to)\b/i;

const isMeant = (text: string) => MEANT.test(withoutWill(text));

/** The sentences that some places in a text are in. "On Jan. 8" may stand in two, for a rule that goes by full stops. */
function sentencesAt(text: string, places: readonly { at: number; said: string }[]): string[] {
  let from = 0;
  return sentencesOf(text).filter((sentence) => {
    const start = text.indexOf(sentence, from);
    from = start + sentence.length;
    return places.some(({ at, said }) => start < at + said.length && from > at);
  });
}

/** "Quiet Sunday", written on one, is that very day. "The quiz is on Sunday" is not. */
const isItself = (text: string, { at, said }: { at: number; said: string }, day: string) => IS_WEEKDAY.test(said) && daysTo(said, day) === 0 && !/\b(?:on|by|until|till?|for|this|coming)\s+$/i.test(text.slice(0, at));
const IS_DATE = /^\P{L}*\p{L}+\.? \d|^\d+\S* \p{L}/u;

/** The days still to come that a text speaks of, as seen from the day it was written or asked. */
function comingIn(text: string, day: string, isQuestion = false): Coming[] {
  const found: Coming[] = [];
  let rest = text;
  const take = (said: string, at: number, isSure: boolean, spans: readonly (Span | null)[]) => {
    rest = `${rest.slice(0, at)}${" ".repeat(said.length)}${rest.slice(at + said.length)}`;
    for (const span of spans) {
      if (!span || span.to < day) continue;
      const isSoon = IS_DATE.test(said) && daysBetween(day, span.from) <= SOON;
      if (isQuestion || isSure || isSoon || !(isItself(text, { at, said }, day) || hasBeen(text, at, said))) found.push({ from: span.from, to: span.to, isSure, at, said });
    }
  };
  for (const holiday of holidaysSaid(text)) {
    // The night after New Year's Eve is still part of it, but nobody means the day after.
    const its = [0, 1].map((years) => holidayIn(holiday, yearOf(day) + years)).map(({ from, date }): Span => ({ from, to: date })).find(({ to }) => to >= day);
    take(holiday.said, holiday.at, false, [NOT_THIS_ONE.test(text.slice(0, holiday.at)) ? null : unlessFar(its, day, isQuestion)]);
  }
  for (const { said, isSure, isUntilNow, days } of WAYS) {
    for (const its of [...rest.matchAll(said)]) {
      if (isUntilNow && !isQuestion && !LATER.test(text.slice(0, its.index)) && !sentencesAt(text, [{ at: its.index, said: its[0] }]).some((sentence) => COMES.test(sentence) || isMeant(sentence))) continue;
      take(its[0], its.index, isSure?.(its[0]) ?? false, days(its, day, isQuestion));
    }
  }
  return found;
}

/** Whether a text speaks only of days that were still to come when it was written, and are over by now. */
export function isOverBy(text: string, written: string, today: string): boolean {
  const its = isDay(written) ? comingIn(text, written) : [];
  return its.length > 0 && its.every(({ to }) => to < today);
}

/** What is left of a question without the days still to come that it names. A year stays, since an entry may well say it. */
export const withoutComing = (question: string): string => WAYS.slice(0, -1).reduce((text, { said }) => text.replace(said, " "), question);

/** The days that a question about something still ahead is about. Null is open: "What's coming up?" */
export interface Ahead {
  from: string;
  to: string | null;
  /** Some of these days are over, and only what is not is asked for: "What does this week look like?", on a Thursday. */
  since?: string;
  /** They ask what they want to get done, and not what comes next: "What are our goals?" */
  areGoals?: true;
}

/** "What did we plan for Friday?" is about the next one, and "What did I have to do on Friday?" about the last. */
const WANTED = /\b(?:want(?:ed)?|hop(?:e|ed|ing)|wish(?:ed)?|goals?|resolutions?|plan(?:s|ned|ning)?|intend(?:ed)?|mean(?:t)? to|going to|looking forward|sa(?:y|id) (?:i|we|he|she|they)(?:['’]d| would))\b/i;
/** A time that is over, or this year by its number. */
const BY_THEN = /\blast (year|month|week|weekend)\b|\b((?:19|20)\d\d)\b/i;
const HAVE_DONE = /\b(?:have|has) (?:i|we|you|they|he|she)\b(?! (?:to|got|planned)\b)|\bwho has\b/i;
const THIS_SEASON = new RegExp(`\\bthis (${SEASON})\\b`, "gi");
const THEIR_GOALS = /\b(?:my|our) (?:\w+ )?(?:goals?|resolutions?)\b/i;

/**
 * The days still to come that a question asks about, or that were still to come
 * when somebody wrote what they wanted for them. Null for all other questions.
 */
export function askedAhead(asked: string, today: string): Ahead | null {
  const wasThen = IN_THE_PAST.test(asked);
  const question = asked
    .replace(/\b(?:my|our) (week|weekend)\b/gi, "this $1")
    // "What are we doing this summer?", in spring.
    .replace(THIS_SEASON, (said, name: string) => (!wasThen && !HAVE_DONE.test(asked) && season(name, today, false).from > today ? `next ${name}` : said));
  const means = isMeant(question);
  const coming = comingIn(question, today, true);
  const sure = coming.filter(({ isSure }) => isSure);
  const isWanted = ({ from }: Coming) => (from <= today ? means : WANTED.test(question) && daysBetween(today, from) <= SOON);
  const its = sure.length > 0 ? sure : wasThen ? coming.filter(isWanted) : isAhead(question) || means || isForNow(question) ? coming : [];
  const [from] = its.map((one) => one.from).sort();
  if (from) return { from, to: its.map(({ to }) => to).sort().at(-1) ?? null, ...(from < today && !wasThen ? { since: today } : {}) };
  const [, unit, year] = (means && BY_THEN.exec(question)) || [];
  if (unit) return unitOf(unit.toLowerCase(), today, -1);
  const areGoals = THEIR_GOALS.test(question);
  const isThisYear = Number(year) === yearOf(today);
  if (year && (wasThen || areGoals || isThisYear)) return { ...wholeYear(Number(year)), ...(isThisYear && !wasThen ? { since: today } : {}) };
  if (coming.length > 0) return null;
  if (isAheadAnyDay(question)) return { from: today, to: null };
  return areGoals ? { from: today, to: null, areGoals } : null;
}

/** Said of a month, something may be about a day in it. Said of a year, it is not about next Tuesday. */
const LOOSELY = 31;
/** What there is on some days, like the page of a calendar. Of a whole year somebody rather asks what they want from it. */
export const isAgenda = ({ from, to, areGoals }: Ahead): boolean => !areGoals && (to === null || daysBetween(from, to) <= LOOSELY);
/** Nobody writes earlier than that of what is ahead. */
export const WRITTEN_BEFORE = 400;

/** An entry that speaks of the days that a question is about. */
export interface SpeaksOf {
  id: string;
  /** Those days in words. */
  days: string;
  /** Of the very same days, and not of one among them, or of more. */
  isJustThose: boolean;
  /** Only of a longer time around them: "next month", for a Friday. */
  isLoose: boolean;
  /** The sentences that name them, and the words for the first ones. */
  sentences: string[];
  said: string;
}

/**
 * Which of some entries speak of the days that a question is about, as seen from
 * the days they were written on. The soonest first, and the loose ones last. A
 * title is mostly the assistant's, so it counts only where the text says nothing.
 */
export function speakOf(entries: readonly { id: string; date: string; title?: string | null; text: string | null }[], { from, to, since = from }: Ahead): SpeaksOf[] {
  const long = Math.max(LOOSELY, to === null ? 366 : daysBetween(from, to));
  const isLoose = (its: Span) => to !== null && Math.max(0, daysBetween(its.from, from)) + Math.max(0, daysBetween(to, its.to)) > 1;
  // What is said of a whole year comes after what is said of a day in it.
  const soonest = (its: Span) => (daysBetween(its.from, its.to) > LOOSELY ? its.to : its.from < from ? from : its.from);
  const inOrder = (a: Span, b: Span) => Number(isLoose(a)) - Number(isLoose(b)) || soonest(a).localeCompare(soonest(b)) || a.to.localeCompare(b.to);
  const saidIn = (text: string, date: string) => ({ text, its: comingIn(text, date).filter((one) => one.to >= since && (to === null || one.from <= to) && daysBetween(one.from, one.to) <= long).sort(inOrder) });
  return entries
    .flatMap(({ id, date, title, text: body }) => {
      const { text, its } = (isDay(date) ? [body, title] : []).map((said) => saidIn(said ?? "", date)).find((said) => said.its.length > 0) ?? { text: "", its: [] };
      const [first] = its;
      if (!first) return [];
      const close = isLoose(first) ? its : its.filter((one) => !isLoose(one));
      return [{ first, one: { id, days: [...new Set(its.map(daysInWords))].join(", "), isJustThose: its.some((one) => one.from === from && one.to === to), isLoose: isLoose(first), sentences: sentencesAt(text, close), said: first.said } }];
    })
    .sort((a, b) => inOrder(a.first, b.first))
    .map(({ one }) => one);
}
