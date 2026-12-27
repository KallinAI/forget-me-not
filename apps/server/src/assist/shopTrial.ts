import type { ReadLink } from "@forget-me-not/schema";
import { norm } from "./match.ts";
import { type TrialOldNote, wrongInOldNote } from "./oldNoteTrial.ts";

/**
 * Made-up notes that name shops, restaurants and the like, many of them called
 * after somebody. "Joe's Diner" is where you were and nobody you know, while
 * "Omar's cabin" says that Omar was there. Written down with what is right
 * before trying them.
 */

/** What is right, as in `oldNoteTrial.ts`. "mentioned Ivo" is somebody who only comes up. */
const shops = (text: string, ...right: string[]): TrialOldNote => ({ date: "2026-12-10", text, right, entries: [0, 9] });

export const TRIAL_SHOPS: TrialOldNote[] = [
  shops("Rowed to the jetty with Priya after work, then dumplings at Joe's Diner.", "with Priya", "at Joe's Diner", "ate dumplings"),
  shops("Stopped at Trader Joe's for dumplings and tulips.", "at Trader Joe's"),
  shops("Dinner at Lou Malnati's with Priya and Omar. Best deep dish in town, we were all stuffed.", "with Priya", "with Omar", "at Lou Malnati's :*", "ate deep dish :loved"),
  shops("Dave's Hot Chicken for lunch. Too spicy for me.", "at Dave's Hot Chicken :*", "?ate hot chicken :*"),
  shops("got ice cream at ben & jerrys w nell", "with Nell", "at Ben & Jerry's", "ate ice cream"),
  shops("Coffee at Ruth's before the ferry.", "?with Ruth", "?at Ruth's", "drank coffee"),
  shops("Pancakes at Ann Sather with Omar this morning.", "with Omar", "at Ann Sather", "ate pancakes"),
  shops("Picked up the varnish at Hollis Locksmiths, then swam a mile at the Lawson House pool.", "at Hollis Locksmiths", "at Lawson House"),
  shops("Mended the kite at Omar's cabin all afternoon.", "with Omar", "?at Omar's cabin"),
  shops("Lunch at Wendy's, quick and bad.", "at Wendy's :disliked"),
  shops("Biked along the canal for an hour. Stopped by Ulta and Jo-Ann for yarn.", "at Ulta", "at Jo-Ann"),
  shops("Rowing practice was cancelled so I went to the St. Olaf chapel for the choir concert.", "at St. Olaf chapel", "?listened choir concert"),
  shops("Haircut at Gus's. He took too much off the sides.", "?with Gus", "?at Gus's :*"),
  shops("Returned the boots at Marshalls and came home with a lamp instead.", "at Marshalls"),
  shops("Kohl's was a zoo. Found the curtains though.", "at Kohl's :*"),
  shops("Applebee's with the rowing crew. Noor ate three desserts.", "with Noor", "at Applebee's", "?ate desserts"),
  shops("Took the bikes to Harold's Garage, they were done by noon.", "at Harold's Garage"),
  shops("Drove out to Nell's to pick up the wheelbarrow. She made lentils.", "with Nell", "?at Nell's", "ate lentils"),
  shops("Board games at Omar's until midnight. Popcorn for dinner.", "with Omar", "?at Omar's", "ate popcorn", "?played board games"),
  shops("Macy's for curtains with Theodora, then tacos at Paco's Tacos.", "with Theodora", "at Macy's", "at Paco's Tacos", "ate tacos"),
  shops("Grabbed a sandwich at Jimmy John's and ate it in the car.", "at Jimmy John's", "ate sandwich"),
  shops("Barnes & Noble with Thea, we read on the floor for an hour.", "with Thea", "at Barnes & Noble"),
  shops("Sam's Club run: towels, diesel, a crate of plums.", "at Sam's Club"),
  shops("Dropped the lamp off at Fenwick & Sons to be rewired.", "at Fenwick & Sons"),
  shops("Dinner at Mom's. Dad burned the rolls again.", "with Mom", "with Dad", "?at Mom's", "?ate rolls :*", "?ate roll :*"),
  shops("Picked Leo up from Orla's, they had built a raft.", "with Leo", "?with Orla", "?mentioned Orla", "?at Orla's"),
  shops("Tim Hortons on the way to the rink, the line was out the door.", "at Tim Hortons", "?at rink"),
  shops("Quick stop at Whole Foods for leeks and a lemon.", "at Whole Foods"),
  shops("Target with Bea. Went in for a towel, came out with a tent.", "with Bea", "at Target"),
  shops("went to aldi for lentils n garlic, saw wendeline in line", "with Wendeline", "at Aldi"),
  shops("arbys at 11pm, no regrets", "at Arby's :*"),
  shops("chilis w barnaby n elin, he had three baskets of chips", "with Barnaby", "with Elin", "at Chili's", "?ate chips"),
  shops("Denny's at two in the morning with Casimir and Odile, after the concert.", "with Casimir", "with Odile", "at Denny's"),
  shops("The dentist has moved, it is next to Men's Wearhouse now.", "?at dentist", "?at Men's Wearhouse"),
  shops("Checked out three books at the Abbott Library.", "at Abbott Library"),
  shops("Sledding at Thibault Field until our toes gave out.", "at Thibault Field"),
  shops("Watched the rowers from Fenwick Park with Klara.", "with Klara", "at Fenwick Park"),
  shops("Got the ankle checked at St. Casimir Hospital. Only a sprain.", "at St. Casimir Hospital"),
  shops("Waffles at the Lorcan Moll Center, the whole choir was there.", "at Lorcan Moll Center", "ate waffles"),
  shops("Bought Ivo a kite at Bettina's Toys.", "mentioned Ivo", "at Bettina's Toys"),
  shops("Nadine works at Papa John's now and brought us three pizzas.", "with Nadine", "ate pizza"),
  shops("Omar wants to meet at Culver's on Friday.", "mentioned Omar"),
  shops("Ran into Renske at Marshalls.", "with Renske", "at Marshalls"),
  shops("Worked on the raft with Joe, then dinner at Joe's Diner. No relation.", "with Joe", "at Joe's Diner"),
  shops("Stopped by Home Depot and Menards, neither had the hinge.", "at Home Depot", "at Menards"),
  shops("Croissants from Floriole, eaten in the tub.", "?at Floriole", "ate croissants"),
  shops("Hot dog at Portillo's with Greta before the rink.", "with Greta", "at Portillo's", "ate hot dog"),
  shops("Raising Cane's is open at last, the line went around the block.", "at Raising Cane's :*"),
  shops("Peet's was closed so we had tea at Elin's instead.", "with Elin", "?at Elin's", "?at Peet's :*", "drank tea"),
  shops("Bob Evans for breakfast with Grandpa, he knows every waitress.", "with Grandpa", "at Bob Evans"),
  shops("pilates w thea, then five guys", "with Thea", "at Five Guys", "?at pilates"),
  shops("Carried the couch up to Dana's apartment, three floors.", "with Dana", "?at Dana's apartment"),
  shops("Farmers market: leeks, plums, honey. Ran into Wendy from the choir.", "with Wendy", "?at farmers market"),
  shops("Ordered from Papa John's, it came cold.", "?at Papa John's :*", "?ate pizza :*"),
  shops("Volunteered at St. Vincent de Paul, sorted coats until noon.", "at St. Vincent de Paul"),
  shops("Popped into Wendeline's Bakery for rye and left with four rolls and a pie.", "at Wendeline's Bakery", "?ate rye", "?ate rolls", "?ate pie"),
];

/** By somebody else, who had not seen the rules. Measured once, when they were done. */
export const UNSEEN_SHOPS: TrialOldNote[] = [
  shops("I went to Wegmans early to beat the crowd. I bought eggs, leeks and a chicken for Sunday, and it still came to sixty dollars.", "at Wegmans"),
  shops("We had supper at Lorraine's. She made pot roast, and it was the best I have had in years.", "with Lorraine", "?at Lorraine's", "ate pot roast :loved"),
  shops("The car spent the morning at Tillery & Sons for new brake pads. I sat in their waiting room and read nearly half of Middlemarch. They also found a nail in one of the tires, so it was a good thing I went.", "at Tillery & Sons", "read Middlemarch"),
  shops("My knee was X-rayed at St. Brendan's this afternoon. The technician was very kind, and the whole visit took twenty minutes.", "at St. Brendan's"),
  shops("Ingrid and I had lunch at Fitzgerald's. I ordered the crab cakes, which were wonderful, and she had the soup. Our waiter forgot her spoon twice.", "with Ingrid", "at Fitzgerald's", "ate crab cakes :liked/loved"),
  shops("Macy's had nothing in my size, so I drove over to Kohl's, where Noelle used to work. I found a gray cardigan there for twenty dollars.", "at Macy's", "at Kohl's", "mentioned Noelle"),
  shops("A package from Eddie Bauer was on the porch when I got up, but the jacket is a size too small. I will send it back tomorrow."),
  shops("I took my grandson Oscar to Oscar's Barber Shop for his first real haircut. He sat very still and kept looking at his name on the window.", "with Oscar", "at Oscar's Barber Shop"),
  shops("We stopped at Bob Evans for breakfast before church. My omelet was cold in the middle, and I will not order it again.", "at Bob Evans", "ate omelet :disliked", "?at church"),
  shops("I watered Mr. Pham's tomatoes this evening, since he is in Tulsa until the weekend.", "mentioned Mr. Pham", "?at Mr. Pham's"),
  shops("We spent two hours at the Edith Marlowe Museum looking at old quilts. Afterward I had a slice of lemon cake in the cafe downstairs, and it was delicious.", "at Edith Marlowe Museum", "ate lemon cake :liked/loved", "?at cafe"),
  shops("Rowena called this morning to plan her birthday. She has booked a table at Castellano's for next Saturday.", "with Rowena :call"),
  shops("My hair appointment at Delacroix was at ten. I had them take off three inches, and my neck has been cold all day.", "at Delacroix"),
  shops("Beatriz drove me to St. Luke's for my blood test at eight. I had not been allowed to eat, so afterward we went straight to Peet's, where I had a green tea and a blueberry muffin. She would not let me pay.", "with Beatriz", "at St. Luke's", "at Peet's", "drank green tea", "ate blueberry muffin"),
  shops("Grandpa's old radio works again. I replaced one tube and listened to jazz on it until bedtime.", "mentioned Grandpa", "?listened jazz"),
  shops("We checked into the Drummond Inn in Savannah around four o'clock. The carpet is damp, the walls are thin, and I would not stay here again.", "at Drummond Inn :disliked", "at Savannah"),
  shops("arbys drive thru before work. curly fries so good", "at Arby's", "ate curly fries :liked/loved", "?at work"),
  shops("at priyas all evening, she made dal n we watched 2 eps of severance", "with Priya", "?at Priya's", "ate dal", "watched Severance"),
  shops("michaels for a frame then trader joes for those frozen dumplings. both were packed", "at Michaels", "at Trader Joe's"),
  shops("leg day at golds, 45 min. knees are toast", "at Gold's"),
  shops("lunch w tomasz at raising canes, chicken fingers n fries. he paid", "with Tomasz", "at Raising Cane's", "ate chicken fingers", "ate fries"),
  shops("car wouldnt start so it got towed to pruitt & daughters, i sat there 3 hrs. $340 for an alternator ugh", "at Pruitt & Daughters"),
  shops("wanted pho but minhs is closed mondays. cereal for dinner", "ate cereal"),
  shops("lowes twice today bc i measured wrong. shelf is up tho, used hectors drill that ive had since like august", "at Lowe's", "mentioned Hector"),
  shops("picked up my package at the ups store then jimmy johns, ate the whole turkey sub in the car", "at UPS Store", "at Jimmy John's", "ate turkey sub"),
  shops("fade at big als, deshawn did it this time. looks so clean", "at Big Al's", "with Deshawn"),
  shops("dave n busters for the work thing. played skee ball for like 2 hrs, traded my tickets for a keychain. wings were mid", "at Dave & Buster's", "played skee ball", "ate wings :fine/disliked"),
  shops("er at st vincents w my wrist. not broken just sprained, home by 2am", "at St. Vincent's", "?at home"),
  shops("jalen texted, he got the job at nordstrom!! starts monday", "with Jalen :message"),
  shops("crashed at yusufs after the concert. he made pancakes this morning n they were amazing", "with Yusuf", "?at Yusuf's", "ate pancakes :liked/loved"),
  shops("trivia w kelly at kellys pub lol. 4th place, two ciders", "with Kelly", "at Kelly's Pub", "drank cider", "?played trivia"),
  shops("free friday at the whitney. so crowded but i loved it", "at Whitney :loved"),
  shops("FaceTimed Grandma from Carter's so she could pick the new pajamas. Dinosaurs, obviously.", "at Carter's", "with Grandma :video"),
  shops("Playdate at Simone's, the kids built a fort out of every cushion she owns. She sent us home with banana bread", "with Simone", "?at Simone's"),
  shops("Busy Saturday. Swim lessons, then Fred Meyer, the bank, and Lindqvist's for the birthday cake, which is now hidden in the basement fridge. Nobody look before tomorrow!", "at Fred Meyer", "at Lindqvist's", "?at bank"),
  shops("Flat tire on the way to work. Les Schwab patched it for free, in and out in 20 minutes. Love that place!", "at Les Schwab :loved", "?at work"),
  shops("Met Paige at Marguerite's, the new cafe by the post office. Latte was great, scone was dry", "with Paige", "at Marguerite's", "drank latte :liked/loved", "ate scone :fine/disliked"),
  shops("Too tired to cook so Papa Johns delivered. Pepperoni pizza on the couch, kids in bed by 8", "ate pepperoni pizza"),
  shops("Moved Curtis's piano up two flights today, my back is done. He bought everyone tacos after.", "with Curtis", "ate tacos"),
  shops("Story time at the Floyd Bramley Library. Left with nine picture books and only one mitten.", "at Floyd Bramley Library"),
  shops("Took Biscuit to Banfield for her shots. She hid under my chair the whole time, poor thing", "at Banfield"),
  shops("Dropped soup off at Aunt Renata's, shes still coughing. Stayed for a round of gin rummy and she won", "with Aunt Renata", "?at Aunt Renata's", "played gin rummy"),
  shops("Hockey game at Schultz Arena, we lost 5-1. Hot chocolate was the best part", "at Schultz Arena", "drank hot chocolate :liked/loved", "?watched hockey game"),
  shops("Grabbed a pie at Marie Callender's on the way to Naomi's. We ate half of it before dinner even started", "at Marie Callender's", "with Naomi", "?at Naomi's", "ate pie"),
  shops("Drove past where Duffy's used to be, it's a phone store now. They had the best onion rings."),
  shops("Took Dad's car through the wash and filled it up before he's back on Sunday", "mentioned Dad", "?at car wash"),
  shops("Barnes & Noble with my gift card. Got Piranesi by Susanna Clarke and read the first two chapters in the car", "at Barnes & Noble", "read Piranesi", "mentioned Susanna Clarke"),
  shops("Open mic at Hank's Taproom. Vivian sang two songs and killed it! One beer, home by ten", "at Hank's Taproom", "with Vivian", "drank beer", "?at home"),
];

/** What is wrong with a note once it was read, whoever only comes up included. */
export function wrongInShops(links: readonly ReadLink[], trial: TrialOldNote): ReturnType<typeof wrongInOldNote> {
  const result = wrongInOldNote({ entries: [{ title: null, body: trial.text, tags: [], details: [], links: [...links] }] } as unknown as Parameters<typeof wrongInOldNote>[0], trial);
  const mayBeSaid = trial.right.map((line) => norm(line.replace(/^\?/, "").replace(/^(?:with|mentioned) /, "").split(" :")[0] ?? ""));
  const nobody = links.filter(({ role, kind, name }) => role === "mentioned" && kind === "person" && !mayBeSaid.includes(norm(name))).map(({ name }) => `made up: mentioned ${name}`);
  return { ...result, wrong: [...result.wrong, ...nobody] };
}
