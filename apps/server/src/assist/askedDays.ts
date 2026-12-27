import { addDays, holidaysSaid, isDay, lastOfMonth, readSpan } from "@forget-me-not/schema";

/**
 * The days a question names: "Dec 23", "12/23", "the 23rd", "the last two
 * weeks", "three days ago". Rules work these out. A model copies "last Friday"
 * and "in March" from the list of dates it is sent, but for these it would have
 * to count by itself.
 */

/** Words for when something was. A name or a word to look for is never one of these. */
export const WHEN =
  /\b(\d{4}|((this|last|past|next|previous) )?(january|february|march|april|june|july|august|september|october|november|december|(mon|tues|wednes|thurs|fri|satur|sun)days?|halloween|thanksgiving|easter|(christmas|xmas|new year)(['’]?s)?( eve| day)?|(fourth|4th) of july|valentine|(st\.?|saint) patrick|(mother|father)['’]?s day|(memorial|labor) day|holidays?)|may \d|in may|last may|this may|(in|on|this|last|since|until|before|after|early|late|mid) (jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec|mon|tues?|wed|thu(rs?)?|fri|sat|sun)|today|yesterday|tonight|(this|last|past|next|previous) (few |couple of )?(night|week|weekend|month|year|spring|summer|fall|autumn|winter|decade)s?|spring|summer|autumn|winter|weekend|since|before|ago|recently|lately)\b/i;

/** The first and the last of some days. Null is open: "since Dec 5". */
export interface Days {
  from: string | null;
  to: string | null;
}

/** Where a question names some days, and which these are. */
interface Named {
  at: number;
  length: number;
  days: (today: string) => { from: string; to: string } | null;
}

const MONTH = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";
const NTH = "\\d{1,2}(?:st|nd|rd|th)?";
const YEAR = "(?:19|20)\\d{2}";
const DATE = `(?:${MONTH}\\s+${NTH}(?:,?\\s+${YEAR})?|${NTH}\\s+(?:of\\s+)?${MONTH}(?:,?\\s+${YEAR})?|${YEAR}-\\d{1,2}-\\d{1,2}|\\d{1,2}/\\d{1,2}(?:/(?:19|20)?\\d{2})?|${MONTH},?\\s+(?:of\\s+)?${YEAR})`;
const WEEKDAY = "(?:mon|tue|tues|wed|wednes|thu|thur|thurs|fri|sat|satur|sun)(?:day)?\\.?,?\\s+";
/** "Dec 20", "Sunday, Dec 20" and "Dec 20 to the 23rd", but not "ran in March 5 times". */
export const DATES = new RegExp(
  `(?<![\\w/.$-])(?:${WEEKDAY})?(?:the\\s+)?(${DATE})(?:\\s*(?:-|–|—|\\b(?:to|through|thru|until|till|and)\\b)\\s*(?:the\\s+)?(${DATE}|${NTH}))?(?![\\d/%:])(?!\\s+(?:times?|miles?|km|k|kilomet\\w+|hours?|minutes?|days?|weeks?|months?|years?|people|books?|dollars?|bucks?|percent)\\b)`,
  "i",
);
/** "The 9/11 memorial", "24/7", "gave it 4/5". */
export const NO_DATE = /\b(?:the|a)\s+\d{1,2}\/\d{1,2}\b|\b24\/7\b|\b(?:g[ai]ve|given|rat(?:e|ed|ing)|scored?|stars?)\b.*\d\/\d/i;
/** "On the 23rd", "from the 20th to the 23rd", and never "on the 2nd floor". */
export const THE_NTH = /\b(?:on|since|before|until|till|by|after|around|from|between|of)\s+(the\s+(\d{1,2})(?:st|nd|rd|th)(?:\s*(?:-|–|—|\b(?:to|through|until|till|and)\b)\s*(?:the\s+)?(\d{1,2})(?:st|nd|rd|th))?(?:\s+(?:of\s+)?(this|last)\s+month)?)(?=\s*(?:$|[?.,!;:)])|\s+(?:with|at|in|and|or|to|for|from|when|while|after|before|until|did|was|were|that|about|again|i|we|my|our)\b)/i;

const COUNTS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, couple: 2, three: 3, four: 4, few: 4, five: 5, six: 6, several: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
/** As few and as many as these can stand for. */
export const VAGUE: Record<string, [few: number, many: number]> = { couple: [1, 3], few: [2, 5], several: [3, 8] };
export const COUNT = `(\\d{1,3}|${Object.keys(COUNTS).join("|")})(?:\\s+of)?`;
const UNIT = "(day|night|week|weekend|month|year)s?";
const PAST = new RegExp(`\\b((?:in|over|during|within|for)\\s+)?(?:the\\s+|these\\s+)?(last|past|previous)\\s+(?:${COUNT}\\s+)?${UNIT}\\b(?!\\s+of\\b)`, "i");
const AGO = new RegExp(`\\b(?:an?\\s+)?${COUNT}\\s+${UNIT}\\s+ago(\\s+today)?\\b`, "i");
/** How many days before today, by its name. */
const BY_NAME: [RegExp, number][] = [
  [/\bthis (?:morning|afternoon|evening)\b|\bearlier today\b/i, 0],
  [/\bthe day before yesterday\b/i, 2],
  [/(?<!\b(?:my|our|the|your|his|her|their|that|very)\s)\blast night\b/i, 1],
];

const two = (value: number) => String(value).padStart(2, "0");
export const countOf = (said: string) => COUNTS[said.toLowerCase()] ?? Number(said);
export const yearOf = (day: string) => Number(day.slice(0, 4));

/** The same day some months before, or the last one that month has. */
function monthsBefore(day: string, count: number): string {
  const month = new Date(Date.UTC(yearOf(day), Number(day.slice(5, 7)) - 1 - count, 1)).toISOString().slice(0, 7);
  const same = `${month}-${day.slice(8)}`;
  return isDay(same) ? same : lastOfMonth(month);
}
/** The day so many days, weeks, months or years before, or after with a negative number. */
export function back(today: string, count: number, unit: string): string {
  if (unit === "day" || unit === "night") return addDays(today, -count);
  return unit === "year" ? monthsBefore(today, 12 * count) : unit === "month" ? monthsBefore(today, count) : addDays(today, -7 * count);
}

/** "On the 23rd" is the last one there was, also when this month has not come to it yet. */
function theLast(date: number, today: string, lastMonth: boolean): string | null {
  for (let count = lastMonth ? 1 : 0; count < 3; count += 1) {
    const day = `${monthsBefore(`${today.slice(0, 7)}-01`, count).slice(0, 7)}-${two(date)}`;
    if (isDay(day) && day <= today) return day;
  }
  return null;
}

function agoOf(today: string, count: string, unit: string, toTheDay: boolean) {
  const many = countOf(count);
  const then = back(today, many, unit);
  if (toTheDay) return { from: then, to: then };
  const [few, most] = VAGUE[count.toLowerCase()] ?? [many, many];
  // "Two years ago" is that whole year, and "two weeks ago" some day around then.
  if (unit === "year") return { from: `${yearOf(today) - most}-01-01`, to: `${yearOf(today) - few}-12-31` };
  const around = few !== most ? 0 : unit === "month" ? 15 : unit === "day" || unit === "night" ? 0 : 3;
  return { from: addDays(back(today, most, unit), -around), to: addDays(back(today, few, unit), around) };
}

/** "Who is Will?", "How often do I see will", and never "Will we go?" or "When will it be?" */
const WILL_THE_NAME = /(?<=\S\s)Will\b|\bwill['’]s\b|\b(?:with|and|is|was|see|sees|saw|seen|meet|met|call|called|visit|visited|about|to|from|for|by|than) will\b|\bwill(?=\s*[?.!]*$)/g;
/** A text in which nobody is called Will any more, for a rule that looks for the verb. */
export const withoutWill = (text: string): string => text.replace(WILL_THE_NAME, " ");
const AHEAD = /\b(?:will|going to|gonna|planned|planning|plans?|coming up|tomorrow|next time|(?:my|our) next|how (?:long|soon|many (?:more )?(?:days|weeks|months|nights))\b.{0,20}\b(?:until|till?|before))\b/i;
const PEOPLE = "(?:i|we|you|they|he|she)";
const SOMEBODY = `(?:${PEOPLE}|(?:(?:the|my|our)\\s+)?[\\w'’]+)`;
/** With "this month" or "lately" beside them, these mean what has been until now: "How much am I running this month?" */
const MAYBE_AHEAD = new RegExp(
  [
    `\\b(?:am|are|is)\\s+(?:${PEOPLE}|it|there)\\s+\\w+ing\\b`,
    "\\b(?:is|are|who(?:['’]?s| is))\\s+(?:(?:the|my|our)\\s+)?(?:[\\w'’]+\\s+)?(?:com|go|leav|arriv|visit|stay|mov|start|open|clos|play|runn|hav|bring|meet|fly|driv)ing\\b",
  ].join("|"),
  "i",
);
/** Nothing but what there is on some days. */
const WHATS_ON = new RegExp(`\\bwhat(?:['’]?s| is)\\s+(?:happening|going on|on|coming|up|next)\\b|(?<!\\bhow\\s+)\\b(?:am|are|is)\\s+${PEOPLE}\\s+doing\\b`, "i");
/** The same, but only with a day beside them: "Am I free on Friday?", and neither "Is the parking free?" nor "Do I have a drill?" */
const BESIDE_A_DAY = new RegExp(
  [
    "\\bdo (?:i|we) have\\b",
    // "Do I work on Friday?"
    `\\bdo(?:es)?\\s+${SOMEBODY}\\s+\\w+\\b.*\\bon\\s+(?:(?:this|the)\\s+)?(?:\\w+day\\b|\\d|${MONTH}\\s+\\d)`,
    "\\bhave (?:i|we) got (?:on|coming|planned|to|this|next)\\b",
    "\\banything (?:on|going on|happening|planned|scheduled|to do|left)\\b",
    "\\bwhat(?:['’]?s| is) (?:for|left)\\b",
    "\\bwhat(?:['’]?s| is)\\b.*\\blike\\b",
    "\\bhow (?:busy|full|free)\\b",
    `\\b(?:am|are|is)\\s+${SOMEBODY}\\s+(?:up to|free|busy|available|off|away|around|home|back|here|there|open|closed|due)\\b`,
    "\\bwhat happens\\b",
    "\\blooks?(?:ing)?\\b",
  ].join("|"),
  "i",
);
/** What the log has of days that are over is asked for in the same words: "What do I have from March 3?", "How many entries do I have in November?" */
const OF_THE_LOG = /\b(?:last|past|previous|yesterday|ago|from(?!.*\b(?:to|until|till?|through)\b)|(?:19|20)\d\d)\b|\bhow (?:many|much)\b.*\bdo (?:i|we) have\b(?! to\b)/i;
/** Beside this week or this month as well: "Is anyone coming this week?" */
const COMES = /\b(?:am|are|is|who(?:['’]?s)?)\b(?:\s+[\w'’]+){0,3}?\s+(?:com|visit|arriv|leav|land|fly|mov|open|start|stay)ing\b/i;
const UNTIL_NOW = /\b(?:this (?:week|month|year|season|spring|summer|fall|autumn|winter)|these days|today|tonight|now|currently|lately|recently|so far|still|since|already|ever|always|usually|often)\b/i;
export const IN_THE_PAST = /\b(?:did|was|were|had|went|been)\b/i;
/** What is still to come is in what an entry says, and is not its date: "When is my dentist appointment?", "What time does the ferry leave?" */
export const IS_AHEAD = /^(?:when|(?:what|which) (?:day|date|time))(?:['’]?s|['’]ll|\s+(?:is|are|am|will|do|does|can|should))\b(?!\s+(?:(?:the|my|our)\s+)?(?:last|first|latest|most recent)\b)/i;
const isBesideADay = (question: string) => BESIDE_A_DAY.test(question) && !IN_THE_PAST.test(question) && !OF_THE_LOG.test(question);
/** Whether they ask about what is still to come. That is on no day of the log: "What are we doing on the 31st?" Which days it is about is in `stillAhead.ts`. */
export const isAhead = (question: string): boolean => isAheadAnyDay(question) || (isBesideADay(question) && !UNTIL_NOW.test(question));
/** The same without any day in it: "What's coming up?", "When is the concert?" */
export const isAheadAnyDay = (question: string): boolean =>
  !IN_THE_PAST.test(question) && (AHEAD.test(withoutWill(question)) || ((MAYBE_AHEAD.test(question) || WHATS_ON.test(question) || IS_AHEAD.test(question.trim())) && !UNTIL_NOW.test(question)));
const NOW = /\b(?:today|tonight|(?:this|my|our) (?:week|month|year|season|spring|summer|fall|autumn|winter))\b/i;
/** "What am I doing this week?" is after what is still ahead, if there is anything, and "How much am I running this week?" is not. */
export const isForNow = (question: string): boolean =>
  !IN_THE_PAST.test(question) &&
  ((/\b(?:today|tonight)\b/i.test(question) && MAYBE_AHEAD.test(question)) || (NOW.test(question) && (WHATS_ON.test(question) || COMES.test(question) || IS_AHEAD.test(question.trim()) || isBesideADay(question))));

function named(question: string): Named | null {
  if (isAhead(question)) return null;
  const dates = NO_DATE.test(question) ? null : DATES.exec(question);
  // "The 4th of July" is a holiday, and those have their own rules.
  if (dates && holidaysSaid(dates[0]).length > 0) return null;
  if (dates?.[1]) {
    const text = [dates[1], dates[2]].filter(Boolean).join(" to ").replace(/\b(?:of|the)\s+/gi, "");
    return { at: dates.index, length: dates[0].length, days: (today) => readSpan(text, today) };
  }
  const nth = THE_NTH.exec(question);
  if (nth?.[1]) {
    const days = (today: string) => {
      const [first, last] = [nth[2], nth[3] ?? nth[2]].map(Number);
      const to = theLast(last ?? 0, today, nth[4]?.toLowerCase() === "last");
      const from = to && theLast(first ?? 0, to, false);
      return from && to ? { from, to } : null;
    };
    return { at: nth.index + nth[0].length - nth[1].length, length: nth[1].length, days };
  }
  const ago = AGO.exec(question);
  if (ago?.[1] && ago[2]) return { at: ago.index, length: ago[0].length, days: (today) => agoOf(today, ago[1] ?? "", ago[2]?.toLowerCase() ?? "", ago[3] !== undefined) };
  const past = PAST.exec(question);
  // "Last week" is the one before this, and in the list of dates. "In the last week" goes until today.
  if (past?.[4] && (past[3] || past[1] || past[2]?.toLowerCase() === "past")) return { at: past.index, length: past[0].length, days: (today) => ({ from: back(today, countOf(past[3] ?? "one"), past[4]?.toLowerCase() ?? ""), to: today }) };
  for (const [pattern, before] of BY_NAME) {
    const found = pattern.exec(question);
    if (found) return { at: found.index, length: found[0].length, days: (today) => ({ from: addDays(today, -before), to: addDays(today, -before) }) };
  }
  return null;
}

/** A question without the days it names in this way. What is left is what it asks about them. */
export function withoutDays(question: string): string {
  const its = named(question);
  return its ? `${question.slice(0, its.at)} ${question.slice(its.at + its.length)}` : question;
}

/** Whether a text says when. */
export const saysWhen = (text: string): boolean => WHEN.test(text) || named(text) !== null;

/** What stands before it, and says that it is not just that day. */
const OPEN = /\b(since|before|until|till|by|after|around|about|(?:the\s+)?week(?:end)?\s+of)\s+(?:the\s+)?$/i;
const ANY_YEAR = new RegExp(`\\b(?:(?:in\\s+)?(${YEAR})|(last|this)\\s+year)\\b`, "i");

/** The Monday and the Sunday around a day, or its Saturday and Sunday. */
export function weekOf(day: string, weekend: boolean) {
  const sinceMonday = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
  const monday = addDays(day, -sinceMonday);
  return { from: weekend ? addDays(monday, 5) : monday, to: addDays(monday, 6) };
}

/** The days a question names, where rules can tell. Null leaves them to the model. */
export function daysSaid(question: string, today: string): Days | null {
  const its = named(question);
  if (!its) return null;
  const ahead = question.slice(0, its.at);
  const open = OPEN.exec(ahead)?.[1]?.toLowerCase().replace(/^the\s+/, "").replace(/\s+/, " ");
  const rest = `${ahead.replace(OPEN, " ")} ${question.slice(its.at + its.length)}`;
  // "On Dec 23 last year"
  const [said, year, which] = ANY_YEAR.exec(rest) ?? [];
  // With another day or month in it, the two belong together in a way that no rule here knows.
  if (WHEN.test((said ? rest.replace(said, " ") : rest).replace(/\b(?:since|before|ago|recently|lately)\b/gi, " "))) return null;
  const until = year ? `${year}-12-31` : which?.toLowerCase() === "last" ? `${yearOf(today) - 1}-12-31` : today;
  const days = its.days(until);
  if (!days) return null;
  const { from, to } = days;
  switch (open) {
    case "since":
      return { from, to: null };
    case "before":
      return { from: null, to: addDays(from, -1) };
    case "until":
    case "till":
    case "by":
      return { from: null, to };
    case "after":
      return { from: addDays(to, 1), to: null };
    case "around":
    case "about":
      return from === to ? { from: addDays(from, -3), to: addDays(to, 3) } : days;
    case "week of":
      return weekOf(from, false);
    case "weekend of":
      return weekOf(from, true);
    default:
      return days;
  }
}
