import { listedNames, type ReadLink, saidWho, type WhoItIs } from "@forget-me-not/schema";
import type { StoredExchange } from "../db/schema.ts";
import { isCalledAfter, OF_THEIRS } from "./calledAfter.ts";
import { type Named, namesOf } from "./fromPhotos.ts";
import { answerTo, eachOf, withTitle } from "./longNote.ts";
import { literally, norm, SMALL, words } from "./match.ts";
import { isAnotherOne, isCrowd, isMachine, isPet, isSchool, isTheCar, isTheirs, mayBePet, withCapitals } from "./oldNoteRules.ts";
import { wordsOf } from "./pieces.ts";
import type { Assistant, AssistantRequest } from "./provider.ts";
import { asker } from "./read.ts";
import { isFamily, isTitle, relationSaid, withoutRelation } from "./relations.ts";

/**
 * Everybody a note names is on its entry, whether they were there or not:
 * whoever a present is for, somebody in a plan or a memory, the author of a
 * book. Who was there is worked out elsewhere (oldNote.ts). Whoever is left
 * after that is `mentioned`, which counts in no "when did I last see them".
 *
 * A model lists the names and says for each who that is, since "Claire" may be
 * a friend or somebody on a show. What it says is held against the note's own
 * words, and nobody is there who is not in them.
 */

const EVERYBODY = `Someone wrote a note about their day. List the name of every person in it, as the note writes it, in the order they come up. Family without a name counts too: "mom", "my brother". So does everyone famous: an author, an actor, a singer, an athlete. Go through the note from the first word to the last, so that nobody is left out. Leave out places, titles, and groups like "the kids".`;

const WHO = `Someone wrote a note about their day. After it come names from it, numbered. Say for each one who or what that is.

- words: the words of the note that tell of them, copied.
- is:
  - famous: a name that most people have heard, or that belongs on a cover, a stage or a screen: an author, actor, singer, composer, athlete, politician or somebody from history. The writer knows of them and has never met them, whatever the note says of them.
  - someone they know: anybody from the writer's own life: family, a friend, somebody at work or at school, a teacher, a neighbor, a doctor, and whoever those talk about.
  - a character: made up, somebody in a film, a show, a book, a play or a game.
  - an animal: a dog, a cat or another pet.
  - no person: a shop, a restaurant, a company, a band, a place, a title or a group.`;

/** Asked about a name that a title has too. In `WHO` "Ted Lasso" is as famous as whoever plays him. */
const TITLE_OR_WHO = `Someone wrote a note about their day. After it come names from it, numbered. Each is either a real person, or what a book, a film, a show, an album or a game is called. Say for each one which of the two it is.

- words: the words of the note that tell of it, copied.
- is:
  - famous: a real person: who wrote it, sings it, plays it or stands on the stage. "Read some Virginia Woolf" and "listened to Nina Simone" name a person.
  - no person: a title, also when it is the name of somebody in the story. "Watched Forrest Gump" and "started Anna Karenina" name a film and a book.`;

export const everybodyRequest = (told: string): AssistantRequest => ({ shape: "names", instructions: EVERYBODY, text: `<note>\n${told}\n</note>` });
const asksWho = (instructions: string) => (told: string, names: readonly string[]): AssistantRequest => ({
  shape: "who",
  instructions,
  text: `<note>\n${told}\n</note>\n<names>\n${names.map((name, at) => `${at + 1}. ${name}`).join("\n")}\n</names>`,
});
export const whoRequest = asksWho(WHO);
export const titleOrWhoRequest = asksWho(TITLE_OR_WHO);

const PRONOUNS = new Set("i me my mine myself we us our you your he him his she her hers they them their it its who whom someone somebody anyone anybody everyone everybody nobody one ones".split(" "));
/** "Got falafel after n talked": a letter for somebody named already, or for "and". */
const IS_A_LETTER = /^\p{Ll}\.?$/u;
/** The words of a text, also without the "s" of a note that has no apostrophes: "hugos mom". */
const wordsIn = (text: string) => new Set(words(text).flatMap((word) => [word, word.replace(/s$/, "")]));

/** A line of a list without what only says who somebody is. */
const bareName = (name: string) => withoutRelation(name.trim().replace(/['’]s?$/u, "").replace(/[.,:;!?]+$/u, ""));

/** The names in one line of a list. "Hugo's mom" has Hugo's name in it and not hers, and "Dana's boyfriend Rob" has two. */
function namesFrom(listed: string): string[] {
  return listed
    .replace(/["“”()[\]]/g, " ")
    .split(/\s*(?:,|;|\/|&|\+|\band\b)\s*/iu)
    .flatMap((one) => {
      const [, owner, whose = ""] = /^(.+?)['’]s?\s+(.+)$/u.exec(one.trim()) ?? [];
      if (!owner) return [bareName(one)];
      // Somebody else's aunt Carol is not yours.
      const theirs = bareName(whose).replace(/^\p{Ll}\S*\s+(?=\p{Lu})/u, "");
      return [bareName(owner), isFamily(theirs) ? "" : theirs];
    });
}

/** Names whose last s is their own. */
const OWN_S = new Set(
  "agnes alexis amos anders andreas angus atlas atticus augustus bess carlos cass charles chris claus columbus cornelius cyrus darius demetrius dennis des dolores doris elias ellis enis frances francis giles gladys gus hans hayes hughes ignatius ines inês inés iris isis jacques james jens jess jesus joss jules julius kostas klaus lars les lewis lois louis lucas luis lukas mags marcos marcus maris markus marius mathias matias mattias matthias mavis miles mills moses moss nicholas nicolas niklas nikos nils octavius otis phyllis pius rex rhys ross rufus russ silas stavros tess thaddeus thomas titus tobias travis ulises ulysses wes willis yannis".split(" "),
);
/** "Tamika" for the "tamikas" of "tamikas recital", in a note that leaves out every apostrophe. */
function withoutTheirS(name: string, text: string, people: readonly Named[]): string {
  const bare = name.replace(/s$/i, "");
  const last = words(name).at(-1) ?? "";
  if (bare === name || last.length < 4 || last.endsWith("ss") || OWN_S.has(last) || /\p{L}['’]s(?!\p{L})/iu.test(text)) return name;
  const isMine = (one: string) => people.some((person) => namesOf(person).some((other) => norm(other) === norm(one)));
  if (isMine(name)) return name;
  const its = literally(name);
  const isTheirs = new RegExp(`(?<!\\p{L})${its}\\s+${OF_THEIRS}(?!\\p{L})|\\b(?:at|(?:went|go|goes|going|gone|headed|drove|walked|biked|over|back|round|around) to|(?:home|back) from)\\s+${its}(?=\\s*(?:[.,;:!?)]|$)|\\s+(?:for|after|before|until|till|til|last|this|tonight|today|again|n|and)\\b)`, "iu").test(text);
  return isMine(bare) || isTheirs || new RegExp(`(?<![\\p{L}'’])${literally(bare)}(?![\\p{L}'’])`, "iu").test(text) ? bare : name;
}

/** A name as the note has it, or nothing when it is nobody to look up later. */
function asNamed(name: string, text: string, people: readonly Named[]): string | null {
  if (name === "" || PRONOUNS.has(norm(name)) || IS_A_LETTER.test(name)) return null;
  const isMine = people.some((person) => namesOf(person).some((other) => norm(other) === norm(name)));
  if (!isMine && (isCrowd(name) || isPet(name, text) || isTheCar(name, text) || isMachine(name, text) || isSchool(name, text))) return null;
  // "Priya is calling her mom": that is not yours. Nor is another Omar the one you know, and an entry cannot say which of them it means.
  if ((isFamily(name) && isTheirs(name, text)) || (isAnotherOne(name, text) && mayBeInLog(name, people))) return null;
  const there = wordsIn(text);
  const its = name.split(/\s+/);
  // The model finishes a name now and then: only what stands in the note is said.
  const said = its.filter((word) => words(word).every((one) => there.has(one)));
  const isNobody = said.length === 0 || said.every((word) => isTitle(word) || SMALL.has(norm(word)));
  if (isNobody && !isFamily(said.join(" "))) return null;
  return withCapitals(withTitle(withoutTheirS(said.join(" "), text, people), text)).replace(/^\p{Ll}/u, (letter) => letter.toUpperCase());
}

const isPartOf = (short: string, long: string) => words(short).length > 0 && words(short).every((word) => words(long).includes(word));
/** Whether two names in one note are of one person: "Sam" and "Sam Okafor". */
export const isSameName = (one: string, other: string) => isPartOf(one, other) || isPartOf(other, one);

/** Everybody on a list, once and by the longest name they have in it. */
export function everybodyOn(listed: readonly string[], text: string, people: readonly Named[]): string[] {
  const names = [...new Map(listed.flatMap(namesFrom).flatMap((name) => asNamed(name, text, people) ?? []).map((name) => [words(name).join(" "), name])).values()];
  return names.filter((name) => names.filter((other) => other !== name && isPartOf(name, other)).length !== 1);
}

/** "Mags" for the "Mag" of "told mags about the leak", where an s was taken for the one in "hugos mom". */
function withItsS(name: string, named: readonly NamedPerson[], text: string): string {
  const there = new Set(words(text));
  const isIn = (one: string) => words(one).every((word) => there.has(word));
  return (!isIn(name) && named.find((one) => isIn(one.name) && words(one.name).map((word, at) => (words(name)[at] === word ? word : word.replace(/s$/, ""))).join(" ") === words(name).join(" "))?.name) || name;
}

/** Somebody a note names. */
export interface NamedPerson {
  name: string;
  /** Known to everybody, like the author of a book, and not to the writer. */
  isPublic: boolean;
  relationship: string | null;
}

/** Whom and what the log knows, as far as names go. */
export interface KnownNames {
  people: readonly Named[];
  places?: readonly Named[];
  /** What the books, films and the like in it are called. */
  titles?: readonly string[];
}

/** What there is on the entries of a note that somebody's name may be a part of. */
interface OnEntries {
  titles: readonly string[];
  places: readonly string[];
  dishes: readonly string[];
}

const isInLog = (name: string, people: readonly Named[]) => people.some((person) => namesOf(person).some((other) => norm(other) === norm(name)));
/** Whether the log has somebody by exactly that name, and it is more than a first name that a character could have too. */
const isSettled = (name: string, people: readonly Named[]) => isFamily(name) || (words(name).length > 1 && isInLog(name, people));

/** What people call a book or a film: all of its title, or without what comes after a colon, and without its "The". */
const asCalled = (title: string) => [title, title.split(/\s*(?::|\(|\s[-–—]\s)/)[0] ?? ""].flatMap((one) => [one, one.replace(/^(?:the|an?)\s+/i, "")]).map(words);
/** Whether a book or a film has all of a name for its title, like "Jane Eyre". `onEntry` are the titles on the entries. Nobody you know goes by it. */
const isATitle = (name: string, { people, titles = [] }: KnownNames, onEntry: readonly string[]) =>
  words(name).length > 1 && !isInLog(name, people) && [...onEntry, ...titles].flatMap(asCalled).some((title) => title.join(" ") === words(name).join(" "));
/** Whether a name that an older version put on an entry is nobody by the rules there are now. `titles` are those in the log. */
export const isNobody = (name: string, text: string, titles: readonly string[]): boolean =>
  isCrowd(name) || isTheCar(name, text) || isMachine(name, text) || isSchool(name, text) || isATitle(name, { people: [], titles }, []) || isCalledAfter(name, text, {});
const startsWith = (all: readonly string[], some: readonly string[], at: number) => some.every((word, more) => all[at + more] === word);
/**
 * Whether a name is only a part of a title: the "Harold" of "Harold and the
 * Purple Crayon" was no guest of yours. What is on the entries is a title, also
 * where you know a Harold.
 */
function isOnlyTitle(name: string, text: string, { people, titles = [] }: KnownNames, onEntry: readonly string[]): boolean {
  const its = words(name);
  const longer = (isInLog(name, people) ? onEntry : [...onEntry, ...titles]).flatMap(asCalled).filter((title) => title.length > its.length && title.some((_, at) => startsWith(title, its, at)));
  const told = wordsOf(text);
  const inTitle = new Set(longer.flatMap((title) => told.flatMap((_, at) => (startsWith(told, title, at) ? title.map((_, more) => at + more) : []))));
  const stands = told.flatMap((_, at) => (its.length > 0 && (startsWith(told, its, at) || startsWith(told, [...its.slice(0, -1), `${its.at(-1)}s`], at)) ? [at] : []));
  return stands.length > 0 && stands.every((at) => inTitle.has(at));
}

/** Who signed your copy was there, however famous. */
const metThem = (name: string, text: string) => new RegExp(`\\b(?:signed (?:my|our)|shook (?:my|our) hand|hugged (?:me|us)|(?:met|hugged|(?:talk|chatt|spok)\\p{L}* (?:to|with)|(?:selfie|photo|picture) with) (?:${literally(name)}|${literally(name.trim().split(/\s+/)[0] ?? name)}))(?!\\p{L})`, "iu").test(text);

/** Everybody a note names, apart from characters and animals, and what the model made of every name on its list. Fails with an AssistantProblem. */
async function whoIsNamed(assistant: Assistant, text: string, log: KnownNames, transcript: StoredExchange[], { titles, places, dishes }: OnEntries): Promise<{ named: NamedPerson[]; said: ReadonlyMap<string, WhoItIs> }> {
  if (text.trim() === "") return { named: [], said: new Map() };
  const { people } = log;
  const listed = (await answerTo(assistant, everybodyRequest(text), listedNames, transcript))?.names ?? [];
  const names = everybodyOn(listed, text, people).filter((name) => !isOnlyTitle(name, text, log, titles) && !isCalledAfter(name, text, { places, dishes, known: log.places, people }));
  const whoAre = async (request: typeof whoRequest, names: readonly string[]) =>
    new Map<string, WhoItIs>((await eachOf(names, async () => (await asker(assistant, transcript).ask(request(text, names), saidWho)).reply.people)).map(([name, { is }]) => [name, is]));
  const said = await whoAre(whoRequest, names.filter((name) => !isSettled(name, people)));
  // "Started Jane Eyre" names a book, and "read some Mary Oliver" whoever wrote it.
  const asTitles = names.filter((name) => isATitle(name, log, titles));
  const inPerson = await whoAre(titleOrWhoRequest, asTitles.filter((name) => said.get(name) === "famous"));
  const named = names.flatMap((name) => {
    if (asTitles.includes(name) && inPerson.get(name) !== "famous") return [];
    const relationship = relationSaid(name, text);
    const is = said.get(name) ?? (isSettled(name, people) || relationship !== null ? "someone they know" : null);
    return is === "famous" || is === "someone they know" ? [{ name, isPublic: is === "famous" && relationship === null, relationship }] : [];
  });
  return { named, said };
}

/** Whether the log may have somebody by a name: "Sam" is Sam Okafor. */
const mayBeInLog = (name: string, people: readonly Named[]) =>
  people.some((person) => namesOf(person).some((other) => norm(other) === norm(name) || (words(other)[0] === words(name)[0] && (words(other).length === 1 || words(name).length === 1))));

/**
 * Whether somebody whom the reading has at your side was not there, going by
 * who that is: a film was on, a singer was on the stage, and a cat is nobody.
 * Of hundreds of people who were there the model took none for a character, a
 * few friends for somebody famous of the same first name, and a small child for
 * an animal. So those two take more than its word.
 */
function wasNotThere({ role, name }: ReadLink, text: string, log: KnownNames, onEntry: readonly string[], said: ReadonlyMap<string, WhoItIs>): boolean {
  if (role !== "with") return false;
  if (isATitle(name, log, onEntry) || isOnlyTitle(name, text, log, onEntry)) return true;
  if (mayBeInLog(name, log.people)) return false;
  const is = [...said].find(([one]) => norm(one) === norm(name))?.[1];
  if (is === undefined || relationSaid(name, text) !== null) return false;
  if (is === "famous") return words(name).length > 1 && !metThem(name, text);
  return is === "an animal" ? mayBePet(name, text) : is === "a character" || is === "no person";
}

/** Whether some words name somebody. */
export const isNamedIn = (text: string, name: string): boolean => {
  const there = wordsIn(text);
  return words(name).length > 0 && words(name).every((word) => there.has(word));
};

/** Puts everybody a note names on the entries whose words name them, next to whoever was there. Fails with an AssistantProblem. */
export async function mentionParts(assistant: Assistant, text: string, parts: readonly { words: string; links: ReadLink[] }[], log: KnownNames, transcript: StoredExchange[] = []): Promise<void> {
  if (parts.length === 0) return;
  const { people } = log;
  const its = (part: (typeof parts)[number]) => part.links.filter(({ kind }) => kind === "person");
  // Entries that share a sentence do not say which of them it names somebody for.
  const isShared = parts.length > 1 && parts.some((part) => part.words === "");
  // "Madison to Minneapolis": you were there, and there is nobody called that unless the note says it once more.
  const towns = parts.flatMap(({ links }) => links.filter(({ isTown }) => isTown));
  const isTown = (name: string) => towns.some((town) => norm(town.name) === norm(name)) && (text.match(new RegExp(literally(name), "giu"))?.length ?? 0) < 2;
  const onEntry = (kind: ReadLink["kind"]) => parts.flatMap(({ links }) => links.filter((link) => link.kind === kind).map(({ name }) => name));
  const { named: all, said } = await whoIsNamed(assistant, text, log, transcript, { titles: onEntry("work"), places: onEntry("place"), dishes: onEntry("dish") });
  const named = all.filter(({ name }) => !isTown(name));
  for (const { links } of parts) links.splice(0, links.length, ...links.filter((link) => link.kind !== "person" || !wasNotThere(link, text, log, onEntry("work"), said)));
  for (const link of parts.flatMap(its)) {
    link.name = withItsS(withoutTheirS(link.name, text, people), named, text);
    const relationship = relationSaid(link.name, text) ?? named.find(({ name }) => isSameName(name, link.name))?.relationship;
    if (relationship) link.relationship = relationship;
  }
  for (const { name, isPublic, relationship } of named) {
    if (isShared && parts.some((part) => its(part).some((link) => isSameName(link.name, name)))) continue;
    const telling = parts.filter((part) => isNamedIn(part.words, name));
    for (const part of telling.length > 0 ? telling : isShared ? parts.slice(0, 1) : []) {
      if (its(part).some((link) => isSameName(link.name, name))) continue;
      part.links.push({ role: "mentioned", kind: "person", name, medium: null, detail: {}, ...(isPublic ? { isPublic } : {}), ...(relationship ? { relationship } : {}) });
    }
  }
}
