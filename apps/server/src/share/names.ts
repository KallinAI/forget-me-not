import { calledBy, isAlsoAWord } from "@forget-me-not/schema";
import { otherNamesFor } from "../assist/shortNames.ts";
import { isTitle } from "../assist/relations.ts";

/**
 * All that somebody may be called on a page others get to see. The app holds
 * your words against it and says whom they name before you share them, so this
 * goes much further than looking somebody up does: "Rivera", "Danas hat",
 * "Grandmother". A name too many is soon read past. One that is missed has the
 * page say that it names nobody.
 */

/** Everything a family says for one and the same. */
const FAMILY = [
  "mom mum mam mama mamma mommy mummy mother",
  "dad daddy papa pa pop father",
  "grandma gran granny nana nan nanna grandmother grandmom grandmum oma abuela nonna",
  "grandpa gramps grandad granddad grandfather opa abuelo nonno",
].map((line) => line.split(" "));
/** Whom there is seldom more than one or two of, so that "my sister" is as good as her name. */
const IS_FAMILY = /^(?:(?:older|younger|big|little|twin|baby|half|step)[ -]?)*(?:step)?(?:mother|father|mom|mum|dad|parent|sister|brother|sibling|twin|son|daughter|kid|child|husband|wife|spouse|partner|boyfriend|girlfriend|fianc[eé]e?|ex|aunt|auntie|uncle|cousin|nephew|niece|grandson|granddaughter|godmother|godfather|godson|goddaughter|roommate|flatmate|housemate|landlord|landlady|boss|therapist)(?:-in-law)?$/iu;
const WHICH = ["", "big ", "little ", "older ", "younger ", "baby ", "twin ", "dear "];

/** What stands in a name and is none: "Omar from work", "Neighbor Bob", "Ludwig van Dijk". */
const NO_NAME = new Set("old big little young the and of from at in for with next door my our van von der den de del della di da la le el al bin ibn neighbor neighbour work office gym school church band club team college uni bus downstairs upstairs jr sr ii iii".split(" "));
/** Last names that a walk or a dinner is full of. They count behind "Ms." only. */
const LAST_AND_WORD = new Set(
  "baker banks barber bell best bird bishop black blue bloom bond book bridge bridges brook brooks brown bush butcher butler carpenter carter case cash church coffee cook cooper cross day diamond english farmer field fields fish fisher ford forest foster fox french friend frost garden gardener gold golden good green guy hall hill hills house hunt hunter judge key king kitchen knight lake lamb land lane law light little long lord love low man marsh mason may miller mills moon moss north page park parks pepper piper pool pope porter potter power powers price rice rich ring rivers road rock root rose sharp shore short silver singer small smart snow south spring star steel stone storm street strong summers sweet swift table tanner taylor tower town turner wall walker ward waters wave weaver west white wild winter winters wise wolf wood woods young".split(" "),
);
const BEFORE = ["Mr", "Mrs", "Ms", "Miss", "Mx", "Dr", "Prof", "Professor", "Coach"].flatMap((title) => (title.length < 5 ? [title, `${title}.`] : [title]));

/** "Danas hat", "the Riveras", "the Lopezes". */
const withS = (name: string) => (/(?:[sxz]|ch|sh)$/i.test(name) ? [name, `${name}es`] : [name, `${name}s`]);

function waysToSay(name: string): string[] {
  const its = name.trim().split(/\s+/);
  let isTheirs = false;
  const found = its.flatMap((written, at) => {
    const word = written.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "").replace(/['’]s$/u, "");
    // "Theo's Dad" is not yours.
    const family = isTheirs ? undefined : FAMILY.find((names) => names.includes(word.toLowerCase()));
    if (/['’]s$/u.test(written)) isTheirs = true;
    if (family) return family;
    if (word.length < 2 || NO_NAME.has(word.toLowerCase()) || isTitle(word) || (its.length > 1 && !/^\p{Lu}/u.test(word)) || FAMILY.some((names) => names.includes(word.toLowerCase()))) return [];
    if (at > 0 && LAST_AND_WORD.has(word.toLowerCase())) return BEFORE.map((title) => `${title} ${word}`);
    if (isAlsoAWord(word)) return [word, ...otherNamesFor(word)];
    return [...withS(word), ...(at > 0 && !isTitle(its[0] ?? "") ? [] : otherNamesFor(word))];
  });
  return [...calledBy(name), ...found];
}

/** `data` is what the log says of them. An author goes by the whole name only: "Octavia's Diner" is not called after her. */
export function waysToCall({ name, aliases, data }: { name: string; aliases: readonly string[]; data: Record<string, unknown> }): string[] {
  const names = [name, ...aliases];
  if (data.public === true) return names.filter((its) => /\s/.test(its.trim()));
  const { relationship } = data;
  const who = typeof relationship === "string" && IS_FAMILY.test(relationship.trim()) ? relationship.trim().toLowerCase() : null;
  const theirs = who === null ? [] : WHICH.flatMap((which) => [`my ${which}${who}`, `our ${which}${who}`]);
  return [...new Set([...names.flatMap(waysToSay), ...theirs])];
}
