import { type AnswerDTO, daysBetween, daysInWords, type Deed, entriesThatTell, type FromTag, holidaysSaid, isDay, UNKNOWN_DATE, valueText, weekdayOf } from "@forget-me-not/schema";
import type { z } from "zod";
import { IS_AHEAD, isAhead, WHEN, withoutDays } from "./askedDays.ts";
import { SPEAKS_OF_ONE } from "./askedLists.ts";
import { alike } from "./askedTags.ts";
import { literally, SMALL, words } from "./match.ts";
import { sentencesOf } from "./oldNoteRules.ts";
import { cut, namesOfSeveral, piecesOf, waysToSay } from "./otherWords.ts";
import type { Assistant, AssistantRequest } from "./provider.ts";
import { AMOUNT, type Asked, HOW_LONG_AGO } from "./question.ts";
import { asker } from "./read.ts";
import { type Ahead, isAgenda, isOverBy, type SpeaksOf, withoutComing } from "./stillAhead.ts";
import { speaksOfAnotherDay } from "./thatDay.ts";

/**
 * Much of what people ask is in the words of an entry, and in no name, tag or
 * date of it: what something cost, how long it took, what was wrong with it. A
 * model gets such a question with a few entries that share words with it, and
 * says which of them answer it and in which of their words. It writes no answer:
 * words that are not in the entry do not count.
 */

/** An entry with all that it tells. */
export interface EntryTold {
  id: string;
  /** Its day, or as much as is known of it. */
  date: string;
  text: string;
  /** Which days still ahead it speaks of, where a question is about some, and in which sentences. */
  speaksOf?: Pick<SpeaksOf, "days" | "sentences">;
}

/** An entry that answers a question, in its own words. */
export interface Telling {
  id: string;
  /** The words that a model picked out. */
  words: string;
  /** Whether that was on the day of the entry, was over by then, or was still to come. */
  when: "today" | "before" | "later";
}

// ---------------------------------------------------------------------------
// Which questions are for this
// ---------------------------------------------------------------------------

const list = (text: string) => text.split(" ");

/** Words that only ask, or say when and how often. Whatever else a question says is what it is after. */
const ASKS = new Set([
  ...SMALL,
  ...list("what when how why whose whom did do does done doing is are am be been being will would can could should if than not no never ever any all every each other another same both else you your yours mine ours these those there here just also too very really actually exactly again together"),
  ...list("pm a.m p.m m s t d re ve ll dont wont cant didnt doesnt isnt arent aint wasnt werent havent hasnt hadnt wouldnt couldnt shouldnt"),
  ...list("last first next latest recent recently time times ago since until till now currently still yet already usually always often once twice day days date week weeks weekend month months year years tomorrow tmrw"),
  ...list("many much long far late early old fast big small tall high heavy deep expensive cheap cold hot warm"),
  ...list("people person anyone anybody someone somebody everyone everybody friend friends place places somewhere anywhere thing things something anything everything kind kinds sort sorts name names called remind"),
]);

/** Nearly every entry has one of these, so they are not worth looking for. A question may still turn on one: "What did I get for the raffle?" */
const SAYS_LITTLE = new Set(list("go goes going gone went see sees seeing saw seen come comes coming came over get gets getting got gotten make makes making made say says saying said tell tells telling told think thinking thought want wanted need needs needed know knew happen happens happening happened take took taken give gave given use used plan plans planned planning"));

/** What a reading makes of these: what you did. */
const DEED_SAID: Record<Deed, string[]> = {
  saw: list("see saw seen seeing meet met meeting visit visited spend spent hang hung hanging"),
  talked: list("talk talked talking speak spoke spoken speaking chat chatted"),
  called: list("call calling phone phoned"),
  video_called: list("video call facetime facetimed"),
  messaged: list("text texted texting message messaged write wrote written"),
  had: list("have had having eat ate eaten eating drink drank drunk drinking order ordered try tried grab grabbed food foods dish dishes meal meals"),
  ate: list("eat ate eaten eating have had having order ordered try tried food foods dish dishes meal meals"),
  drank: list("drink drank drunk drinking drinks have had having order ordered try tried"),
  watched: list("watch watched watching see saw seen"),
  read: list("read reading"),
  listened: list("listen listened listening hear heard"),
  played: list("play played playing"),
  went: list("go goes going gone visit visited come came restaurant restaurants"),
  anything: [],
};
const OF_WORKS = list("movie movies film films show shows series episode episodes book books novel novels album albums song songs podcast podcasts game games music");
const OF_PROGRESS = list("finish finished complete completed start started begin began begun give gave given up abandon abandoned quit middle");
const OF_LIKING = list("like liked love loved enjoy enjoyed hate hated dislike disliked favorite favorites favourite favourites best top good bad great worst think thought feel find");
const OF_EXERCISE = list("run runs ran running jog jogs jogged jogging work worked working out workout workouts exercise exercised exercising mile miles");
/** Ways to speak of a present. */
const OF_GIVING = list("give gives gave given giving get gets got gotten getting receive received buy bought present presents gift gifts");

/** A question without some of the words in it. */
const without = (question: string, those: readonly { said: string; at: number }[]) => those.toReversed().reduce((text, { at, said }) => `${text.slice(0, at)} ${text.slice(at + said.length)}`, question);
const isAYear = (word: string) => /^(?:19|20)\d\d$/.test(word);
const WHENS = new RegExp(WHEN.source, "gi");
/** What a text says besides when it was or will be, and besides asking. */
const telling = (text: string) => cut((isAhead(text) ? withoutComing : withoutDays)(text).replace(WHENS, (said) => (isAYear(said) ? said : " "))).filter((word) => !ASKS.has(word));

/** What to look for in the words of entries. A holiday is one thing, and so is a washing machine. */
export function askedFor(question: string): string[] {
  const names = namesOfSeveral(question);
  return [...new Set([...names.map(({ said }) => said), ...telling(without(question, names)).filter((word) => !SAYS_LITTLE.has(word))])];
}

/** Whether some text has in it what is looked for, in any of the ways to say it: the refrigerator, for the fridge. */
export function hasIt(text: string, asked: string): boolean {
  const said = cut(text).flatMap(piecesOf);
  return waysToSay(asked).some(({ name, exact }) => {
    const its = piecesOf(name);
    return said.some((_, at) => its.every((word, next) => (exact ? said[at + next] === word : alike(said[at + next] ?? "", word))));
  });
}

/** Words of a question that its reading makes nothing of. One of them may be the very thing it is about: "wash", in "When did I last wash the car?" */
export function leftOver(question: string, reading: Asked, fromTag?: FromTag): string[] {
  const known = new Set([
    // What the tag's answer rests on is said with it, and it may have passed over a word.
    ...[...reading.names.map(({ name }) => name), ...(fromTag ? [] : [...reading.words, ...reading.unknown])].flatMap(words),
    ...DEED_SAID[reading.did],
    ...(reading.show === "works" || reading.workMedium || DEED_SAID.watched === DEED_SAID[reading.did] ? OF_WORKS : []),
    ...(reading.show === "places" ? DEED_SAID.went : []),
    ...(reading.show === "dishes" ? DEED_SAID.had : []),
    ...(reading.progress || reading.underWay ? OF_PROGRESS : []),
    ...(reading.reaction || reading.best || reading.how ? OF_LIKING : []),
    ...(reading.exercise ? OF_EXERCISE : []),
    ...(fromTag ? [fromTag.tag, ...fromTag.known.map(({ said }) => said), ...fromTag.besides, fromTag.wanted ?? ""].flatMap(words) : []),
    ...(fromTag?.tag === "gift" ? OF_GIVING : []),
  ]);
  return telling(without(question, holidaysSaid(question))).filter((word) => !isAYear(word) && ![...known].some((one) => alike(one, word)));
}

/** Only the words of an entry can say it: why, what it cost, what you liked about it. */
const IN_ITS_WORDS = /^(?:so )?why\b|\bhow come\b|\bwhat (?:happened|went wrong|did .+ (?:say|cost)|does .+ (?:say|cost)|(?:did|do|does)(?:n['’]?t| not)? .+ (?:like|love|enjoy|hate|dislike) about)\b/i;
/** "How many dumplings did we make?" The log counts entries, whom and what they are linked to, and what has a tag. */
const COUNTS_ELSE = /\bhow many (?!times?\b|days?\b)/i;
const wantsWords = (question: string, { want, show }: Asked, fromTag: FromTag | undefined) =>
  IN_ITS_WORDS.test(question) || (AMOUNT.test(question) && !HOW_LONG_AGO.test(question)) || (want === "count" && show === "entries" && !fromTag && COUNTS_ELSE.test(question));

/** Whether the detail that they want is filled in on any of what was found. */
export const saysWanted = ({ found, wanted }: FromTag): boolean => found.some(({ values }) => values.some((value) => value.name === wanted && valueText(value) !== ""));

/** A month or more. For a weekend a list is as good as anything: "What do I want to watch on Saturday?" */
const isFarReaching = (ahead: Ahead | null) => ahead !== null && ahead.to !== null && daysBetween(ahead.from, ahead.to) >= 27;

/** Whether what was found without a model is the answer, and not only what has the words of the question in it. */
export function isSettled(question: string, reading: Asked, { inShort, asked, thingTotal, fromLists, fromTag, who, entries }: AnswerDTO): boolean {
  if (who) return true;
  const isFar = isFarReaching(reading.ahead);
  // What somebody wants of a whole year may be on a list or have a tag, but it is what they wrote of it that says so: "Where do we want to go next year?"
  if (fromLists) return !isFar || SPEAKS_OF_ONE.test(question);
  if (!isFar && fromTag?.unsaid.length === 0 && fromTag.after === "what" && saysWanted(fromTag)) return true;
  if (inShort.type === "nothing" || (fromTag?.unsaid.length ?? 0) > 0 || reading.unknown.length > 0 || wantsWords(question, reading, fromTag) || leftOver(question, reading, fromTag).length > 0) return false;
  if (fromTag) return !isFar;
  // What is still ahead is on no day of the log, and in no count.
  if (reading.ahead) return false;
  if (inShort.type === "how") return inShort.reaction !== null;
  if (asked.show !== "entries") return thingTotal > 0;
  // A run of yours has its tag, and that says more than its words.
  if (inShort.type === "count" || (reading.exercise && (inShort.type === "when" || asked.words.join() === "exercise"))) return true;
  return reading.words.length === 0 && !asked.mentioned && entries.length > 0;
}

// ---------------------------------------------------------------------------
// Which entries to read
// ---------------------------------------------------------------------------

/** So many are read for a question. */
const MOST = 8;
/** One that only has a common word of it is not read beside one that has the rare one. */
const WORTH = 0.3;

/** The latest first, or the earliest. Without a date it is neither, so that goes last either way. */
export const byDate = (earliest: boolean) => (one: string, other: string): number =>
  Number(one === UNKNOWN_DATE) - Number(other === UNKNOWN_DATE) || (earliest ? one.localeCompare(other) : other.localeCompare(one));

/**
 * The entries that have the most in common with a question, those first. In
 * `having` are the ones that say each of its words, of `all` there are. A word
 * that few of them say counts more. With `anyway` they are read whether or not
 * they say any.
 */
export function closest<T extends Pick<EntryTold, "id" | "date">>(entries: readonly T[], having: readonly ReadonlySet<string>[], all: number, { earliest = false, anyway = false } = {}): T[] {
  const weigh = (id: string) => having.reduce((sum, ids) => sum + (ids.has(id) ? Math.log(1 + all / (1 + ids.size)) : 0), 0);
  const inTime = byDate(earliest);
  const inOrder = entries.map((one) => ({ one, weight: weigh(one.id) })).sort((a, b) => b.weight - a.weight || inTime(a.one.date, b.one.date));
  const [best] = inOrder;
  return inOrder.filter(({ weight }) => anyway || (weight > 0 && weight >= WORTH * (best?.weight ?? 0))).slice(0, MOST).map(({ one }) => one);
}

// ---------------------------------------------------------------------------
// Asking the model
// ---------------------------------------------------------------------------

const INSTRUCTIONS = `You help one person find something in their private life log. You get their question, and then some of their entries, numbered, each with its day. The entries were picked because they have some words in common with the question. That does not mean that they answer it.

For each entry that answers the question, or at least tells of the very thing it is about, give:

- entry: its number.
- words: the few words of that entry that answer the question, copied exactly as they stand there.
- when: "today" when it happened on the day the entry was written, "before" when the entry only looks back at it, "later" when it had not happened yet and is only a plan or a wish.

Leave out every entry that only shares a word with the question and is about something else. When none is left, give an empty list. Never answer in words of your own.`;

/** So much is shown of an entry in any case. */
const MOST_OF_ONE = 1_500;
/** And so much of all of them together: what a small model takes in at once, with room to spare. */
const MOST_IN_ALL = 18_000;

/** The sentences of a long entry that share a word with the question, with the ones beside them. `those` count as well. */
export function partAsked(text: string, asked: readonly string[], those: readonly string[] = []): string {
  const all = sentencesOf(text);
  const shared = (sentence: string) => asked.filter((one) => hasIt(sentence, one)).length + Number(those.some((one) => sentence.includes(one) || one.includes(sentence)));
  const inOrder = all.map((sentence, at) => ({ at, shares: shared(sentence) })).filter(({ shares }) => shares > 0).sort((a, b) => b.shares - a.shares || a.at - b.at);
  const taken = new Set<number>();
  let length = 0;
  for (const { at } of inOrder) {
    for (const near of [at, at + 1, at - 1]) {
      const sentence = all[near];
      if (sentence === undefined || taken.has(near) || length + sentence.length > MOST_OF_ONE) continue;
      taken.add(near);
      length += sentence.length + 1;
    }
  }
  const kept = [...taken].sort((a, b) => a - b);
  if (kept.length > 0) return kept.map((at, index) => `${index > 0 && kept[index - 1] !== at - 1 ? "… " : ""}${all[at]}`).join(" ");
  // Whoever dictates may leave out every full stop.
  const at = Math.max(0, text.search(new RegExp(asked.map(literally).join("|") || "^", "i")) - MOST_OF_ONE / 2);
  return text.slice(at, at + MOST_OF_ONE);
}

/** The answer to "how much" often stands far from the words of the question, so a long entry is only cut down when there is no room for all of it. */
function shown(entries: readonly EntryTold[], asked: readonly string[]): string[] {
  let room = MOST_IN_ALL - entries.reduce((sum, { text }) => sum + Math.min(text.length, MOST_OF_ONE), 0);
  return entries.map(({ text, speaksOf }) => {
    const more = text.length - MOST_OF_ONE;
    if (more <= 0) return text;
    if (more > room) return partAsked(text, asked, speaksOf?.sentences);
    room -= more;
    return text;
  });
}

const flat = (text: string) => text.replace(/\s+/g, " ").trim();
/** A model does not know by itself that 2026-12-23 was a Wednesday. */
const withWeekday = (date: string) => (isDay(date) ? `${weekdayOf(date)}, ${date}` : date);

/** For a question about what is still ahead: the day it is asked on, and which days it is about. */
export interface AskedOn {
  today: string;
  ahead: Ahead;
}

/** A small model does not work out which day "next Tuesday" is, neither for the question nor for an entry, so it is told. */
export function tellsRequest(question: string, asked: readonly string[], entries: readonly EntryTold[], on: AskedOn | null = null): AssistantRequest {
  const texts = shown(entries, asked).map(flat);
  const { from, to } = on?.ahead ?? { from: "", to: null };
  const about = to === null ? "" : `<about>\n${daysInWords({ from, to })}\n</about>\n`;
  return { shape: "tells", instructions: INSTRUCTIONS, text: `${on ? `<today>\n${withWeekday(on.today)}\n</today>\n` : ""}<question>\n${flat(question)}\n</question>\n${about}<entries>\n${entries.map(({ date, speaksOf }, at) => `${at + 1}. ${withWeekday(date)}${speaksOf ? ` (speaks of ${speaksOf.days})` : ""}: ${texts[at]}`).join("\n")}\n</entries>` };
}

// ---------------------------------------------------------------------------
// Holding its answer against the entries
// ---------------------------------------------------------------------------

/** Words that a model copied, the way they stand in the entry. Where it copied loosely, the sentence that has them. Null when the entry says nothing of the sort. */
export function wordsIn(text: string, said: string): string | null {
  const own = [...said.matchAll(/[\p{L}\p{N}]+/gu)].map(([word]) => word);
  if (own.length === 0) return null;
  // Only the signs and spaces between them may be others. A sum keeps its sign.
  const [there] = new RegExp(`(?<![\\p{L}\\p{N}])[$£€#+~]?${own.map(literally).join("[^\\p{L}\\p{N}]+")}(?![\\p{L}\\p{N}])[%"”’)!?]*`, "iu").exec(text) ?? [];
  if (there) return flat(there);
  const wanted = words(said);
  const [best] = sentencesOf(text)
    .map((sentence) => ({ sentence, has: wanted.filter((word) => words(sentence).includes(word)).length / wanted.length }))
    .sort((a, b) => b.has - a.has);
  return best && best.has >= 0.6 ? best.sentence : null;
}

/** They want to know what something cost, and then only words with a number in them are an answer. */
const PRICE = /\bhow much\b.*\b(?:costs?|pay|paid|spen[dt]|charged?|worth)\b|\bhow (?:much|expensive|cheap) (?:is|are|was|were)\b|\bwhat (?:did|does|do|is|was|were)\b.*\b(?:costs?|price)\b/i;
const HAS_A_NUMBER = /\d|\b(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen|(?:twen|thir|for|fif|six|seven|eigh|nine)ty|hundreds?|thousands?|dollars?|bucks?|euros?|cents?|free|nothing)\b/i;

/** The same for how old something is: a number, or a word for an age. */
const AGE = /\bhow old\b/i;
const SAYS_AN_AGE = /\b(?:old|older|oldest|new|newer|newest|young|younger|youngest|age[ds]?|born|birthday|years?|decades?|century|antique|ancient|vintage|second-?\s?hand|bought|since|turn(?:s|ed|ing)?)\b/i;

/** "What did the doctor say about my shoulder?" Then there is a doctor in it, or at least somebody who says something. */
const SAID_BY = /\bwhat (?:did|does|do) (.+?) (?:say|tell|think|recommend|suggest|advise|warn)\b/i;
const SAYS =
  /\b(?:sa(?:id|ys?|ying)|t(?:old|ells?|elling)|th(?:inks?|ought)|recommend(?:s|ed)?|suggest(?:s|ed)?|advi(?:ce|sed?|ses)|warn(?:s|ed)?|expla(?:ins?|ined)|according|ask(?:s|ed)?|call(?:s|ed)?|wr(?:ote|ites?)|text(?:s|ed)?|mention(?:s|ed)?|promise[sd]?|want(?:s|ed)?|sw(?:ears?|ore)|claim(?:s|ed)?|agree[sd]?|answer(?:s|ed)?|repl(?:ies|ied)|prescribed?|results?)\b/i;

/** What was eaten or given on some other day is no answer to what it was at the wedding. */
const OCCASIONS = [/\bbirthdays?\b|\bb-?days?\b/i, /\banniversar/i, /\bweddings?\b|\bmarr(?:y|ied|ying)\b/i, /\bgraduat/i, /\bfunerals?\b/i, /\bhousewarming\b/i, /\bbaby shower\b/i];

/** Whoever knows when it was last year knows when it is next. */
const EVERY_YEAR = /\b(?:birthdays?|b-?days?|anniversar(?:y|ies)|every|each|annual(?:ly)?|yearly)\b/i;

/** What is left of a model's answer once it is held against the entries. `on` is for a question about what is still ahead. */
export function checkTells({ answers }: z.infer<typeof entriesThatTell>, entries: readonly EntryTold[], question: string, on: AskedOn | null = null): Telling[] {
  const occasions = OCCASIONS.filter((occasion) => occasion.test(question));
  const saidBy = telling(SAID_BY.exec(question)?.[1] ?? "");
  // A goal is one still when its day is over.
  const isNext = on?.ahead.to === null && !on.ahead.areGoals && !EVERY_YEAR.test(question);
  const found = answers.flatMap(({ entry, words: said, when }): Telling[] => {
    const its = entries[entry - 1];
    const own = its ? wordsIn(its.text, said) : null;
    if (!its || !own || occasions.some((occasion) => !occasion.test(its.text))) return [];
    const { its: sentence, next } = around(its.text, own);
    const there = `${sentence} ${next}`;
    if (!HAS_A_NUMBER.test(there) && (PRICE.test(question) || (AGE.test(question) && !SAYS_AN_AGE.test(there)))) return [];
    if (saidBy.length > 0 && !SAYS.test(there) && !saidBy.some((who) => hasIt(its.text, who))) return [];
    // "Back on the 14th", said a month ago, is not when the next one is.
    if (isNext && !EVERY_YEAR.test(there) && isOverBy(there, its.date, on.today)) return [];
    return [{ id: its.id, words: own, when }];
  });
  return found.filter(({ id }, at) => found.findIndex((other) => other.id === id) === at);
}

/** Has a model say which of some entries answer a question. `on` is for one about what is still ahead. Fails with an AssistantProblem. */
export async function whichTell(assistant: Assistant, question: string, entries: readonly EntryTold[], on: AskedOn | null = null): Promise<Telling[]> {
  if (entries.length === 0) return [];
  const { ask } = asker(assistant, []);
  // Now and then a small one reads past the entry that does, and seldom does so again with them the other way round.
  for (const inOrder of entries.length > 1 ? [entries, entries.toReversed()] : [entries]) {
    const { reply } = await ask(tellsRequest(question, askedFor(question), inOrder, on), entriesThatTell);
    const tells = checkTells(reply, inOrder, question, on);
    if (tells.length > 0) return tells;
  }
  return [];
}

/** A sentence is shown whole when it is no longer than that. */
const SHORT = 160;
const LONGEST = 300;

/** The sentences that some words of an entry are from, and the one after them. */
function around(text: string, own: string): { its: string; next: string } {
  const all = sentencesOf(text).map(flat);
  for (let many = 1; many <= all.length; many += 1) {
    for (let at = 0; at + many <= all.length; at += 1) {
      const its = all.slice(at, at + many).join(" ");
      if (its.includes(own)) return { its, next: all[at + many] ?? "" };
    }
  }
  return { its: own, next: "" };
}

/** "He fixed it in 15 minutes)" */
const withoutHalfBrackets = (text: string) => (/^[^(]*\)/.test(text) ? text.replace(/\)(?=[^)]*$)/, "") : /\([^)]*$/.test(text) ? text.replace(/\((?=[^(]*$)/, "") : text).trim();

/** No more than fits, with some words in the middle of it. */
function cutAround(text: string, own: string): string {
  if (text.length <= LONGEST) return text;
  const at = Math.max(0, text.indexOf(own));
  const from = Math.max(0, Math.min(at - Math.max(0, Math.floor((LONGEST - own.length) / 2)), text.length - LONGEST));
  const part = text.slice(from, from + LONGEST);
  return `${from > 0 ? `…${part.replace(/^\S*\s+/, "")}` : part}`.replace(from + LONGEST < text.length ? /\s+\S*$/ : /$/, from + LONGEST < text.length ? "…" : "");
}

/** "Would I go again?" The words for it are in the question already, and are the answer all the same. */
const YES_OR_NO = /^(?:would|will|did|do|does|was|were|is|are|am|has|have|had|can|could|should)\b/i;

/**
 * What to show of an entry for an answer: the whole sentence where that is
 * short, and only the words where it is long. Words that say no more than the
 * question are no answer. What stands around them may be.
 */
export function quoteOf(text: string, own: string, question: string): string {
  const { its, next } = around(text, own);
  const isMore = asksWhen(question) || telling(own).some((word) => !hasIt(question, word));
  if (its.length <= SHORT && isMore) return its;
  if (!isMore) return cutAround(flat(YES_OR_NO.test(question.trim()) ? its : `${its} ${next}`), own);
  return cutAround(withoutHalfBrackets(own), own);
}

/** Beside days, these ask for no more than what there is: "Am I free on Friday?", "What does next week look like?" */
const OF_DAYS = new Set(list("free busy available off away around home back left calendar schedule scheduled agenda look looks looking like supposed rest special important interesting exciting fun big"));
/** What to look for besides the days, for a question about what is still ahead. */
export const askedBeside = (question: string, ahead: Ahead | null): string[] => askedFor(question).filter((word) => !ahead?.to || !OF_DAYS.has(word));

/** "Who is coming on Friday?" */
const OF_MORE = /\b(?:who|whose|whom|(?:any|some)(?:one|body)|why|which|how (?:much|many|long|far|often|late|early))\b/i;

/** Whether they only want to know what there is on some days still ahead: "What are we doing on Friday?" Which days Easter has is known. */
export const asksOnlyOfDays = (question: string, ahead: Ahead): boolean => isAgenda(ahead) && !OF_MORE.test(question) && askedBeside(question, ahead).every((word) => ahead.to !== null && holidaysSaid(word).length > 0);

/** Then this is the answer, and no model has to pick. "Next month" says something of a Friday in it only as long as nothing else does. */
export function saidOfDays(spoken: readonly SpeaksOf[]): { id: string; words: string }[] {
  const close = spoken.filter(({ isLoose }) => !isLoose);
  return (close.length > 0 ? close : spoken).map(({ id, sentences, said }) => ({ id, words: cutAround(sentences.map(flat).join(" "), said) }));
}

// ---------------------------------------------------------------------------
// When it was
// ---------------------------------------------------------------------------

/** They want to know the day. */
export const asksWhen = (question: string): boolean => /^(?:so )?when\b|^(?:what|which) (?:day|date|month|year)\b|\b(?:last|first|latest) time\b/i.test(question.trim()) || HOW_LONG_AGO.test(question) ? !IS_AHEAD.test(question.trim()) : false;

/** Whoever was met is linked to the entry, so what only has their name in it says nothing of when. */
const MEETING = /\b(?:see|saw|seen|meet|met|visit(?:ed)?|talk(?:ed)?|speak|spoken?|call(?:ed)?|phoned?|text(?:ed)?|messaged?|hang|hung)\b/i;

const MEALS = list("breakfast brunch lunch dinner supper snack dessert");
/** What says that it was done. An entry can speak of a dish, a book or a game that nobody ate, read or played that day. */
const DONE_SAID: Partial<Record<Deed, string[]>> = {
  had: [...DEED_SAID.had, ...MEALS],
  ate: [...DEED_SAID.ate, ...MEALS],
  drank: [...DEED_SAID.drank, ...MEALS],
  watched: DEED_SAID.watched,
  read: DEED_SAID.read,
  listened: DEED_SAID.listened,
  played: DEED_SAID.played,
};

/** What comes after one of these in a sentence is of another day than the rest: "I found the teapot I made back when I first rented the kiln". */
const BACK_WHEN = /\b(?:back when|(?:ever )?since|the (?:last|next) time|the (?:day|night|week|month|summer|winter|spring|fall|autumn|year) (?:that|when|before|after|(?=(?:i|we|he|she|they)\b)))\s*/gi;
/** Whether a question is about what comes after that. */
function isBackThen(sentence: string, question: string): boolean {
  const asked = askedFor(question);
  const has = (part: string) => asked.filter((one) => hasIt(part, one)).length;
  return [...sentence.matchAll(BACK_WHEN)].some(({ index, 0: said }) => has(sentence.slice(index + said.length)) > has(sentence.slice(0, index)));
}

/** "When did Kit give me the teapot?" is no day on which the teapot only comes up. */
const GAVE = /\bdid (?:\S+ ){1,4}?(give|get|buy|bring|send|lend|make) (?:me|us)\b/i;
const SAYS_GAVE = /\b(?:g[ai]ves?|given|giving|g[eo]ts?|gotten|getting|bu(?:ys?|ying)|bought|br(?:ings?|inging|ought)|presents?|gifts?|from)\b/i;
/** And these say it only where the question has them: a photo that was sent is no teapot that was given. */
const SAYS_SO: Partial<Record<string, RegExp>> = { send: /\bsen(?:ds?|t|ding)\b/i, lend: /\blen(?:ds?|t|ding)\b/i, make: /\bma(?:kes?|de|king)\b/i };

/** Whether an entry tells of something as of its own day: the model says so, and the words do not speak of another. */
export const isOfItsDay = ({ words: own, when }: Telling, { date, text }: EntryTold, question: string): boolean =>
  when === "today" && date !== UNKNOWN_DATE && !speaksOfAnotherDay(own) && !isBackThen(around(text, own).its, question);

/**
 * Whether the day of the entry is the day it was. The very sentence has to say
 * that it was eaten or read, unless the log has it as that: "Looked up a recipe
 * for squid" is of no meal. It also has to have a name in it that nobody in the
 * log goes by: "Read that Quillfeather's closed" is of no visit there.
 */
export function wasThatDay(telling: Telling, entry: EntryTold, question: string, { unknown, names, did }: Pick<Asked, "unknown" | "names" | "did">): boolean {
  if (!asksWhen(question) || !isOfItsDay(telling, entry, question)) return false;
  const { its } = around(entry.text, telling.words);
  const said = words(its);
  const [, gave] = GAVE.exec(question) ?? [];
  if (gave && !SAYS_GAVE.test(its) && !SAYS_SO[gave.toLowerCase()]?.test(its)) return false;
  const done = names.some(({ kind }) => kind === "dish" || kind === "work") ? undefined : DONE_SAID[did];
  if (done && !said.some((word) => done.includes(word))) return false;
  if (unknown.length === 0) return true;
  return !MEETING.test(question) && unknown.flatMap(words).every((word) => hasIt(its, word));
}
