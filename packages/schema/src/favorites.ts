/**
 * "One of my favorite games": calling something a favorite of yours says how
 * you like it as plainly as "loved it" does. Rules alone say whose favorite it
 * is and of what, since "Dana's favorite" is not yours, and "my favorite movie"
 * says nothing about the theater.
 */

/** What something can be a favorite among, by what it is. */
const SORTS = {
  work: "movies?|films?|books?|novels?|memoirs?|stor(?:y|ies)|comics?|shows?|series|musicals?|plays?|comed(?:y|ies)|documentar(?:y|ies)|games?|albums?|records?|songs?|podcasts?|reads?",
  dish: "dish(?:es)?|meals?|foods?|desserts?|snacks?|treats?|sandwich(?:es)?|soups?|cakes?|pies?|drinks?|beers?|wines?|cocktails?|teas?|coffees?",
  place: "places?|spots?|restaurants?|diners?|joints?|bars?|pubs?|caf[eé]s?|shops?|stores?|baker(?:y|ies)|brewer(?:y|ies)|parks?|trails?|hikes?|beach(?:es)?|museums?|theat(?:er|re)s?|cinemas?|hotels?|towns?|cit(?:y|ies)",
};
export type Among = keyof typeof SORTS;

/** "My absolute favorite", "one of our favorites", "a new favorite". */
const HOW = "(?:(?:new|old|absolute|personal|instant|definite|real|family|current|long[- ]?time|all[- ]?time|number one) )*";
const MINE = `(?:(?:one|two|three|another|another one|some|a few) of |among )?(?:my|our) ${HOW}favou?rites?`;
const A_NEW = `an? ${HOW}favou?rite(?! (?:of (?!mine|ours|all)|with|among|for|in|at))`;
const ALL_TIME = `(?<!['’]s? |(?<!\\p{L})(?:his|her|their|your|whose|the) )all[- ]?time favou?rites?`;
/** What may follow without making another thing of it, as "my favorite part" and "my favorite movie theater" do. */
const STILL_IT = "and|but|or|as|at|for|to|too|though|tho|again|overall|honestly|tbh|in|on|with|w|from|by|if|when|because|since|so|now|today|tonight|yesterday|last|ever|of|right|still|always|all|this|that|the|these|we|i|he|she|they|it|you|after|before|out|there|here|around|downtown|growing|even|already|lol|haha";
/** "My favorite movie ever is another one", "my favorite that night was the soup": then something else is the favorite. */
const IS_ANOTHER = "(?:\\s+(?:ever|now|today|tonight|there|here|so far|of all time|(?:of )?(?:the|this|that|all) \\p{L}+))*\\s+(?:is|was|are|were|has|have|had|will|would)(?!\\p{L})";
const ENDS = `(?![\\p{L}'’-])(?!\\s+(?!(?:${STILL_IT})(?!\\p{L}))[\\p{L}\\d])(?!${IS_ANOTHER})`;
/** "Tim Burton" in "my favorite Tim Burton movie". */
const WHICH = `(?:(?!(?:${STILL_IT}|about)\\s)[\\p{L}\\d][\\p{L}\\d'’-]*\\s+){0,2}`;

const rulesFor = (sorts: string) => ({
  /** Yours. When it says what it is one of, that is the first group. */
  favorite: new RegExp(`(?<!\\p{L})(?:${MINE}|${A_NEW}|${ALL_TIME})(\\s+${WHICH}(?:${sorts}))?(?:\\s+(?:ones?|things?))?${ENDS}`, "iu"),
  /** "Still", "that movie is easily": nothing yet but what it is said of. */
  opening: new RegExp(`^\\W*(?:(?:it|this|that|(?:it|that)['’]?s|is|was|has|been|will|be|remains|and|but|still|always|easily|probably|definitely|def|maybe|honestly|absolutely|truly|just|also|so|really|actually|such|yes|yep|(?:the|that|this) (?:${sorts}))\\s+)*$`, "iu"),
  sort: new RegExp(`(?<!\\p{L})(?:${sorts})(?!\\p{L})`, "iu"),
});
const RULES = { work: rulesFor(SORTS.work), dish: rulesFor(SORTS.dish), place: rulesFor(SORTS.place), any: rulesFor(Object.values(SORTS).join("|")) };
const NOT_ONE = /(?<!\p{L})(?:not|never|no longer|hardly|used to be|(?:would|could|should) (?:have been|be)|(?:is|was|are|were|wo|would|could)n['’]?t)\s+(?:(?:really|quite|exactly|even|necessarily|always|ever|still|be|been|entirely|actually)\s+)*$/iu;

export interface Favorite {
  /** Where it stands in the words, and where it ends. */
  at: number;
  end: number;
  /** Whether it says what it is one of: "my favorite game", and not only "my favorite". */
  ofSort: boolean;
  /** Whether nothing else is said before it: "That one is still my favorite." */
  opens: boolean;
}

/** Where some words call something a favorite of yours. `among` is what that is, when it is known: "my favorite diner" says nothing about a soup. */
export function favoriteIn(about: string, among?: Among): Favorite | null {
  const { favorite, opening, sort } = RULES[among ?? "any"];
  const found = favorite.exec(about);
  if (!found) return null;
  const before = about.slice(0, found.index);
  if (NOT_ONE.test(before)) return null;
  const opens = opening.test(before);
  return { at: found.index, end: found.index + found[0].length, ofSort: found[1] !== undefined || (opens && sort.test(before)), opens };
}

/** "At my favorite diner", "by my favorite author", "better than my favorite": about something else. */
const BESIDES = /(?<!\p{L})(?:at|in|on|from|with|w|by|for|to|near|about|of|than|like|past|into|over)\s+$/iu;
/** Whether some words about something call it a favorite of yours. */
export function isFavorite(about: string, among?: Among): boolean {
  const found = favoriteIn(about, among);
  return found !== null && !BESIDES.test(about.slice(0, found.at));
}
