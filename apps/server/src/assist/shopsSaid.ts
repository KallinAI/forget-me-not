import { AT_WORK_OF, hasCapitals } from "./calledAfter.ts";
import { GROCER, spelledRight, wellKnownIn } from "./wellKnown.ts";

/**
 * What a trip to the store comes to. "Aldi with Thea for lentils and raisins"
 * says what is in the bag and not what was on a plate, and "stopped by Home
 * Depot and Menards" says two places where a small model finds one or none. Nor
 * does it take the Canal Path for a place. Rules alone, no model.
 */

/** A dish where it stands: what is said before and after it in its sentence, and the sentence after that. */
interface Stand {
  before: string;
  its: string;
  after: string;
  next: string;
}

const MARKET = `(?:${GROCER}|(?:the\\s+|a\\s+)?(?:farmers?['’]?\\s+market|farm\\s?stand|grocery(?:\\s+(?:store|shop))?|groceries|supermarket|food co-?op|corner store))`;
const BOUGHT = "(?:got|bought|grabbed|picked\\s+(?:\\p{L}+\\s+){0,2}?up|picking up|stocked up on|found|scored|snagged|came (?:home|back|away) with|loaded up on)";
/** "Farmers market: leeks, plums", "Quick stop at Whole Foods for leeks and". */
const FROM_THE_LIST = new RegExp(`(?<![\\p{L}\\p{N}])${MARKET}(?![\\p{L}\\p{N}])(?:\\s+(?:run|trip|haul|stop|list))?(?:\\s+with\\s+[^.;:!?]+?)?\\s*(?::|\\s[-–—]\\s|\\s+for\\b|\\s+(?:and\\s+|n\\s+|then\\s+)?(?:to\\s+)?(?:get|buy|grab|pick up|${BOUGHT})\\b)[^.;!?]*$`, "iu");
/** "Got dumplings and tulips at Trader Joe's". */
const BOUGHT_BEFORE = new RegExp(`(?<!\\p{L})${BOUGHT}(?!\\p{L})[^.;!?]*$`, "iu");
const AT_THE_MARKET = new RegExp(`^[^.;!?]*?(?<!\\p{L})(?:at|from)\\s+${MARKET}(?![\\p{L}\\p{N}])`, "iu");
/** "For Thea and Omar", and not "for Nell and me" or "for Thea's birthday". */
const FOR_OTHERS = /^(?:\s+(?:and|&|n)\s+[\p{L}' ]+?)?\s+for\s+(?:(?:my|our|his|her|their)\s+(?:\p{Ll}+\s+)?(?:mom|mum|dad|parents|sister|brother|aunt|uncle|grandma|grandpa|cousins?|neighbou?rs?|roommates?|boss|coworkers?|teacher|friends?)|mom|mum|dad|grandma|grandpa|(?!(?:Breakfast|Brunch|Lunch|Dinner|Supper|Dessert|Christmas|Easter|Thanksgiving|Hanukkah|\p{L}+day)\b)\p{Lu}\p{L}+)(?!['’\p{L}])(?!\s*(?:,|and|&|n)\s[^.;!?]*\b(?:me|us|myself|I)\b)/u;
/** What nobody eats the way it comes out of a bag. */
const RAW =
  /(?<!\p{L})(?:leeks?|garlic|onions?|shallots?|scallions?|ginger|lemons?|limes?|eggs?|flour|yeast|sugar|butter|milk|cream|salt|spices?|(?:olive |vegetable |sesame )?oil|vinegar|(?:pasta |tomato )sauce|rice|lentils|(?:dried |dry |black |pinto |kidney )?beans|potato(?:es)?|carrots?|celery|spinach|kale|cabbage|zucchini|squash|broccoli|cauliflower|mushrooms?|(?:bell )?peppers?|herbs|basil|parsley|cilantro|dill|thyme|raisins|oats|broth|ground (?:beef|turkey|pork)|chicken (?:breasts?|thighs?)|ingredients|produce|vegetables|veggies)$/iu;
const BOUGHT_RAW = /(?<!\p{L})(?:bought|picked\s+(?:\p{L}+\s+){0,2}?up|stocked up on|(?:ran|run|running|were|are|am|was) out of|low on|(?:need(?:ed)?|forgot|get|buy)(?:\s+(?:more|some|to (?:get|buy|pick up)))?)(?!\p{L})[^.;!?]*$/iu;
/** What you walk out with in your hand: "a slice", "a hot dog". */
const READY =
  /(?<!\p{L})(?:a|an|one|two|another|half an?|my)\s+(?:\p{L}+\s+){0,2}?(?:hot\s?dogs?|corn\s?dogs?|slices?|pretzels?|sandwich(?:es)?|subs?|burgers?|burritos?|tacos?|wraps?|salads?|soup|bowls?|cookies?|muffins?|donuts?|doughnuts?|croissants?|bagels?|scones?|sundaes?|cones?|smoothies?|shakes?|milkshakes?|lattes?|mochas?|cappuccinos?|espressos?|americanos?|coffees?|teas?|sodas?|slush(?:ie|y)|churros?|popsicles?|ice cream)(?!\p{L})/iu;
/** Some of it was eaten all the same: "for lunch", "ate half of them in the car". */
const WAS_EATEN =
  /(?<!\p{L})(?:ate|eat|eaten|eating|devoured|inhaled|snack(?:ed|ing|s)?|tast(?:ed|ing|y)|delicious|yum(?:my)?|samples?|food court|for (?:breakfast|brunch|lunch|dinner|supper|dessert|(?:an? |the )?(?:\p{L}+ )?(?:snack|treat|picnic|road|ride home|drive home|walk home|train))|(?:had|finished|tried|shared|split|cooked|made|baked|grilled|fried|roasted|steamed|boiled) (?:it|them|some|one|two|half|both|all|most)|in the (?:car|parking lot)|on the (?:way|drive|walk|ride) (?:home|back)|(?:(?:was|were) )?gone (?:by|before|in))(?!\p{L})/iu;
/** The same in the sentence after it, where it is still about that. */
const THEN_EATEN = /^\W*(?:(?:i|we|and|then|so|of course|\p{Lu}\p{L}+(?: and i)?)\s+)*(?:already\s+)?(?:ate|had|made|cooked|baked|finished|tried|shared|split|fried|steamed)\s+(?:it|them|some|one|two|three|half|both|all|most)(?!\p{L})/iu;

/** Whether something to eat was only bought: "got dumplings and tulips at Trader Joe's". */
export function isOnlyBought({ before, its, after, next }: Stand): boolean {
  if (WAS_EATEN.test(`${before} ${after}`) || THEN_EATEN.test(next) || READY.test(`${before.slice(-30)}${its}`)) return false;
  if (FROM_THE_LIST.test(before) || (BOUGHT_BEFORE.test(before) && (AT_THE_MARKET.test(after) || FOR_OTHERS.test(after)))) return true;
  return RAW.test(its) && BOUGHT_RAW.test(before);
}

/** What somebody does who goes to a few stores one after the other. */
const GOING =
  /(?<!\p{L})(?:stop(?:ped|ping|s)?(?:\s+off)?\s+(?:by|at|in)|(?:went|go(?:ing)?|ran|run(?:ning)?|drove|walked|biked|headed|popped|made it|trips?|errands?)\s+(?:(?:over|out|back|up|down|around)\s+)?(?:to|into)|popped (?:in|by|into)|sw[iu]ng(?:ing)? by|hit(?:ting)?(?:\s+up)?|tried|checked|errands?\s*(?::|[-–—]|(?:at|today:)))\s+(?:both\s+)?(?:the\s+)?$/iu;
const NEXT_ONE = /^(?:\s*,\s*(?:(?:and|n|&)\s+)?|\s+(?:and|n)\s+|\s*(?:&|\+)\s*)(?:then\s+|also\s+)?(?:(?:to|by|at)\s+)?(?:the\s+)?$/iu;
/** "Returned the boots at Marshalls": whoever did that was there, and a small model may name no place at all. */
const DID_THERE =
  /(?:^|[.!?;,\n]\s*|(?<!\p{L})(?:i|we|and|then|also|just|finally)\s+)(?:(?:i|we|and|then|also|just|finally)\s+)*(?:return(?:ed|ing)|exchang(?:ed|ing)|bought|grabbed|picked\s+(?:\p{L}+\s+){0,3}?up|dropped\s+(?:\p{L}+\s+){0,3}?off|shopped)(?!\p{L})[^.;!?\n]*\sat\s+(?:the\s+)?$/iu;
/** "Went to Target and Aldi was closed". */
const DOES_SOMETHING = /^\s+(?:was|were|is|are|had|has|have|did|does|didn['’]?t|doesn['’]?t|closed|opened|closes|opens|called|sold|sells|came|told|sent|only)(?!\p{L})/iu;

/** Where people walk, ride and run, and what it is called: "the Canal Path". */
const A_PATH = /(?<=\s(?:the|on|along|down|up|around|across|over|to|through)\s+)(?:\p{Lu}[\p{L}'’.-]*\s+){1,3}(?:Trail|Path|Loop|Boardwalk|Riverwalk|Greenway|Towpath|Promenade|Pier|Bridge)(?![\p{L}'’-])(?!\s+(?:\p{Lu}|\d|run|race|relay|marathon)(?![\p{L}]*['’]))/gu;
const HOW_FAR = "(?:an?|another|my|our|the|one|two|three|four|five|six|seven|eight|nine|ten|\\d[\\d.,]*|first|second|third|last|long|short|easy|slow|quick|nice|cold|warm|windy|whole|little|about|almost|over|under|only|just|more|extra|morning|evening|afternoon|sunset|sunrise)";
/** "Biked around the Wexcombe Loop", "two miles on the Canal Path". Not "Omar walked the Canal Path". */
const WENT_ALONG = new RegExp(
  `(?:^|[.!?;:,\\n(]\\s*|(?<!\\p{L})(?:i|we|and|then|also|just|finally)\\s+)(?:(?:i|we|and|then|also|just|finally|\\p{L}+ly)\\s+)*` +
    `(?:(?:ran|walked|biked|rode|hiked|jogged|cycled|skated|skied|strolled|wandered|rowed|paddled|explored|crossed)|(?:(?:did|had|got in|went (?:for|on))\\s+)?(?:${HOW_FAR}\\s+){1,4}(?:run|walk|ride|hike|jog|stroll|skate|miles?|km|laps?))(?!\\p{L})` +
    "(?:[^.!?;\\n]{0,60}?\\s(?:on|along|down|up|around|across|over|to|through))?\\s+(?:the\\s+)?$",
  "iu",
);
/** "We walked the Canal Path last summer" and "we should walk the Canal Path" are of no walk that day. */
const NOT_THEN = /(?<!\p{L})(?:tomorrow|someday|used to|ago|back (?:then|when|in)|last (?:year|spring|summer|fall|autumn|winter|month)|want(?:ed)? to|should|would|could|never|plan(?:s|ning)?|sign(?:ed|ing) up|next (?:\p{L}+))(?!\p{L})/iu;

export interface Shop {
  name: string;
  start: number;
  end: number;
}

/** Shops that somebody went to one after the other, at least one of which most people know, and one by itself where it says what they did there. */
export function shopsVisited(told: string): Shop[] {
  const known = wellKnownIn(told)
    .filter(({ sort }) => sort !== "thing")
    .map(({ name, start, end }) => ({ name, start, end, isKnown: true }));
  const others = hasCapitals(told) ? [...told.matchAll(AT_WORK_OF)].map(({ 0: name, index }) => ({ name, start: index, end: index + name.length, isKnown: false })) : [];
  const all = [...known, ...others.filter((one) => !known.some(({ start, end }) => start < one.end && one.start < end))].sort((a, b) => a.start - b.start);
  const rows = all.flatMap((first, at) => {
    const before = told.slice(0, first.start);
    if (DID_THERE.test(before)) return [first];
    if (!GOING.test(before)) return [];
    const row = [first];
    for (const one of all.slice(at + 1)) {
      if (!NEXT_ONE.test(told.slice(row.at(-1)?.end, one.start))) break;
      row.push(one);
    }
    if (DOES_SOMETHING.test(told.slice(row.at(-1)?.end))) row.pop();
    return row.length > 1 && row.some(({ isKnown }) => isKnown) ? row : [];
  });
  return rows.map(({ name, start, end }) => ({ name: spelledRight(name) ?? name, start, end }));
}

/** Paths and trails that somebody was on, by the names they go by. */
export const pathsTaken = (told: string): Shop[] =>
  [...told.matchAll(A_PATH)]
    .map(({ 0: name, index }) => ({ name, start: index, end: index + name.length }))
    .filter(({ start, end }) => {
      const sentence = { from: Math.max(...[".", "!", "?", "\n"].map((sign) => told.lastIndexOf(sign, start - 1))) + 1, to: end + told.slice(end).search(/[.!?\n]|$/) };
      return WENT_ALONG.test(told.slice(sentence.from, start).trimStart()) && !NOT_THEN.test(told.slice(sentence.from, sentence.to));
    });
/** Where a note says that you were, in words that a small model reads past. */
export const placesSaid = (told: string): Shop[] => [...shopsVisited(told), ...pathsTaken(told)];
