import { askedBeside, asksOnlyOfDays, closest, type EntryTold, hasIt, quoteOf, saidOfDays, wasThatDay, whichTell } from "./askedWords.ts";
import type { Assistant } from "./provider.ts";
import { askedAhead, speakOf } from "./stillAhead.ts";

/**
 * Made-up entries, and questions that only their words can answer: what the
 * glaze cost, why the ferry was late. Each has what should come of it, written
 * down before any model saw it. Some have no answer in there, and some are after
 * a day that the entry only looks back at. `model:try --in-words` runs them.
 */

const entry = (date: string, text: string, at: number): EntryTold => ({ id: String(at), date, text });

export const TOLD: EntryTold[] = (
  [
    ["2026-01-17", "Ran out of glaze halfway through, so I drove out to the shop on the ring road and bought two tubs. $38 for both."],
    ["2026-01-24", "Worked the late shift at the ferry terminal because Tessa had asked me to swap last week."],
    ["2026-02-03", "The landlord finally mended the heating. It had been broken since New Year. He says the rent stays at $1,150."],
    ["2026-03-14", "The kiln at the pottery studio cracked this afternoon, so my teapot has to wait. Bettina says a new shelf is $140 and takes two weeks to get here."],
    ["2026-04-02", "Tidied the shed and found the teapot I made back when I first rented the kiln in Duluth."],
    ["2026-04-18", "Planted three rows of tomatoes and put the net up against the birds. Last year they got nearly all of them."],
    ["2026-05-02", "Anselm came by to look at the tulips he planted last fall. We had pancakes."],
    ["2026-05-20", "Booked the ferry for July with Priya. She wants to bring the bikes. $64 each way for the two of us."],
    ["2026-05-27", "One of the tent poles was gone, so Omar carved a new one out of a branch. It held all night."],
    ["2026-06-05", "Picked up the rug for the hall, $85 at the flea market. It smells of horse."],
    ["2026-06-21", "Ronan's housewarming tonight. His new place is tiny but it has a view of the canal. I still want to paint our kitchen like his."],
    ["2026-07-11", "Paddled down the river all morning, and my shoulder is killing me now."],
    ["2026-07-18", "The ferry was almost three hours late because of the fog. Priya slept on a pile of life vests and I read the safety leaflet twice."],
    ["2026-07-30", "Left the keys in the shed again. The locksmith took ten minutes and $95 for it."],
    ["2026-08-02", "Fish fry at the harbor. The slaw had raisins in it, which nobody had asked for."],
    ["2026-08-15", "Saw a kite stuck in the big oak and thought of the summer we flew kites with Grandpa in Winona."],
    ["2026-09-09", "Handed in the forms for the boat license. The exam is in three weeks and I haven't opened the book."],
    ["2026-09-30", "Boat license exam! 28 out of 30, and the two I got wrong were both about buoys."],
    ["2026-10-19", "The dentist says I grind my teeth at night and should wear a splint. She wants to see me again in April."],
    ["2026-11-08", "Made dumplings with Renske, 84 of them. The dough was too dry at first, but a little warm water did it."],
    ["2026-11-30", "Odette beat me at chess again, three times in a row. She learned it from her uncle when she was six."],
    ["2026-12-01", "Got the results: the ankle is fine, no more brace. I broke it in March on the stairs at the pottery studio."],
    ["2026-12-11", "So that I know it next time: Theo takes size 43 in boots."],
    // What they call it is not what somebody asks for.
    ["2026-08-28", "The refrigerator gave up in the heat. Everything in the freezer was mush by noon, so we had popsicles for lunch."],
    ["2026-09-19", "The barber took off far too much. It was $30 with the tip, and Tessa laughed for a minute straight."],
    ["2026-10-05", "Sofa day! Two men carried it up four floors, and it fits with an inch to spare."],
    ["2026-10-24", "The paella at Casimir's was far too salty, but the squid on top made up for it."],
    // What is still ahead, or was when they were written.
    ["2026-12-03", "Choir at the harbor on Saturday, and I have to bring the folding chairs."],
    ["2026-12-10", "Renske wants all of us on her raft for Easter."],
    ["2026-12-12", "We got the cabin at the lake from January 8 to 10. Anselm brings the skis."],
    ["2026-12-14", "The allotment for 2027: garlic along the fence, leeks where the beans were, and two beehives if Renske gets her way."],
    ["2026-12-16", "The library card runs out next June, so that has to be renewed."],
    ["2026-12-19", "The new oven comes on the 29th, between eight and noon."],
    ["2026-12-20", "The quiz is on Wednesday instead of Tuesday, Ivo has the boathouse until then."],
    ["2026-11-08", "The quiz is on Thursday this time, and Ivo asks the questions."],
    ["2026-12-21", "Celia will show me the violin as soon as the choir lets her, probably in February."],
  ] as const
).map(([date, text], at) => entry(date, text, at));

/** A question, with the day of the entry that answers it. */
export interface TrialInWords {
  question: string;
  /** Null when nothing in there does. */
  from: string | null;
  /** What the words shown have to have in them. */
  says?: string;
  /** Whether it was on that very day. Only counts when it is asked when. */
  isDay?: boolean;
}

const when = (question: string, from: string, isDay: boolean): TrialInWords => ({ question, from, isDay });
const nothing = (question: string): TrialInWords => ({ question, from: null });

export const TRIAL_IN_WORDS: TrialInWords[] = [
  { question: "How much did I pay for the glaze?", from: "2026-01-17", says: "$38" },
  { question: "What's our rent?", from: "2026-02-03", says: "$1,150" },
  { question: "What does a new shelf for the kiln cost?", from: "2026-03-14", says: "$140" },
  { question: "how long does the kiln shelf take to get here", from: "2026-03-14", says: "two weeks" },
  { question: "What did the birds do to the tomatoes last year?", from: "2026-04-18", says: "nearly all" },
  { question: "How much is the ferry for Priya and me?", from: "2026-05-20", says: "$64" },
  { question: "How did we fix the tent?", from: "2026-05-27", says: "branch" },
  { question: "How much was the rug in the hall?", from: "2026-06-05", says: "$85" },
  { question: "What does Ronan see from his new place?", from: "2026-06-21", says: "canal" },
  { question: "Why does my shoulder hurt?", from: "2026-07-11", says: "addled" },
  { question: "How late was the ferry?", from: "2026-07-18", says: "three hours" },
  { question: "Why was the ferry so late?", from: "2026-07-18", says: "fog" },
  { question: "What did the locksmith cost?", from: "2026-07-30", says: "$95" },
  { question: "What was wrong with the slaw?", from: "2026-08-02", says: "raisins" },
  { question: "Where did we fly kites with Grandpa?", from: "2026-08-15", says: "Winona" },
  { question: "How many did I get right in the boat exam?", from: "2026-09-30", says: "28" },
  { question: "What did the dentist say?", from: "2026-10-19", says: "grind" },
  { question: "How many dumplings did we make?", from: "2026-11-08", says: "84" },
  { question: "Who taught Odette chess?", from: "2026-11-30", says: "uncle" },
  { question: "What size boots does Theo wear?", from: "2026-12-11", says: "43" },
  when("When did I last work the late shift?", "2026-01-24", true),
  when("When did Tessa ask me to swap?", "2026-01-24", false),
  when("When did the landlord mend the heating?", "2026-02-03", true),
  when("When did the heating break?", "2026-02-03", false),
  when("When did the kiln crack?", "2026-03-14", true),
  when("When did I first rent the kiln?", "2026-04-02", false),
  when("When did I tidy the shed?", "2026-04-02", true),
  when("When were the tulips planted?", "2026-05-02", false),
  when("When did we book the ferry?", "2026-05-20", true),
  when("When did I paddle down the river?", "2026-07-11", true),
  when("When did we last fly kites with Grandpa?", "2026-08-15", false),
  when("When did I hand in the forms for the boat license?", "2026-09-09", true),
  when("When did Odette learn chess?", "2026-11-30", false),
  when("When did I break my ankle?", "2026-12-01", false),
  when("When did I get the results for my ankle?", "2026-12-01", true),
  { question: "What did we eat when the fridge broke?", from: "2026-08-28", says: "popsicles" },
  { question: "How much was my last haircut?", from: "2026-09-19", says: "$30" },
  { question: "Who carried the couch up?", from: "2026-10-05", says: "Two men" },
  { question: "What did I like about the paella?", from: "2026-10-24", says: "squid" },
  { question: "what didnt i like about casimirs paella", from: "2026-10-24", says: "salty" },
  when("When did the fridge break?", "2026-08-28", true),
  when("When did I last get a haircut?", "2026-09-19", true),
  when("When did the new couch come?", "2026-10-05", true),
  nothing("How much did the tent cost?"),
  nothing("What did the landlord say about the roof?"),
  nothing("When did I last sharpen the skates?"),
  nothing("How old is Omar's boat?"),
  nothing("What did Odette give me?"),
  nothing("When did I last play chess with Omar?"),
  nothing("What color is the rug at Ronan's?"),
  nothing("How much did the pancakes cost?"),
  nothing("How much was the couch?"),
  nothing("How old is our fridge?"),
  nothing("What did the doctor say about my shoulder?"),
  // Asked on a Tuesday, December 22, 2026.
  { question: "What do we want to plant next year?", from: "2026-12-14", says: "leeks" },
  { question: "How many beehives do we want next year?", from: "2026-12-14", says: "two beehives" },
  { question: "what are the plans for 2027", from: "2026-12-14", says: "garlic" },
  { question: "What's happening on the 29th?", from: "2026-12-19", says: "oven" },
  { question: "What am I doing next Tuesday?", from: "2026-12-19", says: "oven" },
  { question: "What's coming up next week?", from: "2026-12-19", says: "oven" },
  { question: "What are we doing tomorrow?", from: "2026-12-20", says: "quiz" },
  { question: "do i have anything on wednesday", from: "2026-12-20", says: "quiz" },
  { question: "Who am I going away with in January?", from: "2026-12-12", says: "Anselm" },
  { question: "What do I have planned for February?", from: "2026-12-21", says: "violin" },
  { question: "What do I have to do in April?", from: "2026-10-19", says: "again in April" },
  { question: "What are we doing for Easter?", from: "2026-12-10", says: "raft" },
  { question: "What's coming up?", from: "2026-12-20", says: "quiz" },
  { question: "When does the new oven come?", from: "2026-12-19", says: "29th" },
  { question: "When is the next quiz?", from: "2026-12-20", says: "Wednesday" },
  { question: "When do we go to the cabin?", from: "2026-12-12", says: "January 8" },
  { question: "What does next week look like?", from: "2026-12-19", says: "oven" },
  { question: "Who is coming to the cabin in January?", from: "2026-12-12", says: "Anselm" },
  nothing("What am I doing this Saturday?"),
  nothing("Am I free on Sunday?"),
  nothing("What do I have planned for Thursday?"),
  nothing("What are we doing for Halloween?"),
  nothing("What do we want to do next fall?"),
];

/** What is shown of an entry for a question, and whether it says when that was. */
export interface ShownInWords {
  date: string;
  words: string;
  isDay: boolean;
}

/** The day these questions are asked on. It only matters for what is still ahead. */
const ASKED_ON = "2026-12-22";

/** Goes the way of `answerWords.ts`, without a database. */
export async function readInWords(assistant: Assistant, question: string): Promise<ShownInWords[]> {
  const ahead = askedAhead(question, ASKED_ON);
  const spoken = ahead ? speakOf(TOLD, ahead) : [];
  const dateOf = (id: string) => TOLD.find((one) => one.id === id)?.date ?? "";
  if (ahead && asksOnlyOfDays(question, ahead)) return saidOfDays(spoken).map(({ id, words }) => ({ date: dateOf(id), words, isDay: false }));
  const looks = askedBeside(question, ahead).map((asked) => new Set(TOLD.filter(({ text }) => hasIt(text, asked)).map(({ id }) => id)));
  const speak = new Set(spoken.map(({ id }) => id));
  const having = [...looks, speak, new Set(spoken.filter(({ isJustThose }) => isJustThose).map(({ id }) => id))];
  const read = ahead?.to === null && !ahead.areGoals && looks.length > 0 ? looks : [...looks, speak];
  const some = closest(TOLD.filter(({ id }) => read.some((ids) => ids.has(id))), having, TOLD.length).map((one) => ({ ...one, speaksOf: spoken.find(({ id }) => id === one.id) }));
  return (await whichTell(assistant, question, some, ahead && { today: ASKED_ON, ahead })).flatMap((one) => {
    const its = TOLD.find(({ id }) => id === one.id);
    return its ? [{ date: its.date, words: quoteOf(its.text, one.words, question), isDay: wasThatDay(one, its, question, { unknown: [], names: [], did: "anything" }) }] : [];
  });
}

/** What is wrong with what is shown. */
export function wrongInWords(got: readonly ShownInWords[], { from, says, isDay }: TrialInWords): string[] {
  const [first] = got;
  if (from === null) return first ? [`"${first.words}" is no answer to that`] : [];
  const its = got.find(({ date }) => date === from);
  if (!its) return [first ? `it is not in "${first.words}"` : "nothing was picked out"];
  return [
    ...(says && !its.words.toLowerCase().includes(says.toLowerCase()) ? [`"${its.words}" does not say ${says}`] : []),
    ...(isDay === undefined || its.isDay === isDay ? [] : [isDay ? "that was on the day of the entry" : "that was not on the day of the entry"]),
  ];
}
