import type { Stand } from "./carsAndPets.ts";

/**
 * Who and what a note has the name of, and no more: "Bettina had the baby last
 * night" is news of her, "the Copper Spoon catalog came" is no visit, and nobody
 * was ever at Craigslist. Only the words right before and after the name tell
 * that. Rules alone, no model.
 */

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------

/** Where that is all there is to it, or when it was: "had the baby on Friday", and not "had the baby on her lap". */
const THAT_WAS_IT =
  "(?=\\s*(?:$|[.,;:!?…)]|[-–—]\\s)|\\s+(?:today|tonight|yesterday|overnight|finally|early|late|last|this|and|but|so|at (?:\\d|noon|midnight|dawn|home)|on (?:mon|tues|wednes|thurs|fri|satur|sun)day|on the \\d|in the (?:night|morning|evening|car|taxi)|(?:an?|two|three|four|\\d+) (?:\\p{L}+ )?(?:hours?|days?|weeks?) (?:early|late|ago))(?!\\p{L}))";
const AND_WHOEVER = "(?:(?:\\s*,\\s*|\\s+(?:and|&|n)\\s+)(?:(?:my|our|his|her|their)\\s+)?(?:\\p{L}+\\s+)??\\p{L}+){0,2}";
const A_CHILD = "(?:(?:the|their|his|her|an?|another)\\s+)?(?:(?:first|second|third|fourth|fifth|healthy|beautiful|tiny|little|big|new)\\s+)*(?:bab(?:y|ies)(?:\\s+(?:girl|boy)s?)?|twins|triplets|girl|boy|son|daughter)";
const BORN = new RegExp(
  `^${AND_WHOEVER}\\s+(?:(?:just|finally|have|has)\\s+)*(?:(?:had|welcomed)\\s+${A_CHILD}${THAT_WAS_IT}|gave birth(?!\\p{L})|went into labou?r(?!\\p{L})|(?:is|was|are) in labou?r(?!\\p{L})|became (?:(?:an?|the)\\s+)?(?:(?:new|proud)\\s+)?(?:parents|dads?|moms?|mums?|fathers?|mothers?|grand\\p{L}+|aunts?|uncles?)${THAT_WAS_IT}|(?:was|is) born${THAT_WAS_IT})`,
  "iu",
);
const DIED = new RegExp(`^\\s+(?:(?:has|had|just|finally|suddenly|peacefully)\\s+)*(?:passed away|died)(?:${THAT_WAS_IT}|(?=\\s+(?:in (?:his|her|their) sleep|peacefully|suddenly|after a (?:long|short))(?!\\p{L})))`, "iu");
/** "Died, and the dragon got the gold". */
const IN_A_GAME = /\b(?:games?|rounds?|levels?|boss|dragon|dungeon|respawn\p{L}*|characters?|play(?:ed|ing)|laugh\p{L}*)\b/iu;
/** "We drove over to hold her", "I sat with him until the end": there, after all. */
const WAS_THERE =
  /\b(?:h[eo]ld(?:ing)?|cuddl\p{L}+|visit(?:ed|ing)?|met|meet(?:ing)?|(?:saw|see|seeing) (?:him|her|them|the (?:bab|twin|little)\p{L}*)|hugg?(?:ed|ing)?|drove|went (?:over|by|to)|stopped (?:by|over)|dropped (?:by|in)|sat with|stayed with|waited|waiting room|bedside|(?:his|her|their) side|(?:was|were) (?:there|with (?:him|her|them))|with (?:him|her|them) (?:when|until|at)|(?:said|say) goodbye|breakfast|brunch|lunch|dinner|coffee)\b/iu;
/** The day goes on after that: "Went to bed too late" is about nobody's baby, and "met her for five minutes" is. */
const IS_ABOUT_THEM = /\b(?:he|she|they|him|hers?|his|them|their|the (?:bab|twin|little|newborn)\p{L}*)\b/iu;
const WENT_OVER = /\b(?:(?:drove|went|came|headed|rushed|ran|flew) (?:right |straight )?(?:over|there|to (?:see|meet|visit|hold))|hospital|hospice|waiting room|bedside|goodbye)\b/iu;

/**
 * Whether what a note says of somebody is news: that they had a baby, or died.
 * Then you were not with them that day, unless the words around that say so.
 * `next` are the sentences that come right after the one with the news.
 */
export function isNews({ before, after }: Stand, next: readonly string[]): boolean {
  if (!BORN.test(after) && !(DIED.test(after) && !IN_A_GAME.test([after, ...next].join(" ")))) return false;
  return !WAS_THERE.test([before, after.replace(BORN, " "), ...next.filter((sentence) => IS_ABOUT_THEM.test(sentence))].join(" ")) && !next.some((sentence) => WENT_OVER.test(sentence));
}

/** "Another Omar joined the choir": not the one you know. "Another Omar classic" is about yours. */
const ANOTHER = /\b(?:(?:yet\s+)?another|an?\s+(?:different|second|third)|some\s+other)\s+$/iu;
const AND_NO_MORE = /^\s*(?:$|[^\p{L}\s'’])|^\s+(?:in|at|from|on|with|who|that|and|or|is|was|has|had|there|here|now|today|tonight|too|came|joined|showed|called|answered|works?|lives?|sat|stood)(?!\p{L})/iu;
const ALSO_CALLED = /\b(?:names?(?:['’]s|\s+is|\s+was)?\s+also|also\s+(?:named|called)|(?:named|called)\s+also)\s+$/iu;
const CALLED = /\b(?:named|called|names?(?:['’]s|\s+is|\s+was))\s+$/iu;
/** Whether somebody only has the same name as another: "the new coxswain is called Omar, too". */
export const hasTheSameName = ({ before, after }: Stand): boolean =>
  (ANOTHER.test(before) && AND_NO_MORE.test(after)) || ALSO_CALLED.test(before) || (CALLED.test(before) && /^\s*,?\s+(?:too|also|as well)(?!\p{L})/iu.test(after));

const ONE_OF_THEM = "\\p{L}[\\p{L}'’-]*(?:\\s*,\\s*(?:(?:and|&|n)\\s+)?|\\s+(?:and|&|n)\\s+)";
/** "On a call with Bettina", "two calls with Ivo and Bettina". Not "a call with the bank, lunch with Bettina". */
const A_CALL_WITH = new RegExp(`(?<!\\p{L})(?:calls?|(?:gave|rang) up)\\s+(?:(?:today|earlier|tonight|again|this (?:morning|afternoon|evening)|(?:at|until|from) \\d[\\d:]*(?:\\s?[ap]m)?)\\s+)?(?:with|from)\\s+(?:${ONE_OF_THEM}){0,4}$`, "iu");
/** "Six calls before lunch, the longest of them with Bettina". */
const ONE_CALL_WITH = new RegExp(
  `(?<!\\p{L})calls(?!\\p{L})[^.!?;]{0,60}?[,(–—-]\\s*(?:(?:and|also|mostly|including)\\s+)*(?:(?:the\\s+)?(?:first|last|longest|shortest|best|worst|other)(?:\\s+one)?|one|two|three|some|another|most|all)(?:\\s+of\\s+(?:them|those|which))?(?:\\s+(?:was|were))?\\s+with\\s+(?:${ONE_OF_THEM}){0,4}$`,
  "iu",
);
const GAVE_A_CALL = /(?<!\p{L})(?:g(?:a|i)ve|giving|owed?)\s+$/iu;
const A_CALL = /^\s+an?\s+(?:(?:quick|long|short|little)\s+)?(?:call|ring)(?!\p{L})/iu;
/** Whether the note has somebody at the other end of a call, in so many words. */
export const isOnACall = ({ before, after }: Stand): boolean => A_CALL_WITH.test(before) || ONE_CALL_WITH.test(before) || (GAVE_A_CALL.test(before) && A_CALL.test(after));

// ---------------------------------------------------------------------------
// Places
// ---------------------------------------------------------------------------

/** "The Copper Spoon catalog", "the Lantern Cinema newsletter". */
const OF_THEIRS =
  /^(?:['’]s)?\s+(?:(?:new|old|\p{Ll}+ly)\s+)?(?:decision|offer|job|position|role|opening|recruiter|application|app|account|ads?|commercial|website|site|blog|newsletter|e-?mails?|gift cards?|coupons?|vouchers?|subscription|stocks?|shares|catalog(?:ue)?|survey|calendar|poster|(?:t-?)?shirt|hoodie|mug|magnet|postcard|tote)(?!\p{L})/iu;
/** "A podcast about Duluth", "the episode on the Copper Spoon". */
const A_WORK_ABOUT = /\b(?:episodes?|podcasts?|articles?|documentar(?:y|ies)|books?|videos?|posts?|stor(?:y|ies)|chapters?|series|threads?|talk|lecture|essay)\s+(?:on|about)\s+(?:the\s+)?$/iu;
/** "A gift card for the Copper Spoon", "a package from Harbor Shop". */
const FROM_THEM = /\b(?:offers?|e-?mails?|letters?|calls?|texts?|messages?|voicemails?|packages?|parcels?|invit(?:es?|ations?)|coupons?|ads?|catalog(?:ue)?s?|newsletters?|invoices?|refunds?|gift cards?|vouchers?|rejections?)\s+(?:from|for|to)\s+(?:the\s+)?$/iu;
const FETCHED = /\b(?:pick(?:ed|ing)? up|collected|fetched|grabbed|bought|got (?:it|them|this|that))\b/iu;
/** "Omar works at the Old Dairy", "Bettina got hired at the Copper Spoon". */
const WANTS_IN = /\b(?:appl(?:ied|ying) (?:to|at|for)|hear(?:d|ing)? (?:back )?from|works (?:at|for)|is working (?:at|for)|(?:got )?hired (?:by|at)|laid off (?:from|by)|fired from)\s+(?:the\s+)?$/iu;
/** Whether something that may be a place is only named: whose job it is, a mail from there, a film about it. */
export const isOnlyAName = ({ before, after }: Stand): boolean => OF_THEIRS.test(after) || A_WORK_ABOUT.test(before) || WANTS_IN.test(before) || (FROM_THEM.test(before) && !FETCHED.test(before));

/** What there is only on a screen. Nobody was ever there, whatever they got from it. */
const ON_A_SCREEN = new Set(
  (
    "thumbtack|craigslist|craigs list|ebay|etsy|facebook|facebook marketplace|fb marketplace|marketplace|nextdoor|reddit|yelp|angi|angies list|taskrabbit|zillow|redfin|trulia|linkedin|indeed|glassdoor|" +
    "youtube|netflix|hulu|hbo max|disney plus|spotify|pandora|twitch|tiktok|instagram|twitter|snapchat|pinterest|whatsapp|discord|slack|zoom|skype|facetime|google|google maps|google meet|microsoft teams|gmail|outlook|" +
    "venmo|paypal|cash app|zelle|opentable|resy|doordash|grubhub|uber eats|ubereats|postmates|instacart|strava|garmin connect|myfitnesspal|duolingo|audible|kindle|libby|hoopla|goodreads|letterboxd|imdb|rotten tomatoes|" +
    "ticketmaster|stubhub|seatgeek|eventbrite|meetup|kickstarter|gofundme|patreon|substack|wikipedia|chatgpt|temu|shein|chewy|poshmark|depop|mercari|offerup|expedia|priceline|vrbo|turo|kayak com|booking com|hotels com"
  ).split("|"),
);
/** The name of a site or an app, in the words of `norm`. */
export const isOnAScreen = (name: string): boolean => ON_A_SCREEN.has(name.replace(/\s(?:com|app|website|site)$/, "")) || ON_A_SCREEN.has(name);
