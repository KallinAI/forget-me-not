/**
 * Whether a day that a text names has been already, as far as its words say: "We
 * went to the quiz on Friday", and not "Dana said that the quiz is on Friday". For
 * days that are named without a year, which may be the last such day or the next.
 */

const any = (...those: string[]) => `(?:${those.join("|")})`;
const NEW = "(?<![\\p{L}'’])";
const after = (...those: string[]) => `(?<=${NEW}${any(...those)}\\s)`;
const notAfter = (...those: string[]) => `(?<!${NEW}${any(...those)}\\s)`;
const A_NOUN_COMES = "the|an?|my|our|his|her|their|your|this|that";

/** What says that something is still to be, or was settled for later. */
const TO_BE = any(
  `(?:${NEW}(?:have|has)|['’]ve) got`,
  `${NEW}(?:is|are|am|be|will|won['’]t|can|could|should|must|may|might|have|has|gonna|gotta)`,
  // "It's", "Dana's coming", and from whoever leaves out the sign "shes leaving".
  `(?<=${NEW}(?:it|that|he|she|there|what|who|here|this))['’]?s`,
  "['’]s(?= \\p{L}+ing(?!\\p{L}))",
  `['’](?:re|m|ll)|${NEW}(?:im|youre|theyre)`,
  // "Dana said she'd call".
  `(?<=${NEW}(?:said|says|say|told \\p{L}+|promised|hoped|thought)(?: that)? (?:i|we|he|she|it|they|you))['’]d`,
  `${NEW}(?:want(?:s|ed)?|need(?:s|ed)?|hop(?:e|es|ed|ing)|plan(?:s|ned|ning)?|invit\\p{L}+|schedul\\p{L}+|reserv(?:e|es|ed|ing|ations?)|promis\\p{L}+|suggest\\p{L}*|offer\\p{L}*|arrang\\p{L}+|register\\p{L}*|postpon\\p{L}+|reschedul\\p{L}+|delay\\p{L}*|remind\\p{L}*)`,
  `${NEW}(?:sign(?:ed|ing)? (?:\\p{L}+ )?up|book(?:ed|ing)?|agreed|tickets?|tix|appointments?|appt|due|comes?|starts?|opens?|arrives?|${after("he", "she", "it", "who")}leaves)`,
  // "To row", and neither "to the lake" nor "went to see".
  `${notAfter("went|came|drove|flew|walked|rode|ran|biked|hiked|headed|moved|returned|had|got|tried|managed|used|started|stopped|listened|talked|spoke|wrote|able|back|over|up|down|out|trip|drive|way|next|close")}${NEW}to (?!(?:${A_NOUN_COMES})(?!\\p{L}))\\p{L}+`,
);
/** What says that it was: "went", "rowed", but not "so excited" and "the left one". */
const HAS_BEEN = any(
  `${NEW}(?:did|was|were|had|went|came|got|saw|met|ate|drank|made|took|spoke|told|said|read|flew|drove|rode|ran|swam|slept|woke|spent|felt|won|lost|broke|fell|began|hung|gave|found|sat|stood|bought|brought|wrote|sang|kept|held|heard|thought|knew|quit|been)`,
  `${notAfter(A_NOUN_COMES)}${NEW}left`,
  `${notAfter("is|are|am|be|get|getting|so|very|really|pretty|super|too|not|all")}(?<!['’](?:s|re|m) )${NEW}\\p{L}{3,}(?<!e)ed`,
);
/** "Should have seen it", which has "should" and "have" in it all the same. */
const IS_DONE = `(?:${NEW}(?:have|has|of)|['’](?:ve|d)) (?:never |not |already |just |only |always |finally )?${any("been", "seen", "gone", "done", "had", "eaten", "taken", "known", "slept", "driven", "flown", "ridden", "swum", "fallen", "broken", "worn", "won", "lost", "met", "read", "heard", "kept", "spent", "felt")}`;
const EITHER = new RegExp(`(?:(?<done>${IS_DONE})|(?<toBe>${TO_BE})|(?<been>${HAS_BEEN}))(?!\\p{L})`, "giu");
/** A part of a sentence ends there. */
const ENDS = /[.!?…]+["”'’)]*(?=\s|$)|\n+|[,;:()—–]|\s-+\s|\b(?:but|so|because|and then)\b/g;

/** "We were going to swim on Saturday." */
const FELL_THROUGH = /\b(?:was|were)(?:n['’]?t)? (?:\p{L}+ )?(?:going|supposed|meant|planning|hoping|about) to\b/iu;
/** "Seats for Friday", "moved to Friday", "told Dana about the puppets this Friday". */
const FOR_IT = /\b(?:for|by|until|till?|before|about|\S+ this|coming|(?:moved|pushed|postponed|changed|switched|shifted|delayed|put (?:it )?off)\b.*\bto)\s+(?:the\s+)?$/i;
/** "Another quiet Sunday", "on a Saturday", "it's Tuesday". */
const NOT_NEXT = /\b(?:quiet|slow|lazy|busy|long|good|great|nice|proper|normal|regular|rainy|snowy|sunny|typical|perfect|boring|crazy|hectic|another|an?|that|one|some|most|it['’]?s|it was)\s+$/i;
export const IS_WEEKDAY = /^(?:mon|tues?|wed(?:nes|s)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?$/i;
/** "Dana booked it back in March", and neither "is back in March" nor "going back in March" nor "wants me back in March". */
const BACK_THEN = /(?<!(?:\b(?:and|is|are|am|be|comes?|coming|go|goes|going|gets?|getting|moves?|moving|flies|flying)|['’](?:s|re|m)|\b(?:wants?|needs?)(?: \p{L}+){1,3})\s)\bback\s+$/iu;
/** "Back on the 14th for the other tooth." What comes after it says whether it was. */
const isBackOn = (before: string, said: string) => /^\P{L}*back\s+$/iu.test(before) && /^on\b/i.test(said);
/** "The first time in two weeks", "haven't rowed in two weeks". */
const IN_ALL_THAT_TIME = /\b(?:first|last|only|times?|once|twice|never|not|hardly|barely|\p{L}+n['’]?t)\b/iu;
const A_WHILE = /^in\b.*\b(?:days?|weeks?|months?|years?)$/i;

/** `at` is where the text names the day, and `said` in which words. What stands closest before it counts, and only without that what comes after it. */
export function hasBeen(text: string, at: number, said: string): boolean {
  const cuts = [...text.matchAll(ENDS)];
  const from = cuts.filter(({ index, 0: its }) => index + its.length <= at).at(-1);
  // "In Jan." may end with the sentence, too.
  const behind = at + said.replace(/\.$/, "").length;
  const to = cuts.find(({ index }) => index >= behind);
  const before = text.slice(from ? from.index + from[0].length : 0, at);
  if (FELL_THROUGH.test(before)) return true;
  if (FOR_IT.test(before)) return false;
  if ((BACK_THEN.test(before) && !isBackOn(before, said)) || (IS_WEEKDAY.test(said) && NOT_NEXT.test(before)) || (A_WHILE.test(said) && IN_ALL_THAT_TIME.test(before))) return true;
  // "Wrote to Dana" is nothing that is still to be done.
  const marks = (part: string) => [...part.matchAll(EITHER)].filter(([its]) => !/^to \p{Lu}/u.test(its));
  const closest = marks(before).at(-1) ?? marks(text.slice(behind, to?.index))[0];
  return closest !== undefined && closest.groups?.toBe === undefined;
}
