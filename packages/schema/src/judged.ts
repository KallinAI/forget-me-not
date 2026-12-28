import { type Among, isFavorite } from "./favorites.ts";
import type { Reaction } from "./links.ts";

/** What may stand behind a word of praise without taking it over. "Good wine" is about the wine, "a great meal" about whatever was eaten. */
const STILL_ABOUT_IT =
  "it|this|that|them|one|ones|thing|stuff|and|but|or|as|at|for|to|too|though|tho|again|overall|honestly|tbh|considering|in|on|with|w|from|all|by|if|when|because|since|so|now|today|tonight|meal|food|dish|place|spot|restaurant|dinner|lunch|brunch|breakfast|book|movie|film|show|read|watch|game|album|song|enough|even|actually|really|i|we|she|he|they|the|a|an|my|every|ever|lol|haha";
const said = (praise: string) => new RegExp(`\\b(?:${praise})\\b(?!\\s+(?!(?:${STILL_ABOUT_IT})\\b)\\p{L})`, "iu");
/** The first that fits counts, so "nothing special, fine" is fine and "so good" is not merely good. */
const JUDGED: [RegExp, Reaction][] = [
  [/^(?:still )?love$|\b(?:the best|love (?:it|this|that|them))\b/i, "loved"],
  [said("loved|amazing|incredible|unreal|fantastic|phenomenal|delicious|outstanding|excellent|brilliant|divine|heavenly|spectacular|perfect|perfection|epic|insane|stunning|superb|wonderful|unbelievable|mind[- ]?(?:blown|blowing)|obsessed|masterpiece|so good"), "loved"],
  [said("hated|awful|terrible|horrible|gross|disgusting|disappointing|let ?down|bland|boring|dull|overrated|overhyped"), "disliked"],
  // "Too bad", "my bad", "felt bad for them", "wanted it so bad" and "went bad" are said of something else.
  [new RegExp(`(?<!\\b(?:not|too|my|(?<!\\b(?:is|was|are|were|tasted|looked|sounded|just)\\s)so|as|no|half|feel(?:s|ing)?|felt|w[ea]nt(?:ed|s)?|go(?:es|ing|ne)?|hurt(?:s|ing)?|need(?:ed|s)?|miss(?:ed|es)?)(?: (?:it|that|them|him|her))?(?: (?:so|too|really|this|that|pretty|kind of|a bit|a little))?\\s)${said("bad").source}`, "iu"), "disliked"],
  [said("fine|okay|ok|all ?right|so-so|meh|nothing special|decent|average|mediocre|basic|(?:pretty|kinda|kind of|so|very|super) mid"), "fine"],
  [said("liked|enjoyed|great|good|nice|tasty|solid|lovely|not bad"), "liked"],
];
/** Whole sayings, in which a "not" or a "than" turns nothing around: "nothing has ever tasted that good", "better than they sound". */
const SAYINGS: [RegExp, Reaction][] = [
  [/\b(?:nothing(?: (?:has|had))?(?: ever)? (?:tasted|been|was|looked|sounded) (?:that|so|as|this) good|(?:never had (?:a )?|could(?:n['’]?t| not) (?:be|have been) (?:any )?)better|to die for|have(?:n['’]?t| not) (?:enjoyed|liked|loved|laughed|eaten|had|seen|read|heard)\b[^.;!?]*\b(?:that|so|this|as) (?:much|good|well|hard))\b/i, "loved"],
  [/\b(?:better|nicer|funnier|tastier) than (?:(?:it|they|that|this) (?:sounds?|looks?|sounded|looked)|(?:i |we )?expected)\b/i, "liked"],
  [/\b(?:regret(?:t?ed|ting)? (?:it|that|them|every \p{L}+)|(?:can|could)(?:['’]?t|n['’]?t|not) stand (?:it|them|him|her|that|this|a single))\b/iu, "disliked"],
  // "The jokes fell flat", and not "I fell flat on my face".
  [/\b(?:fell|falls?|fallen|falling|land(?:s|ed|ing)?) (?:(?:kind of|kinda|sort of|a (?:bit|little)|pretty|completely|totally|so|just|rather|really) )*flat\b(?! (?:on|onto|against|in|out)\b)/i, "disliked"],
  [/\b(?:not (?:really |quite |exactly |at all )?(?:my (?:thing|cup of tea|taste|jam)\b|for me(?=\s*(?:[.,;:!?)]|$)))|(?:did|do|does)(?:n['’]?t| not) (?:really |quite )?do (?:it|much|a lot|anything) for me\b|(?:complete |total |such )?a waste of (?:my |our )?(?:time|money|an? \p{L}+)\b)/iu, "disliked"],
  [/\b(?:hit|hits) the spot\b/i, "liked"],
  // "Not too bad", "wasn't bad at all", and not "wasn't as bad as I feared" or "not bad for you".
  [/\b(?:not|(?:is|was|are|were|ai)n['’]?t)(?: (?:an?|too|so|that|half|all that|really))?(?: half)? bad\b(?! (?:for (?:you|me|us|him|her|them)|enough|as)\b)/i, "liked"],
  [/\b(?:could(?:n['’]?t| not) (?:put it down|stop (?:reading|laughing|eating|listening|watching))|bl(?:ew|own) (?:me |us )?away|knocked (?:my|our) socks off)\b/i, "loved"],
];
/** The words of such a saying, when there is one. */
export const sayingIn = (about: string): string | null => SAYINGS.map(([words]) => words.exec(about)?.[0]).find((found) => found !== undefined) ?? null;
/** "Not good", "wasn't great", "could have been better", "solid, though a bit slow": up to you to say what that comes to. */
const TURNED = /\b(not(?! bad\b)|never|hardly|could|should|would|than|but|(?:al)?though(?=\s+\p{L}))\b|n['’]t\b/iu;

/**
 * How someone found something, in their own words about it: "loved it", "it was
 * amazing", "one of my favorites". Null when it says nothing of the kind, and
 * "unclear" when it does but the other way round or only half.
 */
export function judgedIn(about: string, among?: Among): Reaction | "unclear" | null {
  if (isFavorite(about, among)) return "loved";
  const saying = SAYINGS.find(([words]) => words.test(about));
  if (saying) return saying[1];
  const found = JUDGED.find(([words]) => words.test(about));
  return found ? (TURNED.test(about) ? "unclear" : found[1]) : null;
}

const NUMBERS = ["one", "two", "three", "four", "five"];
/** "4/5", "8 out of 10". */
export const OUT_OF = /(?<![\d/.])(\d{1,3}(?:\.\d+)?)\s*(?:\/|out of)\s*(5|10|100)(?![\d/])/i;
const STARS = /(?:(\d(?:\.\d+)?)|\b(one|two|three|four|five))(?:\s+and a half)?\s*(?:-\s*)?stars?\b(?!\s+(?:hotel|resort|restaurant|place|general|review))|([★⭐]{1,5})\uFE0F?[½☆]*/iu;

/** A rating as a reaction, and where it stands. Three stars of five are liked, the way Goodreads explains its own. */
export function ratingIn(text: string): { reaction: Reaction; at: number } | null {
  const outOf = OUT_OF.exec(text);
  const stars = STARS.exec(text);
  const [, number, word, signs] = stars ?? [];
  const of5 = outOf ? (Number(outOf[1]) / Number(outOf[2])) * 5 : number ? Number(number) : word ? NUMBERS.indexOf(word.toLowerCase()) + 1 : signs ? [...signs].length : null;
  if (of5 === null || of5 > 5) return null;
  return { reaction: of5 >= 4.5 ? "loved" : of5 >= 3 ? "liked" : of5 >= 2 ? "fine" : "disliked", at: (outOf ?? stars)?.index ?? 0 };
}

const BEFORE = /^(?:(?:it|this|that|which)(?:\s+(?:was|is)|['’]s)?\s+|(?:i|we|really|absolutely|totally|pretty|just|very|kinda|honestly|actually|quite|such an?|an?)\s+)+/i;
const AFTER = /\s+(?:it|this|that|them|one|book|movie|film|show|read|watch|game|album|meal|food|place|spot|overall|again|all of it|every (?:minute|page|bite|second|word)(?: of it)?)$/i;

/**
 * The same for a remark in a list: "loved it, cried at the end". Only where that
 * is said of the thing itself, so "great patio" and "good for groups" do not count.
 */
export function judgedInRemark(remark: string, among?: Among): Reaction | null {
  if (isFavorite(remark, among)) return "loved";
  if (TURNED.test(remark)) return null;
  for (const piece of remark.split(/\s*[,.;:!?()\n]+\s*|\s+[-–—]\s+/)) {
    const bare = piece.trim().replace(BEFORE, "").replace(AFTER, "");
    const found = JUDGED.find(([words]) => words.exec(bare)?.[0].length === bare.length);
    if (bare && found) return found[1];
  }
  return null;
}
