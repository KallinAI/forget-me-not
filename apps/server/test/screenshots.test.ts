import { describe, expect, it } from "vitest";
import { type Shot, type Told, whichShots } from "../src/assist/screenshots.ts";

/** Which screenshots of a day belong to which entry. Made-up days, each with what is right written down first. */

const hourOf = (at: string) => Number(at.slice(0, 2)) + Number(at.slice(3)) / 60;
interface On extends Pick<Partial<Told>, "its" | "notIts"> {
  who?: string[];
  place?: string;
  town?: string;
  dish?: string;
  work?: string;
}
/** What was told, at a time of that day or on another one, with who and what is on the entry. */
const told = (at: string | null, words: string, { who = [], its, notIts, ...what }: On = {}): Told => ({
  notes: [{ words, hour: at === null ? null : hourOf(at) }],
  people: who.map((name) => [name]),
  things: (["place", "town", "dish", "work"] as const).flatMap((sort) => (what[sort] ? [{ names: [what[sort]], sort }] : [])),
  its,
  notIts,
});
const shot = (at: string, ...lines: string[]): Shot => ({ hour: hourOf(at), lines });
/** One of an app that the name of the file gives away. */
const of = (app: string, at: string, ...lines: string[]): Shot => ({ ...shot(at, ...lines), app });
const NOTHING = { its: [], ask: [] };
const goesOn = (...its: number[]) => ({ its, ask: [] });
const isAsked = (...ask: number[]) => ({ its: [], ask });

describe("a screenshot goes on an entry", () => {
  it("when it is a chat with somebody in it, about what it tells", () => {
    const tent = told("17:45", "Omar is lending us his tent for the lake, the big orange one.", { who: ["Omar Haddad"] });
    expect(whichShots([tent], [shot("17:10", "5:10", "Omar", "Hey do you guys still need a tent", "Yes!! The orange one?", "It's yours, come by whenever")])).toEqual([goesOn(0)]);
    // What everybody does on any day is enough next to a name, and it need not be right before.
    const lunch = told("21:30", "Lunch with Theo. He is moving to Denver in March!", { who: ["Theo"] });
    expect(whichShots([lunch], [shot("10:40", "Theo", "Lunch today?", "12:30, the usual?", "Delivered")])).toEqual([goesOn(0)]);
    // Taken after it was written.
    expect(whichShots([tent], [shot("20:05", "Omar Haddad", "Left the tent on the porch for you")])).toEqual([goesOn(0)]);
  });

  it("when both say the same, whoever is in it", () => {
    const soup = told("20:15", "Made the lemon orzo soup I found, needs more dill next time.");
    expect(whichShots([soup], [shot("12:15", "Lemon Orzo Soup", "Prep 10 min · Cook 25 min", "2 carrots, diced", "1 cup orzo", "Fresh dill, to serve")])).toEqual([goesOn(0)]);
    const heater = told("15:00", "Got a quote from the plumber, 640 for the water heater. Ouch.");
    expect(whichShots([heater], [shot("16:20", "Inbox", "Water heater replacement", "Estimate total $640.00")])).toEqual([goesOn(0)]);
  });

  it("when it is about the very place or title", () => {
    const duck = told("22:10", "Dinner at Blue Door Kitchen with Priya, the duck was perfect", { who: ["Priya"], place: "Blue Door Kitchen" });
    expect(whichShots([duck], [shot("11:02", "Blue Door", "Kitchen", "Your table is booked", "Party of 2 · 7:30 PM")])).toEqual([goesOn(0)]);
    // A name of one word says less, and enough with something else, or shortly before.
    expect(whichShots([told("10:20", "Bistrova is worth the line", { place: "Bistrova" })], [shot("09:40", "Bistrova", "Directions")])).toEqual([goesOn(0)]);
    const bakery = told("10:20", "Bistrova for breakfast, the croissant was unreal", { place: "Bistrova" });
    expect(whichShots([bakery], [shot("08:50", "Bistrova", "Open · Closes 3 PM", "Almond croissant $5")])).toEqual([goesOn(0)]);
  });

  it("when the page is about that place or title, and called after it", () => {
    const wiki = told("22:30", "Two hours of Station Eleven, and Ivo behind a cushion for both.", { who: ["Ivo"], work: "Station Eleven" });
    for (const line of ["Station Eleven Wiki", "Station Eleven Episode Guide"]) expect(whichShots([wiki], [shot("19:10", line, "Contents")]), line).toEqual([goesOn(0)]);
    const drinks = told("23:30", "One round at the Violet Hour, then the last ferry.", { place: "The Violet Hour" });
    expect(whichShots([drinks], [shot("18:10", "The Violet Hour Menu", "Gin, lime, honey 17")])).toEqual([goesOn(0)]);
  });

  it("when you agreed on something with somebody, and then told of them", () => {
    const puzzle = told("22:40", "Noor came over and we finished the puzzle at last.", { who: ["Noor Aziz"] });
    expect(whichShots([puzzle], [shot("15:10", "3:10", "Noor", "still ok for 7?", "yes, bring snacks", "Message")])).toEqual([goesOn(0)]);
    expect(whichShots([puzzle], [shot("09:30", "Noor", "u free tonight?", "yep")])).toEqual([goesOn(0)]);
    // For another day, for later than it was told, or before: that is something else.
    expect(whichShots([puzzle], [shot("15:10", "Noor", "Can you do Sunday at 7?")])).toEqual([NOTHING]);
    expect(whichShots([told("17:00", "Noor came over.", { who: ["Noor"] })], [shot("11:10", "Noor", "dinner is at 19:30", "ok")])).toEqual([NOTHING]);
    // However it is written.
    for (const line of ["730?", "at 730 then", "7.30 at yours", "8 at mine then", "ok 8 works", "omw!!", "almost there, 5 min", "two minutes away", "can you bring the good lamp", "should i bring cider?"]) expect(whichShots([puzzle], [shot("18:50", "Noor", line)]), line).toEqual([goesOn(0)]);
    // In a narrow bubble, the hour is on the next line.
    expect(whichShots([puzzle], [shot("15:10", "Noor", "we could start at", "7:15", "3:08 PM")])).toEqual([goesOn(0)]);
    // When a message was sent is no time they agreed on.
    expect(whichShots([puzzle], [shot("12:05", "Noor", "Did you see my scarf", "Today 9:41 PM", "no?? 21:42 //")])).toEqual([NOTHING]);
  });

  it("when both tell it in the same words", () => {
    const keys = told("12:20", "Locked myself out twice before noon. A record.");
    expect(whichShots([keys], [shot("11:50", "Reza", "you what", "locked myself out", "TWICE")])).toEqual([goesOn(0)]);
  });

  it("when it cost the same", () => {
    const tires = told("16:45", "New tyres. $612, ouch.");
    expect(whichShots([tires], [shot("16:05", "Harbor Bank", "Card ending 3391", "Purchase of $612.40")])).toEqual([goesOn(0)]);
    expect(whichShots([tires], [shot("16:05", "Harbor Bank", "Card ending 3391", "Purchase of $61.20")])).toEqual([NOTHING]);
  });

  it("however badly it was read", () => {
    const olmo = told("21:30", "Casa Olmo was packed", { place: "Casa Olmo" });
    for (const line of ["Casa 0lmo", "CasaOlmo", "CASA OLMO - Main St"]) expect(whichShots([olmo], [shot("18:00", line, "Table for you")]), line).toEqual([goesOn(0)]);
    const gnocchi = told("20:30", "Brown butter gnocchi for two", { dish: "brown butter gnocchi" });
    expect(whichShots([gnocchi], [shot("17:00", "Potato gnocchi in brown butter", "Serves 2")])).toEqual([goesOn(0)]);
  });

  it("when it is the run, the ride or the match it tells of", () => {
    const run = told("10:15", "10k along the canal, the last hill nearly killed me");
    const watch = ["Morning Run", "10.02 km", "Pace 5:41 /km", "Elev Gain 88 m"];
    expect(whichShots([run], [shot("10:02", ...watch)])).toEqual([goesOn(0)]);
    // Something else that day is not what it is of.
    expect(whichShots([told("10:15", "Swam forty lengths, the last ten nearly killed me")], [shot("08:02", ...watch)])).toEqual([NOTHING]);
    // By how far it was, or how fast, where nothing says what it was.
    const loop = told("10:15", "10 with Thea along the canal, 5:41 on average, and nobody died.", { who: ["Thea"] });
    expect(whichShots([loop], [shot("10:02", ...watch)])).toEqual([goesOn(0)]);
    const match = told("18:30", "We won 4-2 and the whole street was singing.");
    expect(whichShots([match], [shot("17:02", "5:02", "FT", "Rovers", "4", "Athletic", "2", "Line-ups")])).toEqual([goesOn(0)]);
    expect(whichShots([match], [shot("17:02", "5:02", "FT", "Rovers", "3", "Athletic", "1", "Line-ups")])).toEqual([NOTHING]);
    expect(whichShots([match], [shot("17:02", "5:02", "FINAL", "St. Olaf Rovers 4", "Athletic 2", "Box score")])).toEqual([goesOn(0)]);
    expect(whichShots([match], [shot("17:02", "5:02", "FINAL", "St. Olaf Rovers 4", "Athletic 3", "Box score")])).toEqual([NOTHING]);
  });

  it("when it is the recipe of what was made", () => {
    const recipe = shot("17:05", "Peanut noodles", "Serves 2", "2 tbsp peanut butter", "1 lime");
    expect(whichShots([told("20:30", "Made noodles, far too spicy, ate them anyway", { dish: "noodles" })], [recipe])).toEqual([goesOn(0)]);
    // They went out for them.
    expect(whichShots([told("22:30", "Noodles at the place with the red stools", { dish: "noodles" })], [recipe])[0]?.its).toEqual([]);
  });

  it("when the name of the file says that it is a chat", () => {
    // Nothing on it says so: the box to write in is behind the keyboard.
    const paint = told("20:00", "Reza brought the paint and we did the whole hall.", { who: ["Reza Karimi"] });
    const lines = ["Flat 3", "Ola", "who has the ladder", "Reza", "me. and the paint, I'll be there at 6"];
    expect(whichShots([paint], [of("Messages", "09:00", ...lines)])).toEqual([goesOn(0)]);
    expect(whichShots([paint], [of("Chrome", "09:00", ...lines)])).toEqual([isAsked(0)]);
  });

  it("when somebody writes to you, and the first thing they write has a comma in it", () => {
    // Those are no two people: "Good, thanks".
    const plums = told("17:10", "Took half of the plums down to Orla. She turned every one of them over.", { who: ["Orla Brandt"] });
    expect(whichShots([plums], [shot("18:05", "Orla Brandt", "Good plums, a bit hard. Thursday you come, we make jam", "I'll be there!!", "Text message")])).toEqual([goesOn(0)]);
    const hull = told("17:10", "Ravi and Lena scraped the whole hull while I made tea.", { who: ["Ravi", "Lena"] });
    expect(whichShots([hull], [shot("09:05", "Boat people", "Ravi, Lena, You", "who has a scraper", "Lena", "me. two")])[0]?.its).toEqual([]);
  });

  it("when the number has no name, and they say who they are", () => {
    const crate = told("17:45", "Left the crate with Barnaby next door, who has a goose.", { who: ["Barnaby"] });
    expect(whichShots([crate], [shot("17:58", "5:58", "+44 7700 900742", "Hello, it's Barnaby. They have come for the crate", "Thank you so much!", "Add to contacts", "Block")])).toEqual([goesOn(0)]);
  });

  it("when a date is only what somebody is saved under, or in the phone's own line", () => {
    const kayak = told("14:30", "Orla takes the kayak after all, and she pays in plums.", { who: ["Orla Brandt"] });
    expect(whichShots([kayak], [shot("14:05", "Orla B 12 Sept", "Is the kayak still yours??", "It is!", "Message")], "2026-12-21")).toEqual([goesOn(0)]);
    // Here it says when they wrote.
    expect(whichShots([kayak], [shot("14:05", "Orla B", "12 Sept", "Is the kayak still yours??", "It is!", "Message")], "2026-12-21")[0]?.its).toEqual([]);
    const pier = told("17:20", "Chowder at the Pier House with Ivo.", { who: ["Ivo"], place: "The Pier House" });
    expect(whichShots([pier], [shot("10:31", "10:31 am Mon 21 Dec", "Pier House: your table", "Sunday 10 January, 12.30pm", "Table for 9")], "2026-12-21")).toEqual([NOTHING]);
    expect(whichShots([pier], [shot("10:31", "10:31 am Mon 21 Dec", "Pier House: your table", "Monday 21 December, 12.30pm", "Table for 2")], "2026-12-21")).toEqual([goesOn(0)]);
  });

  it("when both have the same number, however it is written", () => {
    const melon = told("15:45", "Our melon went on the scale at last. 8.4 kilos!");
    for (const line of ["8.4!!", "the display says 8.37 kg", "8.40 kg"]) expect(whichShots([melon], [shot("16:02", "Greta", line, "that's a toddler", "Delivered")]), line).toEqual([goesOn(0)]);
    expect(whichShots([melon], [shot("16:02", "Greta", "8.5!!", "that's a toddler", "Delivered")])).toEqual([NOTHING]);
    // To the hundredth, and with a name beside it.
    const race = told("12:30", "Nell did her fifty in 38.9 today!", { who: ["Nell Brandt"] });
    expect(whichShots([race], [shot("10:51", "Winter Games", "Heat 3 of 5", "1 Holm, Elin 37.40", "2 Brandt, Nell 38.91", "Official")])).toEqual([goesOn(0)]);
    // How many stars something has is no such number, and neither is when it was.
    const loop = told("15:45", "4.7 miles before anybody was up.");
    expect(whichShots([loop], [shot("15:50", "Corner Bakery", "4.7 (1,204)", "Open until 4.30")])).toEqual([NOTHING]);
    // A sum with its currency in one, and without it in the other.
    const mast = told("17:05", "The yard says it is the mast step. 410 bucks.");
    for (const line of ["parts and an afternoon, comes to 410 all in", "410,00", "$410"]) expect(whichShots([mast], [shot("16:51", "Boat Yard", line, "Text message")]), line).toEqual([goesOn(0)]);
    expect(whichShots([mast], [shot("16:51", "Boat Yard", "see you at 4:10", "Text message")])).toEqual([NOTHING]);
  });

  it("when one of them writes a number in words", () => {
    const jars = told("21:30", "Twenty six jars of plum jam, and one that never closed.");
    expect(whichShots([jars], [shot("20:55", "Klara", "26 jars?!", "send help", "Delivered")])).toEqual([goesOn(0)]);
    // By itself it is worth a question.
    expect(whichShots([jars], [shot("20:55", "Klara", "26??", "send help", "Delivered")])).toEqual([isAsked(0)]);
    const goat = told("18:15", "The goat is nine years old and has four teeth, and we love him.");
    expect(whichShots([goat], [shot("17:30", "Hilltop Goats", "Senior male, 9 years", "4 teeth and no enemies")])).toEqual([goesOn(0)]);
  });

  it("when you had just been together", () => {
    const skates = told("11:50", "Skating with Thea, both of us on our backs by the end.", { who: ["Thea"] });
    for (const line of ["thanks for this morning!!", "did you make it home ok?", "so good to see you", "thank you for suffering with me", "sorry for all the screaming today"]) expect(whichShots([skates], [shot("13:20", "Thea", line, "Delivered")]), line).toEqual([goesOn(0)]);
    // In a narrow bubble, that goes on in the next line.
    expect(whichShots([skates], [shot("13:20", "Thea", "sorry about pulling you over this", "morning 1:18 PM", "Delivered")])).toEqual([goesOn(0)]);
    // For what you told her, and for what you may do some day.
    for (const line of ["thanks for sharing with me", "sorry for the wait"]) expect(whichShots([skates], [shot("13:20", "Thea", line, "Delivered")]), line).toEqual([NOTHING]);
    // An umbrella may have been there for weeks. Right after, it has not.
    const umbrella = ["Thea", "You forgot your umbrella", "Delivered"];
    expect(whichShots([skates], [shot("12:20", ...umbrella)])).toEqual([goesOn(0)]);
    expect(whichShots([skates], [shot("17:20", ...umbrella)])).toEqual([isAsked(0)]);
  });

  it("when both speak of the same other day", () => {
    const monday = "2026-12-21";
    const lock = told("10:20", "Rang the locksmith about the shed. Someone comes on thursday.");
    const mail = (...lines: string[]) => [shot("10:16", "Shed door", "Hollis Locksmiths", "to me", ...lines)];
    expect(whichShots([lock], mail("We will be there on Thursday 24 December, between 8 and 12."), monday)).toEqual([goesOn(0)]);
    expect(whichShots([lock], mail("We will be there on Thursday 7 January, between 8 and 12."), monday)).toEqual([isAsked(0)]);
    // However the note says it.
    const days = [["tomorrow", "22 December"], ["next wednesday", "Wed 30 Dec"], ["on sat", "December 26th"], ["on the 28th", "Mon, Dec 28"], ["on the 5th", "January 5"], ["on Valentine's Day", "Sun, Feb 14"], ["at Easter", "28 March"]] as const;
    for (const [said, when] of days) expect(whichShots([told("10:20", `The puppet hour is ${said}.`)], [shot("09:50", "Puppet hour", when, "Admit two")], monday), said).toEqual([goesOn(0)]);
    for (const [said, when] of [["last saturday", "19 December"], ["yesterday", "Sunday, Dec 20"]] as const) expect(whichShots([told("10:20", `The ferry ${said} never came.`)], [shot("09:50", "Ferry", when, "Not running")], monday), said).toEqual([goesOn(0)]);
    // By when to buy one is another matter, and so is what nobody means by "sat" and "sun".
    expect(whichShots([told("10:20", "The puppet hour is on the 5th.")], [shot("09:50", "Puppet hour", "January 19", "Book by January 5")], monday)).toEqual([isAsked(0)]);
    expect(whichShots([told("10:20", "We sat in the sun and nobody said puppet once.")], [shot("09:50", "Puppet hour", "Sat, Dec 26", "Admit two")], monday)).toEqual([NOTHING]);
    // In a chat the day of the week is enough.
    const kiln = told("18:10", "I may have the kiln on thursday, says Nadine.", { who: ["Nadine"] });
    expect(whichShots([kiln], [shot("17:50", "Nadine", "thurs at 9?", "yes!!", "Message")], monday)).toEqual([goesOn(0)]);
    expect(whichShots([kiln], [shot("17:50", "Nadine", "fri at 9?", "yes!!", "Message")], monday)).toEqual([NOTHING]);
  });

  it("when it is with somebody under a name they made up", () => {
    const kiln = told("22:10", "Opened the kiln with Renske, and nothing had cracked.", { who: ["Renske Brandt"] });
    for (const name of ["renskebrt", "renske.brandt", "@renske_b"]) expect(whichShots([kiln], [shot("18:20", name, "be there at 8", "Message...")]), name).toEqual([goesOn(0)]);
    // That is somebody else.
    expect(whichShots([kiln], [shot("18:20", "renskemarie", "be there at 8", "Message...")])).toEqual([NOTHING]);
  });

  it("when somebody on it sent it to you", () => {
    const supper = told("22:40", "Supper at Bettina's, and her dog ate a candle.", { who: ["Bettina Voss"] });
    const rest = ["Tonight, 7:00 PM", "Reserved for two", "Yes", "No"];
    expect(whichShots([supper], [shot("11:05", "Bettina Voss invited you", ...rest)])).toEqual([goesOn(0)]);
    // A diner may be called that, too.
    expect(whichShots([supper], [shot("11:05", "Bettina's Diner", ...rest)])).toEqual([isAsked(0)]);
  });

  it("when somebody is named in it without an apostrophe", () => {
    const rowers = told("19:10", "Rowing got called off at the second bridge. Lorcans van is a swamp.", { who: ["Lorcan Moll"] });
    expect(whichShots([rowers], [shot("18:40", "Canal Rowers", "everybody out NOW", "who has Ivo", "hes in lorcans van", "Message")])).toEqual([goesOn(0)]);
  });

  it("when it is a chat with a few words that are only in there and in the note", () => {
    const ferry = told("18:50", "The ferry turned around halfway. A buoy had come loose, and nobody would say whose.");
    expect(whichShots([ferry], [shot("18:20", "Renske", "are you on that ferry??", "yes. there is a loose buoy", "of course there is", "Message")])).toEqual([goesOn(0)]);
    // Whatever app it is in, however long ago they wrote, and whatever they talk about.
    for (const more of [["Send a chat"], ["RCS message"], ["2m", "Signal message"], ["Active 12m ago", "Aa"], ["i have 3 comments on your song btw", "Message..."]]) {
      expect(whichShots([ferry], [shot("18:20", "Renske", "hey", "hey", "are you on that ferry??", "yes. there is a loose buoy", ...more)]), more.join()).toEqual([goesOn(0)]);
    }
    // A page has more of them by accident.
    expect(whichShots([ferry], [shot("18:20", "Harbor Shop", "Open until 6", "Wool, green or grey", "Postcards of the ferry", "Buoy, orange, 40 cm")])).toEqual([isAsked(0)]);
  });

  it("when it is the call it tells of", () => {
    const chat = shot("13:32", "Nadine", "Missed voice call 12:24 PM", "Voice call 61 min 12:29 PM", "This is the one I mean", "Message");
    expect(whichShots([told("13:25", "Nadine rang, an hour of it, mostly tomatoes.", { who: ["Nadine"] })], [chat])).toEqual([goesOn(0)]);
    expect(whichShots([told("13:25", "Nadine left her keys here again.", { who: ["Nadine"] })], [chat])).toEqual([isAsked(0)]);
  });

  it("when it is a mail from somebody on it", () => {
    const visit = told("15:20", "Mirela and her dad came to look at the boat. He knocked on everything.", { who: ["Mirela"] });
    const mail = ["The boat", "Inbox", "Mirela Sands", "to me", "Hello,", "looking forward to this afternoon!", "My dad is coming too, we'll be with you for 2.", "Reply", "Forward"];
    expect(whichShots([visit], [shot("13:06", ...mail)])).toEqual([goesOn(0)]);
  });

  it("when nothing says that it is a chat but whose name is on it, and when something was sent", () => {
    const canal = told("19:20", "Rowing with Lorcan. He fell in the canal and took a bow.", { who: ["Lorcan Moll"] });
    expect(whichShots([canal], [shot("20:02", "8:02", "Big Lorcan M", "we never speak of the canal", "i have already told everyone", "7:59 PM")])).toEqual([goesOn(0)]);
  });

  it("with the others of the same chat", () => {
    const move = told("21:00", "Theo found an apartment, two rooms and a balcony, he moves on the first.", { who: ["Theo"] });
    const chat = [shot("20:01", "Theo", "I got the apartment!!!", "With the balcony?"), shot("20:01", "Theo", "haha yes"), shot("20:03", "Theo", "ok talk later")];
    expect(whichShots([move], [...chat, shot("09:00", "Theo", "ok")])).toEqual([goesOn(0, 1, 2)]);
    // What says that it is of another day is not.
    expect(whichShots([move], [...chat, shot("20:04", "Theo", "9 January", "This one has no balcony")], "2026-12-21")).toEqual([{ its: [0, 1, 2], ask: [3] }]);
  });

  it("that it has most in common with, of several on a day", () => {
    const day = [
      told("13:00", "Coffee with Dana at the corner place.", { who: ["Dana"] }),
      told("19:30", "Dana wants to sell her kayak, she is asking 300 for it. Tempting!", { who: ["Dana"] }),
    ];
    expect(whichShots(day, [shot("12:20", "Dana", "Pics of the kayak", "Asking 350 but for you less")])).toEqual([NOTHING, goesOn(0)]);
    expect(whichShots(day, [shot("12:20", "Dana", "Coffee at 12:45?")])).toEqual([goesOn(0), NOTHING]);
    // Both alike: the one that was written closer to it.
    const twice = [told("09:00", "Omar called about the tent", { who: ["Omar"] }), told("18:00", "Omar brought the tent over", { who: ["Omar"] })];
    expect(whichShots(twice, [shot("17:30", "Omar", "Tent is in the car")])).toEqual([NOTHING, goesOn(0)]);
  });

  it("when you said so, and never when you said it is not", () => {
    const quiet = told("21:00", "Quiet evening.", { its: [0] });
    expect(whichShots([quiet], [shot("08:00", "Something else")])).toEqual([goesOn(0)]);
    const tent = told("17:45", "Omar is lending us his tent", { who: ["Omar"], notIts: [0] });
    const chat = shot("17:10", "Omar", "The tent is yours");
    expect(whichShots([tent], [chat])).toEqual([NOTHING]);
    // Of another entry it may still be.
    expect(whichShots([tent, told("18:30", "Tent is from Omar, orange", { who: ["Omar"] })], [chat])).toEqual([NOTHING, goesOn(0)]);
  });
});

describe("a screenshot is asked about", () => {
  it("when it has only somebody's name in common, or little else, and was taken around then", () => {
    const kit = told("17:45", "Kit is such a good friend.", { who: ["Kit"] });
    expect(whichShots([kit], [shot("17:20", "Kit", "haha", "lol ok")])).toEqual([isAsked(0)]);
    const drive = told("18:30", "The expressway was a mess, two hours home.");
    expect(whichShots([drive], [shot("18:10", "Traffic alert", "Expressway closed at Main")])).toEqual([isAsked(0)]);
    const bakery = told("20:20", "Bistrova is worth the line", { place: "Bistrova" });
    expect(whichShots([bakery], [shot("09:40", "Bistrova", "Directions")])).toEqual([isAsked(0)]);
  });

  it("when it is a ticket or a table for a time that day, before you wrote", () => {
    const evening = told("23:30", "The second half dragged, but the songs were great.");
    const ticket = shot("17:05", "Corner Stage", "Admit two", "Tonight 8:00 PM", "Row F");
    expect(whichShots([evening], [ticket])).toEqual([isAsked(0)]);
    expect(whichShots([told("18:30", "Quiet afternoon.")], [ticket])).toEqual([NOTHING]);
  });

  it("when you told of somebody twice that day, and it could be either", () => {
    const day = [told("13:00", "Brunch with Ines.", { who: ["Ines"] }), told("19:00", "Ines and I painted the shed.", { who: ["Ines"] })];
    expect(whichShots(day, [shot("09:10", "Ines", "Still on for later?", "yes!")])).toEqual([isAsked(0), NOTHING]);
    expect(whichShots(day, [shot("19:20", "Ines", "thank you for today", "Message")])).toEqual([NOTHING, isAsked(0)]);
  });

  it("when somebody else put it up for everyone, even about the very same thing", () => {
    const pears = told("20:10", "My pickled pears are going on the menu!", { dish: "pickled pears" });
    for (const line of ["8,114 likes", "ferment.friends · 45K views · 2 years ago", "Liked by greta and 211 others", "3.4k"]) expect(whichShots([pears], [shot("09:20", "ferment.friends", "Pickled pears, 3 ways", line)]), line).toEqual([isAsked(0)]);
    // How many looked at yours is no such thing.
    for (const line of ["2 views on that one, both mine", "all that vinegar for 4 likes"]) expect(whichShots([pears], [shot("09:20", "Nadine", "Pickled pears, 3 ways?", line, "Message")]), line).toEqual([goesOn(0)]);
  });

  it("when it is a poster for that evening, by the place itself", () => {
    const puppets = told(null, "Puppets at the Lantern until the candles were out.", { place: "The Lantern" });
    const poster = (when: string, who = "thelantern.hall") => [shot("11:00", who, when, "An hour for grown people", "doors 8, free", "Liked by greta and 40 others")];
    expect(whichShots([puppets], poster("TONIGHT"), "2026-12-21")).toEqual([isAsked(0)]);
    expect(whichShots([puppets], poster("Sat 9 January"), "2026-12-21")).toEqual([NOTHING]);
    // There is something on somewhere every evening.
    expect(whichShots([puppets], poster("TONIGHT", "copperhall"), "2026-12-21")).toEqual([NOTHING]);
  });

  it("when everybody in the chat was there, hours before", () => {
    const quiz = told("23:10", "Quiz with Nell and Ivo, and we were last by one point.", { who: ["Nell Brandt", "Ivo"] });
    const chat = (who: string) => [shot("16:40", who, "Ivo", "who here knows anything about rivers", "Message")];
    expect(whichShots([quiz], chat("Nell, Ivo"))).toEqual([isAsked(0)]);
    expect(whichShots([quiz], chat("Nell, Ivo, Renske"))).toEqual([NOTHING]);
  });

  it("when it is from another of that first name, about the same thing", () => {
    const tent = told("17:45", "Omar is lending us his tent for the lake.", { who: ["Omar Haddad"] });
    const chat = (who: string) => whichShots([tent], [shot("17:10", who, "the tent is yours", "Message")], null, [["Omar Haddad"], ["Omar Voss", "Big Omar"], ["Nell Brandt"]]);
    for (const who of ["Omar", "Omar Haddad", "Omar Kayak"]) expect(chat(who), who).toEqual([goesOn(0)]);
    for (const who of ["Omar Voss", "Big Omar"]) expect(chat(who), who).toEqual([isAsked(0)]);
  });

  it("when only words say so, and not many", () => {
    const parcel = told("14:30", "Mum's parcel is here! Three weeks in customs.");
    expect(whichShots([parcel], [shot("11:00", "Where is my parcel?", "Hamburg", "Tuesday", "Out of customs")])).toEqual([isAsked(0)]);
    // The more there are, the surer it is.
    expect(whichShots([parcel], [shot("14:10", "Your parcel is here", "Three weeks", "Out of customs")])).toEqual([goesOn(0)]);
  });

  it("when somebody else asks about the same place", () => {
    const dance = told("23:40", "Danced at the Old Dairy until my shoes gave up", { place: "The Old Dairy" });
    expect(whichShots([dance], [shot("18:22", "Renske", "is the old dairy any good for a big party??", "sticky floors", "Message")])).toEqual([isAsked(0)]);
    // It is you who asks there, afterwards.
    expect(whichShots([dance], [shot("23:58", "theolddairy", "Active now", "hello! is there a green scarf on the coat rack", "Message")])).toEqual([goesOn(0)]);
    // For another time that is no question.
    expect(whichShots([dance], [shot("18:22", "Renske", "is the old dairy any good for a big party??", "80 of us, in June", "Message")], "2026-12-21")).toEqual([NOTHING]);
  });

  it("when the chat is called after what it is about", () => {
    const kiln = told("21:10", "Kiln night. Every glaze ran, and three mugs of mine are now one.");
    expect(whichShots([kiln], [shot("23:55", "Kiln people", "Bettina", "whose glaze was that", "nobody say a word", "Message")])).toEqual([isAsked(0)]);
    // Called after somebody on the entry, it is only from them.
    const helped = told("21:10", "Kiln night with Bettina. Every glaze ran.", { who: ["Bettina"] });
    expect(whichShots([helped], [shot("14:55", "Bettina Kiln", "can you call me about the rent", "Message")])).toEqual([NOTHING]);
  });

  it("when all it says of that evening is that you will see each other", () => {
    const quiz = told("23:10", "Quiz with Nell, and we were last by one point.", { who: ["Nell Brandt"] });
    for (const line of ["see you tonight!", "ok cool, see u tonight"]) expect(whichShots([quiz], [shot("12:40", "Nell Brandt", "did the landlord write back", "not yet", line, "Message")]), line).toEqual([isAsked(0)]);
    expect(whichShots([quiz], [shot("12:40", "Nell Brandt", "did the landlord write back", "not yet", "still on for tonight?", "Message")])).toEqual([goesOn(0)]);
  });

  it("when two words in a row are in both, though each of them says little", () => {
    const garlic = told("16:30", "Harold left a whole crate of wild garlic on the step.", { who: ["Harold"] });
    expect(whichShots([garlic], [shot("19:12", "Rosa", "is that wild garlic in the hall", "it is everywhere", "Message")])).toEqual([isAsked(0)]);
  });

  it("when it was looked up after it was written", () => {
    const ribs = told("22:40", "Short ribs at the Copper Spoon, first night out since August", { place: "The Copper Spoon", dish: "short ribs" });
    const recipe = shot("23:42", "Red Wine Braised Short Ribs", "Serves 4", "3 lb bone-in short ribs");
    expect(whichShots([ribs], [recipe])).toEqual([isAsked(0)]);
    // Written about on the day after, there is no telling. But nobody cooked.
    const later = { place: "The Copper Spoon", dish: "short ribs" };
    expect(whichShots([told(null, "Last night: short ribs at the Copper Spoon", later)], [recipe])).toEqual([isAsked(0)]);
    expect(whichShots([told(null, "Last night I made short ribs", { dish: "short ribs" })], [shot("16:42", ...(recipe.lines ?? []))])).toEqual([goesOn(0)]);
    const class1 = told("16:10", "Dumpling class at the pier. Eighteen folds each, and mine opened in the pot.", { dish: "dumplings" });
    expect(whichShots([class1], [shot("18:10", "Pleated dumplings", "Serves 4", "Eighteen folds", "Keep the pot at a simmer", "Dumplings that opened are for the cook")])).toEqual([isAsked(0)]);
  });

  it("when it is nearly that dish", () => {
    const soup = told("19:20", "Lentil soup, and everybody ate it.", { dish: "lentil soup" });
    expect(whichShots([soup], [shot("18:05", "Cozy Red Lentil Stew", "35 min")])).toEqual([isAsked(0)]);
  });

  it("when nothing can be read in it, and it was taken right before", () => {
    const funny = told("14:10", "This made me laugh so hard");
    expect(whichShots([funny], [shot("14:06"), shot("11:00")])).toEqual([isAsked(0)]);
  });

  it("when the note speaks of one, and with little more it is that one", () => {
    const saved = told("16:00", "Screenshotted the directions so I don't lose them.");
    expect(whichShots([saved], [shot("15:52", "Exit 14B", "Turn left on Willow Rd"), shot("10:00", "Score 21-14")])).toEqual([isAsked(0)]);
    const willow = told("16:00", "Took a screenshot of how to get to Willow Rd.");
    expect(whichShots([willow], [shot("15:52", "Exit 14B", "Turn left on Willow Rd")])).toEqual([goesOn(0)]);
  });

  it("together with the ones right around it, and only for one entry", () => {
    const kit = told("17:45", "Kit is such a good friend.", { who: ["Kit"] });
    const chat = [shot("17:20", "Kit", "haha"), shot("17:22", "Kit", "lol ok"), shot("16:10", "Kit", "?")];
    expect(whichShots([kit, told("19:40", "Kit left early", { who: ["Kit"] })], chat)).toEqual([isAsked(0, 1), NOTHING]);
  });
});

describe("a screenshot is left alone", () => {
  const kit = told("21:00", "Kit is such a good friend.", { who: ["Kit"] });

  it("when it has nothing to do with it", () => {
    const run = told("08:10", "Ran five miles along the river, legs are toast.");
    expect(whichShots([run], [shot("08:02", "BREAKING", "Senate votes on budget bill"), shot("12:00", "Your package was delivered", "Front porch")])).toEqual([NOTHING]);
  });

  it("when a name is all there is, hours away from it", () => {
    expect(whichShots([kit], [shot("11:00", "Kit", "lol ok")])).toEqual([NOTHING]);
    // And on a day that was written about later nobody can say.
    expect(whichShots([told(null, "Kit is such a good friend.", { who: ["Kit"] })], [shot("20:50", "Kit", "lol ok")])).toEqual([NOTHING]);
  });

  it("when what they have in common is in every chat and on every page", () => {
    const long = told("22:00", "Work was fine today. I made dinner and we watched a movie, then I called home. Really good day, I think I needed it.");
    const page = shot("21:50", "Home", "Search", "Good evening", "Watch now", "New movie of the day", "Work out at home", "Dinner ideas for today", "Call", "You need this", "Share");
    expect(whichShots([long], [page])).toEqual([NOTHING]);
    expect(whichShots([told("17:00", "Rain all day.")], [shot("16:55", "72°", "Rain at 5 PM", "Today")])).toEqual([NOTHING]);
  });

  it("when a name in it is only a word", () => {
    const will = told("12:30", "Will is back from Lisbon", { who: ["Will"] });
    expect(whichShots([will], [shot("12:10", "Will you be home by six", "I will")])).toEqual([NOTHING]);
    expect(whichShots([will], [shot("12:10", "Will", "Lisbon was so good")])).toEqual([goesOn(0)]);
    const her = told("23:00", "Watched Her again, still great", { work: "Her" });
    expect(whichShots([her], [shot("22:30", "tell her I said hi")])).toEqual([NOTHING]);
    const film = told("23:00", "Watched Home Alone, as every year", { work: "Home Alone" });
    expect(whichShots([film], [shot("22:30", "are you home alone?")])).toEqual([NOTHING]);
    expect(whichShots([film], [shot("20:30", "Home Alone", "1 h 43 min")])).toEqual([goesOn(0)]);
  });

  it("when it is from somebody you told of, about something else", () => {
    const day = told("21:10", "Chef likes my plum cake, it goes on the menu. Then football, we lost.", { who: ["Marisa Ortega"], dish: "plum cake" });
    expect(whichShots([day], [shot("16:00", "Chef Marisa", "Can you do Sunday 10 til 6", "yes chef", "Thank you")])).toEqual([NOTHING]);
  });

  it("when it is the chat everybody of that evening is in, about something else", () => {
    const dinner = told("22:10", "Big dinner in the flat, Ravi cooked and Lena and Tove did the dishes.", { who: ["Ravi", "Lena", "Tove"] });
    expect(whichShots([dinner], [shot("12:33", "Flat 3", "Ravi, Lena, Tove, You", "Lena", "the bill is 214 and due next week", "Tove", "WHAT")])).toEqual([NOTHING]);
    // The same people, and now it is about that evening.
    expect(whichShots([dinner], [shot("12:33", "Flat 3", "Ravi, Lena, Tove, You", "Ravi", "who eats with us tonight?", "Lena", "me")])).toEqual([goesOn(0)]);
  });

  it("when it says that it is about another day", () => {
    const film = told("23:05", "The Glass Harbor at the Lantern with Wen. Cried at the end.", { who: ["Wen Tsai"], place: "Lantern Cinema" });
    const page = (when: string) => [shot("20:03", "Lantern Cinema", "Moth Season", when, "Book now")];
    for (const when of ["Saturday 9 January 21:15", "Tomorrow, 21:15"]) expect(whichShots([film], page(when), "2026-12-21"), when).toEqual([NOTHING]);
    // That very day, and tonight.
    for (const when of ["Mon 21 Dec, 21:15", "December 21st", "Tonight 21:15"]) expect(whichShots([film], page(when), "2026-12-21"), when).toEqual([goesOn(0)]);
    // Messages from years ago, with a friend you met that evening. Here only you can say.
    const dinner = told("22:48", "Thiago is in town for one night. Dinner, and he pretended to know the wine.", { who: ["Thiago"] });
    expect(whichShots([dinner], [shot("23:41", "Thiago", "visto por último hoje às 23:20", "14 DE SET. DE 2019", "que frio", "Mensagem")], "2026-12-21")[0]?.its).toEqual([]);
    // When an article was printed says nothing about what it is about.
    const judge = told("17:10", "Cleared the loft with Kevin Addlestrop's old school reports.", { who: ["Kevin Addlestrop"] });
    expect(whichShots([judge], [shot("17:20", "Coast News", "3 March 2025", "Kevin Addlestrop is to be a judge", "Read more")], "2026-12-21")).toEqual([isAsked(0)]);
  });

  it("when the name of the place is part of another one", () => {
    const dance = told("23:40", "Danced at the Old Dairy until my shoes gave up", { place: "The Old Dairy" });
    expect(whichShots([dance], [shot("12:26", "Old Dairy Natural Yogurt", "4 x 125 g", "Add to basket")])).toEqual([NOTHING]);
    expect(whichShots([dance], [shot("12:26", "The Old Dairy", "Doors 8 PM")])).toEqual([goesOn(0)]);
  });

  it("when it is from somebody you saw, and about another day", () => {
    const shed = told("17:20", "Ivo and I got the last of the varnish on.", { who: ["Ivo"] });
    for (const line of ["bring the ladder back thurs pls", "can you do friday instead", "free next weekend?"]) expect(whichShots([shed], [shot("16:50", "Ivo", "Today 4:48 PM", line, "Delivered")]), line).toEqual([NOTHING]);
    expect(whichShots([shed], [shot("16:50", "Ivo", "Today 4:48 PM", "bring the ladder back pls", "Delivered")])).toEqual([isAsked(0)]);
  });

  it("when a time is all they have in common", () => {
    const early = told("22:40", "Both kids asleep by 830, which is witchcraft.");
    expect(whichShots([early], [shot("09:30", "HANLEY'S HARDWARE", "Autumn savings", "Open until 8:30")])).toEqual([NOTHING]);
  });

  it("when it is all chats at once, or a code to log in", () => {
    const party = told("23:50", "Ravi's party, Lena sang.", { who: ["Ravi", "Lena"] });
    const chats = ["Chats", "Search", "Ravi", "see you at 6:30", "Lena", "Photo", "Mum", "ok", "Message"];
    expect(whichShots([party], [shot("18:05", ...chats)])).toEqual([NOTHING]);
    // Right then it is worth a question, and no more.
    expect(whichShots([told("19:00", "Ravi's party has begun without me, says Lena.", { who: ["Ravi", "Lena"] })], [shot("18:05", ...chats)])).toEqual([isAsked(0)]);
    for (const note of ["Slept until noon.", "One code tonight, and everybody made it."]) expect(whichShots([told("08:40", note)], [shot("08:05", "Your Harbor code is 448210", "It expires in 10 minutes")]), note).toEqual([NOTHING]);
  });

  it("when it is only when somebody comes home", () => {
    const awake = told("23:55", "Cannot sleep. Ivo is snoring like a ferry.", { who: ["Ivo"] });
    expect(whichShots([awake], [shot("18:31", "Ivo", "Home by 8. Is there bread", "half a loaf", "Message")])).toEqual([NOTHING]);
    // Or how many there were.
    for (const line of ["they sent 12 and it was 19?", "the yard wants 20 for 15 minutes"]) expect(whichShots([awake], [shot("13:31", "Ivo", line, "no idea", "Message")]), line).toEqual([NOTHING]);
  });

  it("when it is something to buy that has a few words of it", () => {
    const bell = told("16:30", "Found the brass bell of the old boat in a jar of nails.");
    const order = ["Your Orders", "Arriving tomorrow by 10pm", "Bicycle bell, brass look, 6 cm", "$14.99", "Track package", "Buy it again"];
    expect(whichShots([bell], [shot("19:40", ...order)])).toEqual([NOTHING]);
    // Unless that is what you told of, or it is the very thing.
    expect(whichShots([told("16:30", "Ordered a brass bell. We are those people now.")], [shot("16:20", ...order)])).toEqual([goesOn(0)]);
    expect(whichShots([told("16:30", "Found the little brass bell of the old boat in a jar of nails.")], [shot("19:40", "Your Orders", "Little brass bell, 6 cm", "$14.99", "Buy it again")])).toEqual([NOTHING]);
    const book = told("23:10", "Station Eleven for the club, and Bettina had not opened it.", { who: ["Bettina"], work: "Station Eleven" });
    for (const at of ["19:20", "22:20", "23:20"]) expect(whichShots([book], [shot(at, "Station Eleven", "Paperback", "$9.99", "Add to cart")]), at).toEqual([isAsked(0)]);
  });

  it("when it is in the news", () => {
    const relay = told("16:05", "We came third in the relay! Sand in my teeth, ribbon on the fridge.");
    expect(whichShots([relay], [shot("16:30", "Coast Sports", "Relay team takes third", "A hair ahead of the ribbon", "Posted 3h ago")])[0]?.its).toEqual([]);
    // A town is in the news for other things than you.
    const cone = told("15:10", "Santa Fe with Mia. She wanted a cone and then she did not.", { who: ["Mia"], town: "Santa Fe" });
    expect(whichShots([cone], [shot("14:31", "Mountain Herald", "Walkers warned near Santa Fe", "A stretch of the path is closed after rocks came down")])).toEqual([isAsked(0)]);
    // So is a dish.
    const cake = told("18:10", "Plum cake for the fair, and it sank.", { dish: "plum cake" });
    expect(whichShots([cake], [shot("18:30", "Harbor Herald", "Plum cake named best in the county", "Posted 2h ago")])).toEqual([NOTHING]);
    // And what is in there by accident is no question at all.
    const plates = told("18:10", "A hundred plates at the fish fry, and I smell like all of them.");
    expect(whichShots([plates], [shot("18:20", "Harbor Herald", "Fish plates recalled in 14 states", "Fry pans are safe", "2 hours ago")])).toEqual([NOTHING]);
  });

  it("when it is a table for later than what was told", () => {
    const day = [told("17:30", "A cider at the Pier House, wind like a slap, gulls on every post.", { place: "The Pier House" }), told("21:30", "Went back for the squid, and this time we sat inside.")];
    const table = (when: string) => [shot("17:36", "Reservation confirmed", "Pier House", when, "2 guests", "We hold your table for 15 minutes")];
    expect(whichShots(day, table("Today at 7:30 PM"))).toEqual([NOTHING, isAsked(0)]);
    expect(whichShots(day, table("Today at 5 PM"))).toEqual([goesOn(0), NOTHING]);
  });

  it("when an article has words of the note in it by accident", () => {
    const exam = told("13:05", "Geology exam DONE. Stress, folds, and one fault I made up. My pencil snapped.");
    const column = shot("11:35", "The Sunday Column", "Whose fault is it?", "By Odile Marchand", "6 min read", "Under stress one of them folds.", "One man snapped his pencil.");
    expect(whichShots([exam], [column])[0]?.its).toEqual([]);
    expect(whichShots([told("21:00", "Geology exam DONE. Stress, folds, and one fault I made up. My pencil snapped.")], [column])).toEqual([NOTHING]);
  });

  it("when a page from hours before has two words of it", () => {
    const goat = told("20:30", "The goat ate the ribbon off my coat and looked proud of it.");
    expect(whichShots([goat], [shot("10:15", "Harbor Shop", "Open until 6", "Cards and string", "Satin ribbon, 3 m", "Goat milk soap")])).toEqual([NOTHING]);
    // In a chat, that is worth a question.
    expect(whichShots([goat], [shot("10:15", "Renske", "whose goat is that", "and who gave it a ribbon", "Message")])).toEqual([isAsked(0)]);
  });

  it("when it is a page about such things for everybody", () => {
    const ankle = told("17:10", "The splint stays until June. Second grade, she said, and no kayak.");
    const page = ["Ankle injuries", "First grade: a brace", "Second grade: a splint", "No kayak and no skates", "Ask somebody who knows"];
    expect(whichShots([ankle], [shot("09:30", ...page, "Back to top")])).toEqual([NOTHING]);
  });

  it("when a long page happens to share a few words with a long note", () => {
    const note = told("21:00", "Took the train to the museum with the kids, the dinosaur hall was packed. We had pretzels on the steps, then the little one fell asleep on my shoulder on the way back.");
    const filler = Array.from({ length: 60 }, (_, at) => `Paragraph ${at} of a story about shipping prices`);
    expect(whichShots([note], [shot("08:30", "Port strike enters third week", ...filler, "A museum of trade opened", "Workers slept in the hall", "Vendors sold pretzels")])).toEqual([NOTHING]);
  });
});
