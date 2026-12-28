/**
 * What goes by a name and is nobody: "Pearl wouldn't start" is about the car,
 * and "Miso hissed at the mailman" about a cat. Only the words right before and
 * after the name tell that. Rules alone, no model.
 */

/** Where a name stands, with what is before and after it in its sentence, and the sentence after that. */
export interface Stand {
  before: string;
  after: string;
  next: string;
}

// ---------------------------------------------------------------------------
// Cars
// ---------------------------------------------------------------------------

const VEHICLE = "(?:car|van|truck|minivan|pickup|jeep|camper(?:\\s?van)?|rv|suv|sedan|hatchback|station wagon|motorcycle|motorbike|subaru|honda|toyota|ford|volvo|volkswagen|vw|prius|tesla|mazda|chevy|kia|hyundai|nissan)";
const OF_IT = "(?:her|him|it)(?=\\s*(?:$|[^\\p{L}\\s])|\\s+(?:again|already|now|by|when|after|before|this|for|and|but|from|in|at)(?!\\p{L}))";
/** What only a car, a van or a truck is brought in for. */
const SEEN_TO = "(?:oil change|tune[- ]?up|smog (?:check|test)|emissions(?: test)?|(?:wheel )?alignment|brakes?(?: (?:job|pads|fluid))?|(?:state |safety |vehicle )?inspection|tire rotation|(?:new |winter |snow )?tires|car wash|transmission(?: fluid)?|spark plugs?|wiper blades|(?:new )?wipers)";
/** What it has broken. A radiator is at home as well, and Dana may need tires for her bike. */
const NEEDS = "(?:oil change|tune[- ]?up|smog (?:check|test)|emissions test|(?:wheel )?alignment|brake (?:job|pads|fluid)|brakes|(?:state |safety |vehicle )?inspection|tire rotation|alternator|transmission(?: fluid)?|muffler|windshield(?: wipers)?|wiper blades|wipers|spark plugs?|clutch|(?:fan|timing) belt|catalytic converter|head ?gasket|starter motor)";
/** "Had 90,000 miles", "190k miles". */
const FAR = "\\d{2,3}(?:[,.]?\\d{3}|\\s?k)\\s+miles";

const CAR_AFTER = [
  // "Dana won't start until June".
  /^\s+(?:still |just |really |also )?(?:would|wo)n['’]?t\s+(?:even\s+)?(?:start(?:\s+up)?|turn over)(?=\s*(?:$|[^\p{L}\s])|\s+(?:again|this|when|after|so|and|but|because|in the|at all|for me|today)(?!\p{L}))/iu,
  /^\s+(?:finally |just )?started (?:right|straight) up(?!\s+(?:about|with)\b)/iu,
  new RegExp(`^\\s+(?:just |finally )?(?:hit|has|had|passed|reached|crossed|rolled over|turned over|is at|is up to)\\s+(?:over |almost |nearly |about )?${FAR}(?!\\s+(?:on|with|in)\\s+(?:(?:his|her|their)\\s+(?!(?:now|already|and|but|so|since|by|after|before|today|this|when|which|as)(?!\\p{L}))\\p{L}|(?:the|that|an?)\\s+(?:\\p{L}+\\s+)?(?:bike|treadmill|rower|plane)))`, "iu"),
  new RegExp(`^\\s+(?:got|gets|made|averaged|averages|does|did)\\s+(?:about |almost |over |only |a |like )*\\d[\\d.]*\\s?(?:mpg|miles (?:per|to the|a) gallon)(?!\\s+(?:in|with|on)\\s+(?:his|hers?|theirs?|(?:the|that|a)(?!\\s+(?:way|road|trip|drive|ride|highway|freeway|interstate|hills?|whole|first|last|cold|snow|rain|dark)(?!\\p{L})))(?!\\p{L}))`, "iu"),
  new RegExp(`^\\s+(?:(?:really |also |still |badly )*needs?(?:ed)?|is (?:over)?due for|was (?:over)?due for)\\s+(?:an?|her|his|its|some|the|another)?\\s*(?:new\\s+)?${NEEDS}(?!\\p{L})`, "iu"),
  new RegExp(`(?<!\\p{L})tickets?\\s+(?:waiting |stuck |sitting )?on\\s+${OF_IT}`, "iu"),
  // "Omar, our car guy", and "Omar, our car and a long road".
  new RegExp(`^\\s*(?:,|\\(|[–—]|\\s-\\s)\\s*(?:my|our|the)\\s+(?:\\p{L}+\\s+){0,2}?${VEHICLE}(?=\\s*(?:$|[,.;:!?)–—]))`, "iu"),
];
const TO_BE_SEEN_TO = {
  before: /\b(?:took|take|taking|brought|bring|bringing|dropped|dropping|got|getting|drove)\s+$/iu,
  after: new RegExp(`^\\s+(?:in|over|off|back in)?\\s*for\\s+(?:an?|her|his|its|some|the)?\\s*(?:new\\s+)?${SEEN_TO}(?!\\p{L})`, "iu"),
};
const CAR_BEFORE = [
  /\b(?:jump[- ]?started|gassed up|fueled up|fuelled up|double[- ]?parked|parallel[- ]?parked)\s+$/iu,
  new RegExp(`\\b(?:oil change|tune[- ]?up|smog check|(?:wheel )?alignment|brake (?:job|pads)|tire rotation|car wash)\\s+(?:for|on)\\s+$`, "iu"),
  /\btickets?\s+(?:waiting |stuck |sitting )?on\s+$/iu,
  new RegExp(`\\b(?:an?|my|our|the)\\s+(?:\\p{L}+\\s+){0,2}?${VEHICLE}\\s+(?:called|named)\\s+$`, "iu"),
];
/** "Our van Pearl", and not "the truck Omar brought" or "in my car Dana sang". */
const OUR_CAR = new RegExp(`\\b(?:my|our)\\s+(?:\\p{L}+\\s+){0,2}?${VEHICLE}\\s+$`, "iu");
const NAME_IS_OVER = /^(?:\s*(?:$|[^\p{L}\s'’])|\s+(?:to|in|at|on|by|for|and|is|was|up|down|over|out|again|today|tonight|this|before|after|wo|would)(?!\p{L}))/iu;
/** "A new tire for Pearl", and not "for Dana's bike". */
const TIRES_FOR = /\b(?:new|flat|spare|winter|summer|snow)\s+tires?\s+(?:for|on)\s+$/iu;
const PARKED = { before: /\b(?:re-?)?parked\s+$/iu, notAfter: /^\s+(?:in front of (?:an?|the|some|his|her) (?:tv|television|telly|screen|ipad|tablet|cartoons?|movie|film|show)|on (?:the|my|our) (?:couch|sofa|lap)|at the table)(?!\p{L})/iu };
const OF_MILEAGE = /\b(?:mileage|mpg|odometer|miles (?:per|to the|a) gallon)\b/i;
/** Somebody may not start for their team. */
const OF_A_TEAM = /\b(?:coach|team|bench|lineup|line-up|quarterback|goalie|goalkeeper|pitcher|playoffs?|roster|injur\p{L}+)\b/iu;

/** Whether what is said around a name can only be said of a car. */
export const isOfACar = ({ before, after, next }: Stand): boolean =>
  (CAR_AFTER.some((said) => said.test(after)) && !OF_A_TEAM.test(`${before} ${after} ${next}`)) ||
  CAR_BEFORE.some((said) => said.test(before)) ||
  (TO_BE_SEEN_TO.before.test(before) && TO_BE_SEEN_TO.after.test(after)) ||
  ((OUR_CAR.test(before) || TIRES_FOR.test(before)) && NAME_IS_OVER.test(after)) ||
  (PARKED.before.test(before) && !PARKED.notAfter.test(after));
/** "The odometer in Pearl says 90,000". */
export const isInACar = ({ before, after }: Stand): boolean => /\bin\s+$/i.test(before) && OF_MILEAGE.test(before + after);

// ---------------------------------------------------------------------------
// Pets
// ---------------------------------------------------------------------------

export const ANIMAL = "(?:dog|doggo|pup|puppy|cat|kitten|kitty|rabbit|bunny|hamster|guinea pig|parrot|pony|horse|retriever|labrador|poodle|terrier|corgi|beagle|dachshund)";
const TO_THE_VET = "(?:the\\s+)?(?:vet|vet['’]s|vets|groomer|groomer['’]s|dog park|kennels?)(?![\\p{L}'’])";
/** "Her cat Miso", but not "had a hot dog Theo made". */
const PET_BEFORE = new RegExp(`(?<!\\b(?:hot|corn|chili)\\s)\\b${ANIMAL}\\s+(?:(?:called|named)\\s+)?$`, "iu");
/** "Her terrier, Biscuit." The dog and somebody else is "my dog, Omar and a cousin", and "we fed the cat, Omar did the dishes" goes on. */
const PET_THEN_NAME = {
  before: new RegExp(`(?<!\\p{L})(?:(?:my|our|his|her|their|an?)|\\p{L}+['’]s?)\\s+(?:\\p{L}+\\s+){0,2}?${ANIMAL},\\s+$`, "iu"),
  after: /^(?:\s*(?:$|[.!?;:)…])|,\s+and\s+i(?!\p{L})|,(?!\s+(?:and|or|&|n)(?!\p{L}))(?!\s+(?:(?:my|our|his|her|their|the|an?)\s+)?(?!\p{L}+(?:ed|ing)\s|(?:slept|sat|ran|ate|lay|hid|was|is|had|has|got)\s)[\p{L}'’]+(?:,|\s+(?:and|&|n)\s)))/iu,
};
/** "Miso the cat", "Pepper, our old dog". Not "Dana the dog walker". */
const PET_AFTER = new RegExp(`^,?\\s+(?:the|my|our)\\s+(?:\\p{L}+\\s+)?${ANIMAL}(?![\\p{L}'’-])(?!\\s+(?:and|lady|person|guy|sitter|walker|trainer|groomer|owner|people|mom|mum|dad|expert)\\b)`, "iu");
/** "Took Murphy to the vet", "Biscuit had surgery at the vet". Theo, who drove you there, is somebody. */
const AT_THE_VET = { before: /\b(?:took|take|taking|brought|bring|bringing|drove|rushed|carried|got)\s+$/iu, after: new RegExp(`^\\s+(?:back\\s+|straight\\s+)?(?:to|from)\\s+${TO_THE_VET}`, "iu"), had: new RegExp(`^\\s+(?:had|has|got|needs|needed|is|was|stayed)\\s+(?:\\p{L}+\\s+){0,3}?at\\s+${TO_THE_VET}`, "iu") };
/** "Walked Pepper round the pond". */
const WALKED = { before: /\bwalk(?:ed|ing|s)?\s+$/iu, after: /^\s+a?round the (?:block|pond|park|lake|field|neighbou?rhood)\b/iu };
const PREY = "(?:mouse|mice|squirrels?|birds?|rats?|lizards?|moles?|rabbits?|chipmunks?|pigeons?)";
/** "Gravy brought a live mouse in", "Biscuit barked all night". */
const LIKE_ONE = new RegExp(
  "^(?:\\s+(?:\\p{L}+ly\\s+|also\\s+|just\\s+)?(?:" +
    "bark(?:ed|s|ing)|purr(?:ed|s|ing)|meow(?:ed|s|ing)|hiss(?:ed|es|ing)\\s+at|wagg(?:ed|ing)|wags|shed\\s+(?:all\\s+over|on)" +
    `|(?:brought|dragged|caught|killed)\\s+(?:(?:me|us|in|home)\\s+)?(?:an?(?:other)?|two)\\s+(?:(?:live|dead|half-dead)\\s+)?${PREY}` +
    `|chas(?:ed|es|ing)\\s+(?:an?(?:other)?|the|two|some|(?:his|her|its)(?:\\s+own)?)\\s+(?:${PREY}|tail|laser)` +
    "|(?:coughed|threw|hacked)\\s+up\\s+(?:an?(?:other)?|the)\\s+hairball|(?:has|had|got|gets)\\s+the\\s+zoomies" +
    ")|['’]s\\s+(?:leash|litter|kibble|paws?|fur|tail(?!\\s+(?:light|pipe|gate))|collar|vet))(?!\\p{L})",
  "iu",
);
/** Whether a name is a dog's or a cat's, by the words around it. */
export const isOfAPet = ({ before, after }: Stand): boolean =>
  PET_BEFORE.test(before) || (PET_THEN_NAME.before.test(before) && PET_THEN_NAME.after.test(after)) || PET_AFTER.test(after) || (AT_THE_VET.before.test(before) && AT_THE_VET.after.test(after)) || AT_THE_VET.had.test(after) || (WALKED.before.test(before) && WALKED.after.test(after)) || LIKE_ONE.test(after);

/** What animals do and children do too, or somebody of whom the sentence says it with a "he". */
const AS_THEY_DO = {
  before: /\b(?:fed|feeding|brush(?:ed|ing)|pett(?:ed|ing)|bath(?:ed|ing)|walk(?:ed|ing)|groom(?:ed|ing)|cuddl(?:ed|ing)(?: with)?|snuggl(?:ed|ing)(?: with)?|let)\s+$/iu,
  after:
    /^\s+(?:\p{L}+ly\s+|also\s+|just\s+|finally\s+)?(?:came out (?:from under|of hiding)|(?:hid|hiding|is|was|sat|slept)\s+(?:under|behind)|curled up|(?:slept|sleeping|snor(?:ed|ing)|napp(?:ed|ing)|asleep|lay|lying|sat|sitting)\s+(?:on|in|at)\s+(?:my|our|the)\s+(?:feet|lap|chest|face|pillow|bed|keyboard|laptop|windowsill|radiator)|knocked|stole|begg(?:ed|ing)|sniff(?:ed|ing)|scratch(?:ed|ing)|clawed|chewed|licked|escaped|ran off|ate (?:my|the|half|a whole|another))(?!\p{L})/iu,
};
const SOUNDS = /\b(?:hiss(?:ed|es|ing)|purr(?:ed|s|ing)|bark(?:ed|s|ing)|meow(?:ed|s|ing)|wagg(?:ed|ing)|wags|claw(?:ed|s|ing)|litter|kibble|treats?|leash|paws?|fur|tail|collar|the vet|under the (?:couch|sofa|bed))\b/i;
/** "He's been under the couch since noon": the sentence after a name goes on about it. */
const GOES_ON_ABOUT_IT = /^\W*(?:(?:and|but|so)\s+)?(?:he|she|it)(?!\p{L})/iu;
/** Whether something is said of a name that is said of animals, and now and then of a child. Not enough by itself. */
export const mayBeOfAPet = (stand: Stand): boolean => {
  const { before, after, next } = stand;
  return isOfAPet(stand) || AS_THEY_DO.before.test(before) || AS_THEY_DO.after.test(after) || (GOES_ON_ABOUT_IT.test(next) && SOUNDS.test(next));
};
