import { wellKnownIn } from "./wellKnown.ts";

/**
 * What a dish or a drink goes by in the log, however much somebody had of it
 * and however bad it was: "a couple of dry scones" are Scones, and "three
 * mimosas" a Mimosa. Rules alone, no model. This comes last, because until then
 * a dish is looked for in the note by the words it has there.
 */

const COUNT = "(?:(?:an?\\s+)?(?:couple|few|dozen|half[- ]dozen)(?:\\s+of)?|half a dozen|several|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\\d{1,3})";
/** "Four rolls", "like six oysters". */
const HOW_MANY = new RegExp(`^(?:(?:about|like|maybe|another|at least|almost|over|only|just|some|the|my)\\s+)*${COUNT}\\s+(?:(?:more|too many|whole|big|small|little|tiny|huge)\\s+)*(\\S.*)$`, "iu");
/** Several of something, and not hummus, asparagus or Swiss. */
const IS_SEVERAL = /(?:[^su]|(?:ss|sh|ch|x|z)e)s$/iu;
/** "Seven layer dip", "three cheese enchiladas": what it is, and not how many there were. */
const IS_A_KIND = /^(?:spice|layer|grain|alarm|bean|berry|way|cheese|pepper|meat|onion|percent|star|hour|day|minute|inch|ounce|oz|piece|leches)s?(?!\p{L})/iu;
/** Taken off in front of its name. A dry martini and dry ribs are called that. */
const NOT_GREAT =
  /^(?:(?:soggy|greasy|stale|lukewarm|overcooked|undercooked|rubbery|bland|dry(?!\s+(?:martinis?|ribs?|rub|vermouth|cider|white|red|ros[eé]|riesling|aged|pot|fried|noodles?|ramen|sausages?|gin|champagne|cappuccino|soda|curry|ice)(?!\p{L})))\s+(?:and\s+)?)+(?=\p{L})/iu;

/** What people have one at a time. Nobody has a single dumpling. */
const ONE_AT_A_TIME = /(?<!\p{L})(pizza|calzone|(?:cheese|ham|veggie )?burger|sandwich|panini|sub|wrap|burrito|quesadilla|gyro|hot ?dog|corn ?dog|bagel|salad|bowl|steak|omelett?e?|sundae|milkshake)e?s$/iu;
const A_DRINK =
  /(?<!\p{L})(old[- ]fashioned|beer|coffee|latte|cappuccino|espresso|cortado|americano|macchiato|mocha|margarita|martini|mimosa|mojito|negroni|manhattan|cocktail|daiquiri|spritz|mule|white russian|ipa|lager|stout|ale|cider|tea|chai|(?:milk)?shake|smoothie|slushie|soda|coke|whiske?y|bourbon|seltzer|lemonade|(?:hot )?chocolate|cocoa|bloody mary|cosmo(?:politan)?|paloma|highball|gimlet|sour|toddy|juice)(?:e?s|['’]s)$/iu;

/** The name for the log of what a note says somebody ate or drank. */
export function asOnTheMenu(name: string, isDrink: boolean): string {
  let its = name.trim();
  // "Five Guys fries", also from somebody who writes no capitals.
  const isAShop = wellKnownIn(its).some(({ start }) => start === 0);
  const some = isAShop ? undefined : HOW_MANY.exec(its)?.[1];
  // A name begins with a capital: "Four Roses".
  const isCounted = some !== undefined && /^\p{Ll}/u.test(some) && IS_SEVERAL.test(some) && !IS_A_KIND.test(some);
  if (isCounted) its = some;
  its = its.replace(NOT_GREAT, "");
  if (isCounted) its = its.replace(ONE_AT_A_TIME, "$1");
  if (isDrink) its = its.replace(A_DRINK, "$1");
  return its.replace(/^\p{Ll}/u, (letter) => letter.toUpperCase());
}
