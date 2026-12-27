/**
 * Shops, restaurants and brands that most people in America know, many of them
 * called after somebody: "Trader Joe's" is no Joe of yours. They are written the
 * way they write themselves, so that "chilis" and "Chili's" are one place.
 *
 * `^` marks what is an everyday word as well, and counts only with a capital:
 * "Target", and not "right on target". `~` marks what people are called too:
 * "yarn from Jo-Ann" is a shop, and "lunch with Jo-Ann" is not.
 */

/** Where what you bought is no meal yet. */
const GROCERS =
  "Trader Joe's, Whole Foods, Aldi, Lidl, Kroger, Safeway, Albertsons, Publix, Wegmans, Costco, Sam's Club, BJ's, Walmart, ^Target, H-E-B, Meijer, Jewel-Osco, Mariano's, Ralphs, Vons, ~Fred Meyer, Harris Teeter, Food Lion, Giant Eagle, ^Stop & Shop, ShopRite, Hy-Vee, Winn-Dixie, ^Sprouts, WinCo, King Soopers, Food 4 Less, Save A Lot, Piggly Wiggly, Price Chopper, ^Market Basket, Hannaford, Schnucks, H Mart, 99 Ranch, Mitsuwa, Patel Brothers, Raley's, Stater Bros, Zabar's, Smart & Final, Fresh Thyme, CVS, Walgreens, Rite Aid, Duane Reade, Dollar General, Dollar Tree, Family Dollar, Tesco, Sainsbury's, Asda, Waitrose, Morrisons, Marks & Spencer";

const SHOPS =
  "Macy's, Kohl's, Nordstrom, Nordstrom Rack, Bloomingdale's, Dillard's, JCPenney, Sears, Neiman Marcus, T.J. Maxx, Marshalls, HomeGoods, Old Navy, ^Gap, Banana Republic, J.Crew, H&M, Uniqlo, Men's Wearhouse, Brooks Brothers, ~Ann Taylor, ~Lane Bryant, Victoria's Secret, Bath & Body Works, Sephora, Ulta, ^Michaels, ~Jo-Ann, ~Joann, Jo-Ann Fabrics, Joann Fabrics, Hobby Lobby, Home Depot, Lowe's, Menards, ^True Value, Harbor Freight, IKEA, Crate & Barrel, Pottery Barn, West Elm, Williams Sonoma, World Market, Container Store, Bed Bath & Beyond, ^Best Buy, Apple Store, GameStop, Guitar Center, Barnes & Noble, Half Price Books, Office Depot, OfficeMax, ^Staples, Dick's Sporting Goods, REI, L.L. Bean, Lands' End, ~Eddie Bauer, Cabela's, Bass Pro Shops, Foot Locker, Famous Footwear, PetSmart, Petco, AutoZone, O'Reilly Auto Parts, Pep Boys, Jiffy Lube, Valvoline, Discount Tire, Goodwill, Salvation Army, Tiffany & Co., Kay Jewelers, Abercrombie & Fitch, Lululemon, ~Ethan Allen, Raymour & Flanigan, Sherwin-Williams, ~Benjamin Moore, LensCrafters, Warby Parker, Supercuts, Great Clips, Planet Fitness, LA Fitness, Orangetheory, Gold's Gym";

const RESTAURANTS =
  "McDonald's, Wendy's, Arby's, Hardee's, Carl's Jr., Popeyes, KFC, Chick-fil-A, Raising Cane's, Zaxby's, Bojangles, Jack in the Box, Culver's, Five Guys, Shake Shack, In-N-Out, Whataburger, Steak 'n Shake, Freddy's Frozen Custard, Portillo's, White Castle, Dairy Queen, Burger King, Taco Bell, Chipotle, Qdoba, Moe's Southwest Grill, Del Taco, Torchy's Tacos, Panera, Jimmy John's, Jersey Mike's, Potbelly, ^Subway, Firehouse Subs, Jason's Deli, McAlister's Deli, Schlotzsky's, Domino's, Papa John's, Papa Murphy's, Pizza Hut, Little Caesars, Marco's Pizza, Lou Malnati's, Giordano's, Gino's East, Chuck E. Cheese, Dave & Buster's, Applebee's, Chili's, TGI Fridays, Olive Garden, Red Lobster, Red Robin, Ruby Tuesday, Texas Roadhouse, Outback Steakhouse, Carrabba's, Maggiano's, Buca di Beppo, P.F. Chang's, Benihana, ~Bob Evans, Denny's, IHOP, Waffle House, Cracker Barrel, Friendly's, ~Johnny Rockets, Ruth's Chris, ~Ann Sather, Dave's Hot Chicken, Nando's, Famous Dave's, Dickey's Barbecue Pit, Shoney's, Luby's, Joe's Crab Shack, Bubba Gump, Max & Erma's, Auntie Anne's, Mrs. Fields, Cinnabon, Krispy Kreme, Dunkin', Dunkin' Donuts, Tim Hortons, Starbucks, Peet's, Caribou Coffee, Dutch Bros, Philz, Ben & Jerry's, Baskin-Robbins, Cold Stone, Jeni's, Rita's Italian Ice, Carvel, Graeter's, Andy's Frozen Custard, Einstein Bros, Bruegger's, Noah's Bagels, Russ & Daughters, Katz's Delicatessen, Harold's Chicken, Harold's Chicken Shack, Wawa, Sheetz, 7-Eleven, Buc-ee's, Sweetgreen, Noodles & Company, Panda Express, Wingstop, Buffalo Wild Wings, Cheesecake Factory, California Pizza Kitchen, Hard Rock Cafe, Randy's Donuts, Voodoo Doughnut, Joe's Stone Crab, Nathan's Famous, Primanti Bros, Geno's Steaks, Pat's King of Steaks, Zingerman's, Frank Pepe, Arthur Bryant's, Commander's Palace, Rao's, Ivar's, Grimaldi's, Mike's Pastry";

/** Things to eat, to drink, to wear or to have that are called after somebody. */
const THINGS =
  "Annie's mac, Uncle Ben's, Aunt Jemima, Betty Crocker, Duncan Hines, Sara Lee, Little Debbie, Chef Boyardee, Orville Redenbacher, Famous Amos, Oscar Mayer, Jimmy Dean, Bob's Red Mill, King Arthur flour, Newman's Own, Frank's RedHot, Tony Chachere's, Stacy's pita, ^Lay's, Reese's, Hershey's, Smucker's, Campbell's soup, Kellogg's, Russell Stover, Dr. Pepper, Dr. Martens, Doc Martens, Dr. Bronner's, Dr. Scholl's, Mrs. Meyer's, Mrs. Butterworth's, Burt's Bees, Tom's of Maine, Levi's, Ray-Ban, Ray-Bans, Vera Bradley, Kate Spade, Michael Kors, Tommy Hilfiger, Calvin Klein, Ralph Lauren, Steve Madden, Kenneth Cole, Mary Kay, Estée Lauder, Raggedy Ann, G.I. Joe, John Deere, Harley-Davidson, Black & Decker, Edward Jones, Charles Schwab, Morgan Stanley, Merrill Lynch, Wells Fargo, H&R Block, Fannie Mae, Freddie Mac, Johnson & Johnson, Angie's List, Tito's, Jack Daniel's, Jim Beam, Johnnie Walker, Captain Morgan, Jose Cuervo, Don Julio, Maker's Mark, Baileys, Hendrick's, Samuel Adams, Sam Adams, Mike's Hard, Arnold Palmer, Shirley Temple, Roy Rogers, Tom Collins, Harvey Wallbanger, Bloody Mary, Bloody Marys, Stella Artois, Earl Grey, Lady Grey, Evan Williams, Elijah Craig, Basil Hayden, General Tso, General Tso's, Caesar salad, Caesar dressing, Cobb salad, Eggs Benedict, Sloppy Joe, Sloppy Joes, Reuben sandwich, Monte Cristo, Bananas Foster, Beef Wellington, Fettuccine Alfredo, Chicken Alfredo, Alfredo sauce, Salisbury steak, Oysters Rockefeller, Granny Smith, Victoria sponge, Peach Melba, Graham cracker, Graham crackers, teddy bear, teddy bears, Achilles, Parkinson's, Alzheimer's, Crohn's, Hashimoto's, Hodgkin's, Bell's palsy, Murphy's law, Murphy bed, Ferris wheel, Oscars, Emmys, Tonys, Grammys";

export type Sort = "grocer" | "shop" | "restaurant" | "thing";
/** One of them where it stands in a text. */
export interface WellKnown {
  /** As they write it. */
  name: string;
  sort: Sort;
  /** Whether somebody could be called that. */
  isLikeSomebody: boolean;
  start: number;
  end: number;
}

/** The same for "Ben & Jerry's" and "ben n jerrys", and for "Jo-Ann" and "joann". */
const keyOf = (name: string) =>
  name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f'’.]/g, "")
    .toLowerCase()
    .replace(/\s*[&+]\s*|[\s-]+(?:and|n)[\s-]+/g, "+")
    .replace(/[\s-]+/g, "");

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
/** A word with whatever people leave out of it: "arbys", "marshall's", "dr pepper", "estee". */
const wordly = (word: string) =>
  escaped(word.replace(/(?<=\p{L}{3}[^s'’])s$/u, "'s"))
    .replace(/['’]/g, "['’]?")
    .replace(/\\\./g, "\\.?")
    .replace(/é/g, "[ée]");
/** A name as a pattern, with whatever people leave out or write otherwise: "ben n jerrys" for "Ben & Jerry's". */
export const asWrittenBy = (name: string): string =>
  name
    .trim()
    .split(/\s*&\s*/)
    .map((half) => half.split(/[\s-]+/).filter(Boolean).map(wordly).join("[\\s-]*"))
    .join("\\s*(?:&|\\+|(?<=\\s)(?:and|n)(?=\\s))\\s*");

const all = (
  [
    ["grocer", GROCERS],
    ["shop", SHOPS],
    ["restaurant", RESTAURANTS],
    ["thing", THINGS],
  ] as const
).flatMap(([sort, names]) => names.split(", ").map((one) => ({ sort, name: one.replace(/^[\^~]/, ""), isLikeSomebody: one.startsWith("~"), isEverydayWord: one.startsWith("^") })));
/** The one that is written just like that, and otherwise any that comes to the same: "Joann" and "Jo-Ann" are both right. */
const knownAs = (name: string) => {
  const its = all.filter((one) => keyOf(one.name) === keyOf(name));
  return its.find((one) => one.name.toLowerCase() === name.trim().toLowerCase()) ?? its[0];
};
/** The longest first, or "Dunkin' Donuts" is only Dunkin'. */
const sourceOf = (some: readonly { name: string }[]) => some.map(({ name }) => name).sort((a, b) => b.length - a.length).map(asWrittenBy).join("|");
const ANY = new RegExp(`(?<![\\p{L}\\p{N}])(?:${sourceOf(all)})(?![\\p{L}\\p{N}])`, "giu");

/** As a pattern: every shop with food in it that is no meal yet. */
export const GROCER = `(?:${sourceOf(all.filter(({ sort }) => sort === "grocer"))})`;

/** Every one of them in a text. */
export function wellKnownIn(text: string): WellKnown[] {
  return [...text.matchAll(ANY)].flatMap(({ 0: said, index }) => {
    const its = knownAs(said);
    if (!its || (its.isEverydayWord && !/^\p{Lu}/u.test(said))) return [];
    // "Marshalls" is the shop, and "Marshall's" is most often where Marshall lives.
    if (/['’]s$/u.test(said) && !/['’]/.test(its.name)) return [];
    return [{ name: its.name, sort: its.sort, isLikeSomebody: its.isLikeSomebody, start: index, end: index + said.length }];
  });
}

/** How a shop or a restaurant writes itself, when it is one that most people know. */
export function spelledRight(name: string): string | null {
  const its = knownAs(name);
  return its && its.sort !== "thing" ? its.name : null;
}
