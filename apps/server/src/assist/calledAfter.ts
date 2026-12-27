import { type Named, namesOf } from "./fromPhotos.ts";
import { literally, norm, words } from "./match.ts";
import { asWrittenBy, type WellKnown, wellKnownIn } from "./wellKnown.ts";

/**
 * "Joe's Diner" is where you were and "a Shirley Temple" is what Bea drank, and
 * neither is anybody you know. A model that lists the people in a note has both
 * of them on its list. So a name counts only where it stands by itself, and not
 * as a part of what a shop, a street or a dish is called. "Omar's cabin" and
 * "Omar's" are his home, as long as nothing says that they are a restaurant.
 * Rules alone, no model.
 */

/** What there is that may be called after somebody. */
export interface Called {
  /** Where the entries of the note were, and what was eaten and drunk on them. */
  places?: readonly string[];
  dishes?: readonly string[];
  /** The places and the people in the log. */
  known?: readonly Named[];
  people?: readonly Named[];
}

/** Whether a note writes names in capitals at all. */
export const hasCapitals = (told: string): boolean => /(?<=[\p{L},]\s)\p{Lu}\p{Ll}/u.test(told);

/** What follows somebody's name when that is about something of theirs. */
export const OF_THEIRS =
  "(?:(?:new|old|first|last|big|little|whole|baby|birthday|wedding|\\d+(?:st|nd|rd|th))\\s+){0,2}(?:place|house|home|flat|apartment|room|office|yard|garage|couch|car|truck|bike|birthday|bday|wedding|shower|party|funeral|graduation|recital|show|game|gig|concert|class|office|desk|dog|cat|baby|bf|gf|kid|kids|hand|hands|voice|face|hair|laugh|recipe|cooking|soup|pie|cake|present|gift|text|call|email|letter|turn|idea|fault|sake|name|surgery|appointment|mom|mum|dad|parents|brother|sister|son|daughter|husband|wife|partner|boyfriend|girlfriend|cousin|nephew|niece|uncle|aunt|grandma|grandpa|friend|friends|family|roommate|boss|job)";

/** What a shop or a restaurant calls itself: "Joe's Diner", "Fenwick Hardware". */
const BUSINESS =
  "Diner|Grille?|Bakery|Bakehouse|Deli|Delicatessen|Caf[eé]|Coffee|Coffeehouse|Kitchen|Pizza|Pizzeria|Tacos|Taqueria|Burgers?|Barbecue|BBQ|Bar-B-Q(?:ue)?|Smokehouse|Steakhouse|Steaks|Chophouse|Seafood|Oysters|Shack|Chicken|Wings|Ribs|Hot Dogs|Subs|Sandwiches|Bagels|Donuts|Doughnuts|Ice Cream|Custard|Creamery|Sweets|Cand(?:y|ies)|Chocolates|Pies|Cookies|Cupcakes|Tavern|Pub|Taproom|Tap|Bar|Lounge|Saloon|Cantina|Trattoria|Ristorante|Osteria|Bistro|Brasserie|Restaurant|Eatery|Noodles|Ramen|Sushi|Pho|Curry|Club|Market|Mart|Grocery|Groceries|Foods|Produce|Orchards?|Nursery|Florist|Flowers|Hardware|Lumber|Tools|Tires?|Auto|Automotive|Motors|Garage|Towing|Muffler|Cycles|Bikes|Boats|Sporting Goods|Sports|Outfitters|Shoes|Boots|Clothing|Cleaners|Laundry|Laundromat|Tailors?|Tailoring|Alterations|Jewelers|Jewelry|Books|Bookstore|Bookshop|Comics|Records|Music|Toys|Hobbies|Games|Gifts|Crafts|Antiques|Furniture|Appliances|Electronics|Cameras|Pets|Pharmacy|Drugs|Drugstore|Opticians?|Salon|Barbershop|Barbers?|Nails|Spa|Gym|Fitness|Yoga|Studios?|Liquors?|Wines?|Spirits|Brewery|Brewing|Winery|Vineyards?|Distillery|Cellars|Plumbing|Electric|Heating|Roofing|Movers|Storage|Locksmiths?|Landscaping|Insurance|Realty|Hotel|Motel|Inn|Lodge|Resort|Campground|Playhouse|Theat(?:er|re)|Cinemas?|Arcade|Bowl|Lanes|Billiards|Store|Shop|Emporium|Company|Bros|Brothers";
/** And what is called after somebody by others. */
const BUILDING =
  "Library|Hospital|Clinic|University|College|School|Elementary|Academy|Institute|Conservatory|Museum|Gallery|Cent(?:er|re)|Airport|Stadium|Arena|Rink|Pool|Pavilion|Auditorium|Planetarium|Aquarium|Observatory|Zoo|Street|St|Avenue|Ave|Boulevard|Blvd|Road|Rd|Drive|Parkway|Pkwy|Highway|Hwy|Expressway|Freeway|Bridge|Tunnel|Towers?|Building|Plaza|Square|Mall|Cemetery|Chapel|Cathedral|Foundation|Awards?|Prize|Memorial|Festival|Fest|Trail|Preserve|Canyon|Peak|Marina";
/** Somebody may be called one of these: "Jiyoung Park". */
const LIKE_A_NAME = "Park|Fields?|House|Hall|Woods|Hills?|Lake|Beach|Bay|Court|Place|Point|Green|Church|Temple|Lane|Way|Gardens?|Commons|Heights|Village|Island|Farms?|Ranch|Barn|Mills?|Springs|Forest|Grove|Ridge|Valley|River|Creek|Falls|Pier|Landing|Harbor|Crossing|Station";
const AND_SONS = /^\s*(?:&|and)\s+(?:Sons?|Daughters?|Co|Company|Bros|Brothers|Sisters|Associates|Partners)(?!\p{L})/u;
/** "Famous Bakery" right after a name: words with a capital, one after the other. */
const GOES_ON = /^(?:[ \t]+(?:(?:of|the|de|&|and)[ \t]+)?\p{Lu}[\p{L}\p{N}'’.-]*)+/u;
const isOneOf = (kind: string) => new RegExp(`(?<![\\p{L}'’])(?:${kind})(?![\\p{L}])`, "u");
const IS_BUSINESS = isOneOf(`${BUSINESS}|${BUILDING}`);
/** "Hollis Locksmiths", "Abbott Library": a name in capitals that says by itself what it is. */
export const AT_WORK_OF = new RegExp(`(?<![\\p{L}'’])(?:(?!(?:The|At|To|From|And|Then|Went|Stopped|Hit|Errands)\\s)\\p{Lu}[\\p{L}'’&.-]*\\s+){1,3}(?:${BUSINESS}|${BUILDING})(?![\\p{L}])`, "gu");
const IS_PLACE = isOneOf(`${BUSINESS}|${BUILDING}|${LIKE_A_NAME}`);
/** "St. Patrick's Day". */
const A_DAY = /^\s+(?:Jr\.?\s+)?(?:Day|Eve)(?!\p{L}|\s+(?:Off|Out)\b)/u;
/** The same where nobody uses capitals, and then only what is hardly ever somebody's own. */
const IN_SMALL = {
  theirs: /^\s+(?:\p{L}+\s+)?(?:diner|grille?|bakery|deli|pizzeria|tavern|pub|steakhouse|taqueria|cantina|saloon|brewery|florist|pharmacy|hardware|tires|bbq|barber\s?shop|bookstore|restaurant)(?!\p{L})/u,
  plain: /^\s+(?:diner|grille?|bakery|deli|tavern|pub|brewery|library|hospital|elementary|high|university|college|museum|theat(?:er|re)|cent(?:er|re)|park|field|street|st|avenue|ave|road|rd|stadium|arena|airport|chapel|cathedral|hardware|pharmacy|& sons|and sons)(?!\p{L})/u,
};
/** "St. Casimir Hospital", "Mount Hollis". */
const OF_A_SAINT = /(?<!\p{L})(?:[Ss]t\.?|[Ss]aint|[Mm]ount|[Mm]t\.?|[Ff]ort|[Ff]t\.?|[Cc]amp)\s+$/u;
/** "Drinks at the Fenwick": nobody has a "the". */
const AT_THE = /\b(?:at|to|in|into|from|past|near|by|inside|outside|behind)\s+the\s+$/iu;
/** "Listened to the Quillfeather audiobook": there the "the" is the book's, and somebody wrote it. */
const A_WORK_OF_THEIRS =
  /^\s+(?:\p{L}+\s+)?(?:audio\s?books?|e-?books?|books?|cookbooks?|novels?|memoirs?|biograph(?:y|ies)|autobiograph(?:y|ies)|poems?|poetry|essays?|stor(?:y|ies)|albums?|records?|songs?|singles?|playlists?|covers?|versions?|remix(?:es)?|concerts?|gigs?|shows?|tour|sets?|musicals?|movies?|films?|biopics?|documentar(?:y|ies)|series|episodes?|podcasts?|interviews?|specials?|speech(?:es)?|talks?|lectures?|exhibits?|exhibitions?|paintings?|portraits?|photos?|prints?|recipes?)(?!\p{L})/iu;
/** "Sledding at Thibault Field", and not "ran into Jiyoung Park". */
const WENT_THERE = /\b(?:at|in|through|around|across|inside|outside|(?:went|walk(?:ed)?|ran|biked|drove|hiked|rode|rowed|back|over|trip|way)\s+(?:(?:over|up|down|out|back|all the way)\s+)?to|(?:watch(?:ed|ing)|saw|view|photos?|pictures?|home|back|walked|drove|ran|biked)(?:\s+[^\s.;!?]+){0,4}\s+from)\s+(?:the\s+)?$/iu;
const WITH = /\bwith\s+(?:[\p{L}'’]+(?:\s\p{Lu}[\p{L}'’]+)?,?\s+(?:(?:and|&)\s+)?){0,3}$/iu;

/** What comes next when the name of a shop is over, or what people get there: "Wendy's for lunch", "Wendy's fries". "Wendy's kayak" is hers. */
const IS_OVER =
  /^(?:\s*(?:$|[^\p{L}\p{N}\s])|\s+(?:a|about|after|again|all|along|also|an|and|around|as|at|because|before|between|but|by|during|earlier|finally|first|for|from|gave|had|has|he|i|in|instead|is|it|just|last|n|next|nor|now|on|or|our|over|she|since|so|that|the|then|there|they|this|to|today|together|tonight|too|until|w|was|we|were|when|where|which|while|with|yesterday|yet|\p{L}+day|drive-?thr(?:u|ough)|chili|fries|burgers?|nuggets|sandwich(?:es)?|coupons?|line|parking lot|receipt|sale|gift cards?|bag|run|trip|jeans|jacket|shirt|shorts|cocktails?|vodka)(?!\p{L}))/iu;
/** Whoever has a drink called after them is somebody all the same: "a film about Arnold Palmer". */
const OF_FAME = /\b(?:movies?|films?|documentar(?:y|ies)|biograph(?:y|ies)|memoirs?|books?|songs?|sang|sings?|singer|golf(?:er|ed)?|play(?:ed|s|ing)|actor|actress|starr(?:ed|ing)|stars? in|statue|museum|grave|born|died|quote|speech|interview|poster)\b/iu;
/** "Bob Evans for breakfast", "Bob Evans was packed". */
const LIKE_A_SHOP = { before: /\b(?:at|to|from|by|in|into|near|past|of|hit|tried)\s+(?:the\s+)?$/iu, isFirst: /(?:^|[.!?;:\n]["”'’)]*\s*)$/u, after: /^\s+(?:for|with|at|on|after|before|again|run|trip|(?:was|is)\s+(?:packed|closed|busy|full|empty|slow|crowded|open|a zoo))(?!\p{L})/iu };

interface Stand {
  start: number;
  end: number;
  before: string;
  /** What follows the name, without the s that says whose something is. */
  after: string;
  isWhose: boolean;
}
const standsOf = (name: string, told: string): Stand[] =>
  [...told.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${name.trim().split(/\s+/).map(literally).join("\\s+")}(['’]s|['’](?!\\p{L})|s)?(?![\\p{L}\\p{N}])`, "giu"))].map(({ 0: said, 1: whose, index }) => ({
    start: index,
    end: index + said.length,
    before: told.slice(0, index),
    after: told.slice(index + said.length),
    isWhose: whose !== undefined,
  }));

/** Whether a name that a person could have stands there like a place. `after` is what follows all of it. */
const isLikeAShop = (before: string, after: string) =>
  (LIKE_A_SHOP.before.test(before) || (LIKE_A_SHOP.isFirst.test(before) && LIKE_A_SHOP.after.test(after))) && !WITH.test(before);

type Span = Pick<Stand, "start" | "end">;
const isIn = (inner: Span, outer: Span) => outer.start <= inner.start && inner.end <= outer.end;
/** Whether what is before it is another shop: "Ulta and Jo-Ann". */
const isNextInRow = (told: string, { start }: Span, others: readonly Span[]) => others.some(({ end }) => end < start && /^(?:,|\s*(?:,?\s*(?:and|&|n)))\s+(?:then\s+)?$/iu.test(told.slice(end, start)));

/** Whether one that everybody knows is what a name stands for there. */
function isTheShop(stand: Stand, told: string, shop: WellKnown, all: readonly WellKnown[], isMine: boolean): boolean {
  if (!isIn(stand, shop)) return false;
  const isRow = isNextInRow(told, shop, all.filter(({ sort }) => sort !== "thing"));
  if (shop.isLikeSomebody) return !isMine && (isRow || isLikeAShop(stand.before, told.slice(shop.end)));
  const isAllOfIt = shop.start === stand.start && shop.end === stand.end;
  if (!isAllOfIt) return true;
  if (isMine || (shop.sort === "thing" && !stand.isWhose && OF_FAME.test(told))) return false;
  // "Wendy's party", and "Omar and Wendy's", which is where the two of them live.
  return !stand.isWhose || (IS_OVER.test(stand.after) && (isRow || !/(?<!\p{L})\p{Lu}[\p{L}'’]*\s+(?:and|&|n)\s+$/u.test(stand.before)));
}

/** Whether what follows a name makes a shop, a street or a building of it. */
function isPartOfPlace({ before, after, isWhose }: Stand, isSmall: boolean): boolean {
  if (OF_A_SAINT.test(before) || AND_SONS.test(after) || A_DAY.test(after)) return true;
  if (isSmall) return (isWhose ? IN_SMALL.theirs : IN_SMALL.plain).test(after);
  const [next = ""] = GOES_ON.exec(after) ?? [];
  return (!isWhose && AT_THE.test(before) && !A_WORK_OF_THEIRS.test(after)) || (!/^\s+(?:and|&)\s/.test(next) && (isWhose ? IS_BUSINESS : IS_PLACE).test(next));
}

/** Whether a name is itself a building's or a street's: "Abbott Library", and "Thibault Field" where you went sledding. */
function isPlaceItself(name: string, stands: readonly Stand[]): boolean {
  const last = name.trim().split(/\s+/).slice(1).at(-1) ?? "";
  return new RegExp(`^(?:${BUILDING})$`, "u").test(last) || /^(?:St\.?|Saint|Mount|Mt\.?|Fort)\s/iu.test(name.trim()) || (new RegExp(`^(?:${LIKE_A_NAME})$`, "u").test(last) && stands.every(({ before }) => WENT_THERE.test(before)));
}

/** "Hollis Locksmiths", where a model puts an apostrophe into what the sign over the door has without one. */
export function asSignSays(place: string, told: string): string {
  const without = place.trim().replace(/['’]s$/u, "s");
  const [there] = new RegExp(`(?<![\\p{L}\\p{N}])${without.split(/\s+/).map(literally).join("\\s+")}(?![\\p{L}\\p{N}'’])`, "u").exec(told) ?? [];
  return without !== place.trim() && there && IS_BUSINESS.test(without) ? there : place;
}

/** Words that go before a name without making another one of it: "Big Omar's" is where Omar lives. */
const EPITHET = /^(?:aunt|auntie|uncle|cousin|big|little|old|young|poor|dear|grandma|grandpa|granny|mr|mrs|ms|miss|dr)$/;
const without = (all: readonly string[], some: readonly string[]) => all.filter((word) => !some.includes(word));

/** Whether a name is part of what a place is called that the entry or the log has. */
function isOfPlace(name: string, place: string, stand: Stand, told: string, { isKnown, isMine }: { isKnown: boolean; isMine: boolean }): boolean {
  const its = words(name);
  if (its.length === 0 || !its.every((word) => words(place).includes(word))) return false;
  const more = without(words(place), its).filter((word) => !EPITHET.test(word));
  const isIts = [...told.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])(?:${asWrittenBy(place)})(?![\\p{L}\\p{N}])`, "giu"))].some(({ 0: said, index }) => isIn(stand, { start: index, end: index + said.length }));
  if (more.length === 0) return isIts && !isMine && (stand.isWhose ? isKnown && IS_OVER.test(stand.after) : isLikeAShop(stand.before, stand.after));
  const isBusiness = isOneOf(`(?:${BUSINESS}|${BUILDING})`).test(place) || !new RegExp(`${literally(its.at(-1) ?? "")}['’]?s\\s`, "iu").test(place);
  // "Burgers at Joe's again", which the entry or the log knows as Joe's Diner.
  if (!isIts) return isBusiness && stand.isWhose && !isMine && IS_OVER.test(stand.after) && LIKE_A_SHOP.before.test(stand.before) && words(place)[0] === its[0];
  return isBusiness;
}

/**
 * Whether nobody goes by a name in a note, because each time it stands there it
 * is a part of what something else is called: a shop, a street, a drink. Whoever
 * the log knows by it wins where it could be either.
 */
export function isCalledAfter(name: string, told: string, { places = [], dishes = [], known = [], people = [] }: Called): boolean {
  const stands = standsOf(name, told);
  if (stands.length === 0) return false;
  const its = words(name);
  const isMine = people.some((person) => namesOf(person).some((other) => norm(other) === norm(name) || (its.length === 1 && words(other)[0] === its[0])));
  if (!isMine && (isPlaceItself(name, stands) || dishes.some((dish) => norm(dish) === norm(name)))) return true;
  const [shops, isSmall] = [wellKnownIn(told), !hasCapitals(told)];
  const all = [...places.map((place) => ({ place, isKnown: false })), ...known.flatMap(namesOf).map((place) => ({ place, isKnown: true }))];
  return stands.every(
    (stand) => shops.some((shop) => isTheShop(stand, told, shop, shops, isMine)) || isPartOfPlace(stand, isSmall) || all.some(({ place, isKnown }) => isOfPlace(name, place, stand, told, { isKnown, isMine })),
  );
}

/** Whether somebody in the log may be whoever a home is called after: "Big Omar" is Omar, and "Trader Joe" is nobody's Joe. */
export function mayBeTheir(owner: string, people: readonly Named[]): boolean {
  const its = words(owner).filter((word, at, all) => all.length === 1 || !EPITHET.test(word));
  return people.some((person) => namesOf(person).some((other) => its.length > 0 && (its.every((word) => words(other).includes(word)) || (words(other).length > 0 && words(other).every((word, at) => its[at] === word)))));
}
