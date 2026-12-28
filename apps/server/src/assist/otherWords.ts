import { type HolidaySaid, holidaysSaid, literally } from "@forget-me-not/schema";
import { SMALL, words } from "./match.ts";

/**
 * What stands for the same as a word somebody typed. Postgres knows that "hiked"
 * is "hike", and not that "ran" is "run" or that a couch is a sofa. In here is
 * only what seldom means anything else: "left", "found" and "fell" would bring
 * back too much, and "ill" is how many people write "I'll".
 */

// ---------------------------------------------------------------------------
// Where a text is cut into words
// ---------------------------------------------------------------------------

/** Letters that are no other letter with an accent, and that `unaccent` in the database writes like this. */
const PLAIN: Record<string, string> = { ø: "o", æ: "ae", œ: "oe", ß: "ss", đ: "d", ð: "d", ł: "l", ı: "i", þ: "th", ħ: "h" };
/** 6.50, and letters that stand for a name: "J.K.", "D. C." */
const WHOLE = /(\d+(?:\.\d+)+|(?<![\p{L}\d.])\p{L}(?:\.\p{L}(?![\p{L}\d])|\.\s\p{L}(?=\.))+)/gu;

/**
 * The words of a text, cut as `log_words` in the database cuts them: "don't" is
 * nobody called Don, and 6.50 is one number. Letters that stand for a name are
 * one of them here, "j.k", and `piecesOf` has them as they are in the log.
 */
export const cut = (text: string): string[] =>
  text
    .replace(/(?<=n)['’](?=t(?![\p{L}\d]))|(?<=\d),(?=\d{3}(?!\d))/giu, "")
    .replace(/[øæœßđðłıþħ]/giu, (letter) => PLAIN[letter.toLowerCase()] ?? letter)
    .split(WHOLE)
    .flatMap((part, at) => (at % 2 === 1 ? part.replace(/\s/g, "").toLowerCase() : words(part)));

/** What stands in the log for one of these, or for a name: each letter of "j.k", and each word of "hard drive". */
export const piecesOf = (name: string): string[] => (/^\d/.test(name) ? [name] : name.split(/[ ./]/));

/** Words that only hold others together. "Dinner with Kit" is a dinner that Kit was at, whether or not anybody wrote "with". */
const BETWEEN = new Set(
  "a an the and or with w at in on of to for from by about is are was were am be been i we you he she they me us him them my our your his her their its it this that these those there did do does had has have".split(" "),
);
/** The words that say something. All of them where none does: "it" is a book, and "the who" a band. */
export const withoutLittle = <One>(all: One[]): One[] => {
  const others = all.filter((one) => typeof one !== "string" || !BETWEEN.has(one));
  return others.length > 0 ? others : all;
};

// ---------------------------------------------------------------------------
// What means the same
// ---------------------------------------------------------------------------

/** Forms of a word that have other letters. */
const FORMS = [
  "run ran", "swim swam swum", "ride rode ridden", "drive drove driven", "fly flew flown", "eat ate eaten", "drink drank drunk", "meet met", "buy bought", "bring brought", "write wrote written",
  "sing sang sung", "sleep slept", "win won", "lose lost", "break broke broken", "build built", "send sent", "spend spent", "pay paid", "sell sold", "teach taught", "catch caught", "grow grew grown",
  "throw threw thrown", "wear wore worn", "speak spoke spoken", "hear heard", "steal stole stolen", "dig dug", "feed fed", "fight fought", "freeze froze frozen", "choose chose chosen", "forget forgot forgotten", "tell told",
  "wake woke woken", "blow blew blown", "draw drew drawn", "hang hung", "sweep swept", "hide hid hidden", "shake shook shaken", "tear tore torn", "begin began begun", "burn burnt",
  "dream dreamt", "learn learnt", "sting stung", "shrink shrank shrunk", "bleed bled", "spin spun", "weigh weight",
  "child children", "woman women", "man men", "tooth teeth", "foot feet", "mouse mice", "goose geese", "knife knives", "loaf loaves", "wolf wolves", "shelf shelves", "scarf scarves",
].map((forms) => forms.split(" "));

/** One way to say something: a word, or several in a row. */
export interface Way {
  name: string;
  /** Only in just these letters, and in no other form. */
  exact: boolean;
}

/**
 * What goes by several names. One of more than one word is one thing all the
 * same: "coffee shop" is no coffee. A name with a "=" counts only just as it
 * stands here: Postgres takes "presents" and "presentation" for one word, and
 * drops the "t" of a T-shirt.
 */
const SAME_THING = [
  // At home
  "fridge, refrigerator", "couch, sofa", "tv, television, telly", "washing machine, washer", "ac, =a/c, air conditioner, air conditioning", "trash, garbage", "apartment, apt",
  "pc, computer", "hdd, hard drive, hard disk", "wifi, wi fi", "email, e mail", "phone, telephone, cellphone, cell phone",
  // Out and about
  "bike, bicycle", "plane, airplane", "taxi, cab", "pharmacy, drugstore, drug store", "supermarket, grocery store", "cafe, coffee shop, coffeehouse", "cinema, movie theater, movie theatre",
  "road trip, roadtrip", "new york, new york city, nyc", "saint, st", "mount, mt",
  // To see to
  "haircut, hair cut, barber, hairdresser", "doctor, dr", "dentist, dental", "vet, veterinarian", "xray, x ray", "vomit, puke, throw up, threw up, throwing up", "appointment, appt", "lawyer, attorney",
  // The rest
  "gift, =present, =presents", "child, children, =kid, =kids", "birthday, bday, b day", "movie, film", "photo, photograph, picture, pic", "burger, hamburger", "barbecue, barbeque, bbq", "veggie, vegetable", "shrimp, prawn",
  "tshirt, =t shirt, =t shirts, tee shirt", "pajamas, pyjamas, pjs",
  // The same word written in two ways
  "donut, doughnut", "theater, theatre", "center, centre", "color, colour", "favorite, favourite, fave, fav", "gray, grey", "jewelry, jewellery", "mustache, moustache", "neighbor, neighbour", "omelet, omelette",
  "whiskey, whisky", "yogurt, yoghurt",
].map((names) => names.split(", ").map((name): Way => ({ name: name.replace("=", ""), exact: name.startsWith("=") })));

/**
 * Words that are one and the same to Postgres, and to nobody else: "evening" is
 * "even" to it, and whoever is tired is a tire. So only these forms of each count.
 */
const APART = [
  "evening evenings", "even", "park parks", "parking parked", "wedding weddings", "wed weds", "box boxes boxed", "boxing", "tire tires", "tired tiring", "engine engines", "engineer engineers engineering",
  "animal animals", "anime", "animation animations animated", "success successes successful successfully", "succession", "organ organs", "organize organizes organized organizing", "university universities", "universe",
].map((forms) => forms.split(" "));

const isFormOf = (word: string, base: string) => [base, `${base}s`, `${base}es`, `${base}ing`, `${base.replace(/e$/, "")}ing`, `${base}${base.at(-1)}ing`].includes(word);
const isPluralOf = (word: string, one: string) => [one, `${one}s`, `${one}es`, one.replace(/y$/, "ies")].includes(word);
const isIt = (said: string, name: string) => isPluralOf(said, name) || isPluralOf(name, said);

/** All the ways to say a word, or a name of several words. The first is the way it was said. */
export function waysToSay(said: string): Way[] {
  const its = said.toLowerCase().replace(/[\s-]+/g, " ");
  const only = APART.find((one) => one.includes(its));
  if (only) return [its, ...only.filter((form) => form !== its)].map((name) => ({ name, exact: true }));
  if (/^\p{L}(?:\.\p{L})+$/u.test(its)) {
    // "D.C." may be written "DC". But whoever looks for the "U.S." is not after every "us".
    const joined = its.replaceAll(".", "");
    return [{ name: its, exact: true }, ...(SMALL.has(joined) || joined === "am" ? [] : waysToSay(joined).filter(({ name }) => name !== its))];
  }
  const forms = FORMS.find(([base = "", ...others]) => isFormOf(its, base) || others.includes(its)) ?? [];
  const names = SAME_THING.filter((one) => one.some(({ name }) => isIt(its, name) || forms.includes(name))).flat();
  // One that is typed as a single word is looked for in all its forms, as any other word is.
  const itself = { name: its, exact: / |\//.test(its) && names.some(({ name, exact }) => exact && isIt(its, name)) };
  // "JK" may be written "J.K.", and a "TV" as "T.V." One with an "a" or an "I" in it is left out: those two are in every other entry.
  const letters = [its, ...names.map(({ name }) => name)].filter((name) => /^[b-hj-z]{2,3}$/.test(name)).map((name) => ({ name: name.split("").join("."), exact: true }));
  const others = [...forms.map((name) => ({ name, exact: false })), ...names, ...letters].filter(({ name }) => name !== its);
  return [itself, ...others.filter(({ name }, at) => others.findIndex((other) => other.name === name) === at)];
}

const OF_SEVERAL_WORDS = new RegExp(
  `(?<![\\p{L}\\d])(?:${SAME_THING.flat()
    .map(({ name }) => name)
    .filter((name) => / |\//.test(name))
    .sort((one, other) => other.length - one.length)
    .map((name) => literally(name).replace(/ /g, "[\\s-]+"))
    .join("|")})s?(?![\\p{L}\\d])`,
  "giu",
);

/** Holidays and other names of more than one word in a text, in their order. Each is one thing to look for: "New Year's Eve", "washing machine". */
export function namesOfSeveral(text: string): (HolidaySaid | { said: string; at: number })[] {
  const holidays = holidaysSaid(text);
  const others = [...text.matchAll(OF_SEVERAL_WORDS)].map(({ 0: said, index: at }) => ({ said, at }));
  return [...holidays, ...others.filter(({ at }) => !holidays.some((one) => at >= one.at && at < one.at + one.said.length))].sort((one, other) => one.at - other.at);
}
