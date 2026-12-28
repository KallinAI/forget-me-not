import type { ReadLink } from "@forget-me-not/schema";
import { describe, expect, it } from "vitest";
import { everybodyOn, isNobody, mentionParts, titleOrWhoRequest } from "../src/assist/mentioned.ts";
import { TRIAL_NAMED, wrongInNamed } from "../src/assist/namedTrial.ts";
import type { Assistant, AssistantRequest } from "../src/assist/provider.ts";
import { barely, relationSaid, whoSaid, withoutRelation } from "../src/assist/relations.ts";

const person = (name: string, ...aliases: string[]) => ({ name, aliases });

describe("somebody whom an older version put on an entry", () => {
  const titles = ["Bel Canto", "Harold and the Purple Crayon", "Jane Eyre: An Autobiography"];

  it("is nobody when that is a whole group, a program or a title", () => {
    for (const [name, text] of [["Hollis gang", "Potluck with the Hollis gang"], ["Bel Canto", "Finally started Bel Canto"], ["Jane Eyre", "Jane Eyre is long"], ["ChatGPT", "ChatGPT wrote me a packing list"], ["Wexcombe", "Kites in Wexcombe's parking lot"]] as const)
      expect(isNobody(name, text, titles), name).toBe(true);
  });

  it("is somebody otherwise", () => {
    for (const [name, text] of [["Hollis", "Potluck with Hollis"], ["Harold", "Harold came by"], ["Dana Whitfield", "Kites with Dana Whitfield"], ["Virginia Woolf", "Read some Virginia Woolf"]] as const)
      expect(isNobody(name, text, titles), name).toBe(false);
  });
});

describe("the names on a list of everybody in a note", () => {
  const all = (text: string, listed: string[], people = [person("Dana Whitfield")]) => everybodyOn(listed, text, people);

  it("leaves out what only says who somebody is", () => {
    expect(all("My cousin Thaddeus called, and our director, Benedikt.", ["my cousin Thaddeus", "our director Benedikt"])).toEqual(["Thaddeus", "Benedikt"]);
    expect(all("Went to see my aunt Noreen and Coach Bill.", ["my aunt Noreen", "Coach Bill"])).toEqual(["Aunt Noreen", "Coach Bill"]);
    expect(all("told mags to call my sister lena", ["mags", "my sister lena"])).toEqual(["Mags", "Lena"]);
  });

  it("takes a name out of what belongs to somebody", () => {
    expect(all("Hugo's mom texted.", ["Hugo's mom"])).toEqual(["Hugo"]);
    expect(all("hugos mom texted", ["hugo's mom"])).toEqual(["Hugo"]);
    expect(all("Dana's boyfriend Rob is nice.", ["Dana's boyfriend Rob"])).toEqual(["Dana", "Rob"]);
    expect(all("Found Grandma Inez's rolling pin and Tobias' skates.", ["Grandma Inez's", "Tobias'"])).toEqual(["Grandma Inez", "Tobias"]);
  });

  it("knows whose something is in a note that leaves out every apostrophe", () => {
    expect(all("went to tamikas recital, she was so good", ["tamikas"])).toEqual(["Tamika"]);
    expect(all("watched the game at tundes, he made suya", ["tundes"])).toEqual(["Tunde"]);
    expect(all("ploys new place is huge. same couch as ploy", ["ploys"])).toEqual(["Ploy"]);
    expect(all("dont forget the thing danas doing", ["danas"], [person("Dana")])).toEqual(["Dana"]);
    // An s of their own stays, and so does one that may be.
    expect(all("chris birthday was at james place", ["chris", "james"])).toEqual(["Chris", "James"]);
    expect(all("texted mags and brooks", ["mags", "brooks"])).toEqual(["Mags", "Brooks"]);
    expect(all("Lunch at Hopkins, by Dana's office.", ["Hopkins"])).toEqual(["Hopkins"]);
  });

  it("has nobody without a name, but family", () => {
    expect(all("My brother and the kids came, Mom too. Santa is next.", ["my brother", "the kids", "Mom", "Santa"])).toEqual(["Mom"]);
    expect(all("She told me that everyone left, and then n came", ["She", "me", "everyone", "n"])).toEqual([]);
    expect(all("mom called", ["mom"])).toEqual(["Mom"]);
    expect(all("Played cards with two brothers from Omaha, a couple of their cousins and 3 students.", ["two brothers", "a couple of their cousins", "3 students"])).toEqual([]);
  });

  it("does not take somebody else's mother for yours", () => {
    const mine = [person("Dad"), person("Mom"), person("Dana Whitfield")];
    expect(all("Anselm carved a spoon for his dad, and Priya is calling her mom.", ["Anselm", "his dad", "Priya", "her mom"], mine)).toEqual(["Anselm", "Priya"]);
    expect(all("Dana's mom sent plums.", ["Dana", "mom"], mine)).toEqual(["Dana"]);
    expect(all("Dad came along, and Priya brought her dad's canoe.", ["Dad", "Priya", "her dad"], mine)).toEqual(["Dad", "Priya"]);
    expect(all("Priya told her mom about the kiln.", ["Priya", "mom"], mine)).toEqual(["Priya"]);
    // One with a name of her own is somebody, whoever's aunt she is.
    expect(all("Priya is calling her Aunt Wendeline.", ["Priya", "Aunt Wendeline"], mine)).toEqual(["Priya", "Aunt Wendeline"]);
    for (const text of ["That's Mom's lamp.", "It's Mom's turn with the canoe.", "Told her Mom was right."]) expect(all(text, ["Mom"], mine), text).toEqual(["Mom"]);
  });

  it("does not take somebody for yours who only has the same name", () => {
    const mine = [person("Omar Haddad"), person("Dana Whitfield")];
    for (const text of ["The new coxswain is called Omar, too.", "There is another Omar in the choir now.", "A different Omar answered the phone.", "The ferryman's name is also Omar.", "Our new beekeeper is also named Omar."]) {
      expect(all(text, ["Omar"], mine), text).toEqual([]);
      // Where you know none, he is somebody new.
      expect(all(text, ["Omar"]), text).toEqual(["Omar"]);
    }
    for (const text of ["Omar also came.", "Told Omar about another Omar.", "Another Omar classic: he fell into the canal.", "One more Omar story for the choir."]) expect(all(text, ["Omar"], mine), text).toEqual(["Omar"]);
  });

  it("has everybody once, by the longest name", () => {
    expect(all("Lunch with Sam Okafor. Sam was late.", ["Sam Okafor", "Sam"])).toEqual(["Sam Okafor"]);
    expect(all("Sam Okafor and Sam Rivera both came. Sam paid.", ["Sam Okafor", "Sam Rivera", "Sam"])).toEqual(["Sam Okafor", "Sam Rivera", "Sam"]);
    expect(all("Sam and Dana came.", ["Sam and Dana", "Dana"])).toEqual(["Sam", "Dana"]);
  });

  it("has nobody who is all of them, a program or a school", () => {
    expect(all("Potluck with the Hollis gang and Omar's crew.", ["the Hollis gang", "Omar's crew", "Omar"])).toEqual(["Omar"]);
    expect(all("ChatGPT wrote the first draft and Copilot the rest.", ["ChatGPT", "Copilot"])).toEqual([]);
    // Someone may be called like one.
    expect(all("Claude turned my recipes into code.", ["Claude"])).toEqual([]);
    expect(all("Claude brought the good cheese.", ["Claude"])).toEqual(["Claude"]);
    expect(all("Alexa brought her code of conduct along.", ["Alexa"], [person("Alexa")])).toEqual(["Alexa"]);
    expect(all("A flea market in Wexcombe's parking lot, then coffee at Hollis's.", ["Wexcombe", "Hollis"])).toEqual(["Hollis"]);
  });

  it("keeps to what stands in the note", () => {
    expect(all("Reading Octavia again.", ["Octavia Butler", "Toni Morrison"])).toEqual(["Octavia"]);
    expect(all("Pastor Jim read it out.", ["Jim"])).toEqual(["Pastor Jim"]);
    expect(all("Walked Pepper round the pond, and then Miso the cat sat on me.", ["Pepper", "Miso"])).toEqual([]);
  });
});

describe("who somebody is to you", () => {
  it.each([
    ["Thaddeus", "My cousin Thaddeus would laugh.", "cousin"],
    ["Magda", "Called my sister Magda and she was at the pool.", "sister"],
    ["Benedikt", "Our director, Benedikt, keeps quoting plays.", "director"],
    ["Lena", "Met my best friend Lena at the pier.", "best friend"],
    ["Gareth", "We complained about Gareth, who is our boss.", "boss"],
    ["Imani", "Imani (my neighbor) had the key.", "neighbor"],
    ["Omar", "omar, my old roommate, was there", "old roommate"],
    ["Ines", "Ines is my mother-in-law now!", "mother-in-law"],
    ["Dana", "Dana, my brother and I went.", null],
    ["Adaeze", "Her sister Adaeze is getting married.", null],
    ["Sam", "Sam and my cousin came.", null],
    ["Sam", "My cousin and Sam came.", null],
  ])("%s in: %s", (name, text, right) => {
    expect(relationSaid(name, text)).toBe(right);
  });

  it("takes what is not part of a name off it", () => {
    expect(withoutRelation("my cousin Thaddeus")).toBe("Thaddeus");
    expect(withoutRelation("Uncle Ben")).toBe("Uncle Ben");
    expect(withoutRelation("a guy named Walt")).toBe("Walt");
    expect(withoutRelation("my brother")).toBe("");
    expect(withoutRelation("dad")).toBe("dad");
    expect(withoutRelation("Dr. Amara Osei")).toBe("Dr. Amara Osei");
  });

  it.each([
    ["Mirela Sands", "Mirela Sands", null],
    ["mirela sands", "mirela sands", null],
    ["my roommate", null, "roommate"],
    ["coworker", null, "coworker"],
    ["a friend from college", null, "friend from college"],
    ["Omar Haddad, my old roommate", "Omar Haddad", "old roommate"],
    ["That's Omar Haddad.", "Omar Haddad", null],
    ["my friend Omar Haddad", "Omar Haddad", "friend"],
    ["Omar from work", "Omar", "from work"],
    ["Omar Haddad (Dana's brother)", "Omar Haddad", "Dana's brother"],
    ["he's my dentist", null, "dentist"],
    // The way a phone writes it, with a capital in front.
    ["Coworker", null, "coworker"],
    ["Friend from college", null, "friend from college"],
    ["Someone from work", null, "from work"],
    ["somebody I know from the gym", null, "from the gym"],
    ["work", null, "from work"],
    ["Church", null, "from church"],
    ["next door", null, "next door"],
    ["The guy from the gym", null, "guy from the gym"],
    ["Met them at a wedding", null, "met them at a wedding"],
    ["we used to live together", null, "we used to live together"],
    ["omar from work", "omar", "from work"],
    ["my cousin theo", "theo", "cousin"],
    ["Theo who lives next door", "Theo", "who lives next door"],
    ["An Nguyen", "An Nguyen", null],
    ["Will Moss", "Will Moss", null],
    ["Dr. Osei", "Dr. Osei", null],
    ["Mary Anne O'Dell", "Mary Anne O'Dell", null],
    // What comes before a name and is none.
    ["Maybe Dana", "Dana", null],
    ["I think it's Dana Whitfield", "Dana Whitfield", null],
    ["Dana?", "Dana", null],
    ["not sure, maybe Dana from work", "Dana", "from work"],
    ["dunno, the guy from the gym", null, "guy from the gym"],
    ["Yes, my neighbor", null, "neighbor"],
    // In a whole sentence.
    ["Kit is Katharina Moll, our landlady", "Katharina Moll", "landlady"],
    ["Kit's a friend from choir", "Kit", "friend from choir"],
    ["Kit is short for Katharina Moll", "Katharina Moll", null],
    ["Katharina Moll is our landlady.", "Katharina Moll", "landlady"],
    ["Kit is a potter in that documentary.", "Kit", "potter in that documentary"],
    ["Katharina Moll, our landlady, a potter and a very good cook", "Katharina Moll", "landlady, a potter and a very good cook"],
    ["Mirela, Mirela Sands", "Mirela Sands", null],
    ["J. Moll", "J. Moll", null],
  ])("reads the answer %s", (answer, name, relationship) => {
    expect(whoSaid(answer)).toEqual({ name, relationship, also: [], more: null });
    expect(barely(answer)).toBe(null);
  });

  it.each<[string, Partial<ReturnType<typeof whoSaid>>]>([
    ["Katharina Moll, our landlady. Whenever I write Kit I mean her.", { name: "Katharina Moll", relationship: "landlady" }],
    ["Katharina Moll. Everybody calls her Kit or Kitty.", { name: "Katharina Moll", also: ["Kit", "Kitty"] }],
    ["Katharina Moll aka Kit", { name: "Katharina Moll", also: ["Kit"] }],
    ['She goes by "kit", but her name is Katharina Moll', { name: "Katharina Moll", also: ["kit"] }],
    ["My landlady. Her name is Katharina Moll.", { name: "Katharina Moll", relationship: "landlady" }],
    ["Katharina Moll. She is our landlady. She has two parrots, and Dr. Osei is her brother.", { name: "Katharina Moll", relationship: "landlady", more: "She has two parrots, and Dr. Osei is her brother." }],
  ])("reads all of %s", (answer, says) => {
    expect(whoSaid(answer)).toEqual({ name: null, relationship: null, also: [], more: null, ...says });
  });

  it.each(["no idea", "No idea!", "idk", "IDK who that is", "dunno", "not sure", "Not sure who that was", "I don't know", "i dont remember", "can’t remember", "no clue, sorry", "I forgot", "who knows", "??", "...", "never mind"])("knows that %s is no answer", (answer) => {
    expect(barely(answer)).toBe("unknown");
  });

  it.each(["yes", "Yep", "no", "nope", "her", "Him.", "them", "someone", "Somebody I know", "that one", "someone else", "a person"])("does not take %s for somebody", (answer) => {
    expect(barely(answer)).toBe("nothing");
  });

  it.each(["me", "That's me", "nobody", "No one"])("knows that %s is nobody to keep", (answer) => {
    expect(barely(answer)).toBe("nobody");
  });

  it.each([
    "my car",
    "It's our car",
    "that's my old van",
    "Pearl is my car.",
    "our cat",
    "the neighbor's cat",
    "Omar's dog",
    "a dog we met on the jetty",
    "a restaurant",
    "It's a restaurant on Clark",
    "a coffee shop downtown",
    "The bakery next door",
    "a Mexican restaurant",
    "just a shop",
    "no, it's a band",
    "a band we saw",
    "a character in the book",
    "a fictional character",
    "a board game",
    "a book",
    "my robot vacuum",
    "an app",
    "a street",
    "not a person",
    "It isn't a person",
    "Not a real person, a chatbot",
    "nobody, it's a store",
  ])("knows that %s is no person", (answer) => {
    expect(barely(answer)).toBe("nobody");
  });

  it.each([
    "a guy from the restaurant",
    "our dog walker",
    "the shop owner",
    "the owner of the bakery",
    "my car guy",
    "somebody from the gym",
    "the band's singer",
    "a singer in a band",
    "Omar's boat partner",
    "from the book club",
    "from church",
    "my school friend",
    "the store manager",
    "from the choir",
    "Dana from the bakery",
    "Kit Marsh",
    "someone at the garage",
    "the vet",
    "the bar's owner",
    "a friend with a boat",
    "not somebody I know",
  ])("takes %s for a person", (answer) => {
    expect(barely(answer)).toBe(null);
  });
});

/** A model that does as it is told: it finds everybody a trial note has written beside it, and what else it was told to say. */
const perfect = (right: Record<string, "famous" | "someone they know" | "a character" | "an animal" | "no person">): Assistant & { asked: AssistantRequest[] } => {
  const asked: AssistantRequest[] = [];
  return {
    provider: "test",
    model: "test",
    asked,
    async extract(request) {
      asked.push(request);
      if (request.shape === "names") return { value: { names: Object.keys(right) }, model: null, usage: null };
      const names = [...request.text.matchAll(/^(\d+)\. (.+)$/gm)];
      return { value: { people: names.map(([, number, name = ""]) => ({ number: Number(number), words: name, is: Object.entries(right).find(([one]) => one.toLowerCase().includes(name.toLowerCase()) || name.toLowerCase().includes(one.toLowerCase()))?.[1] ?? "no person" })) }, model: null, usage: null };
    },
  };
};
const link = (role: ReadLink["role"], name: string): ReadLink => ({ role, kind: "person", name, medium: null, detail: {} });

describe("everybody a note names", () => {
  it.each(TRIAL_NAMED.map((trial) => [trial.text, trial] as const))("%s", async (text, trial) => {
    const names = trial.right.filter((line) => !line.startsWith("?")).map((line) => ({ name: line.replace(/^with /, "").replace(/\s*\*$/, ""), isPublic: line.endsWith("*"), there: line.startsWith("with ") }));
    const part = { words: text, links: names.filter(({ there }) => there).map(({ name }) => link("with", name)) };
    await mentionParts(perfect(Object.fromEntries(names.map(({ name, isPublic }) => [name, isPublic ? "famous" : "someone they know"]))), text, [part], { people: [] });
    expect(wrongInNamed(part.links, trial).wrong).toEqual([]);
  });

  it("puts nobody made up, no dog and no shop on an entry", async () => {
    const text = "Watched Fleabag with Pepper asleep on me. Claire is the best one. Then a slice at Sal's.";
    const part = { words: text, links: [] as ReadLink[] };
    await mentionParts(perfect({ Claire: "a character", Pepper: "an animal", "Sal's": "no person" }), text, [part], { people: [] });
    expect(part.links).toEqual([]);
  });

  it("does not take a title for somebody", async () => {
    const all = async (text: string, listed: string[], { read = [], titles = [], people = [] }: { read?: string[]; titles?: string[]; people?: string[] }) => {
      const part = { words: text, links: read.map((name): ReadLink => ({ role: "read", kind: "work", name, medium: null, detail: {} })) };
      await mentionParts(perfect(Object.fromEntries(listed.map((name) => [name, "someone they know"]))), text, [part], { people: people.map((name) => person(name)), titles });
      return part.links.flatMap(({ role, name }) => (role === "mentioned" ? [name] : []));
    };
    // On the entry, or in the log.
    expect(await all("Finished Jane Eyre on the porch.", ["Jane Eyre"], { read: ["Jane Eyre"] })).toEqual([]);
    expect(await all("My Olive Kitteridge fell in the bath.", ["Olive Kitteridge"], { titles: ["Olive Kitteridge: A Novel"] })).toEqual([]);
    expect(await all("Bel Canto by Ann Patchett, in one go.", ["Bel Canto", "Ann Patchett"], { read: ["Bel Canto"] })).toEqual(["Ann Patchett"]);
    // Part of one, and nowhere else in the note.
    expect(await all("Harold and the Purple Crayon, four times in a row.", ["Harold"], { read: ["Harold and the Purple Crayon"] })).toEqual([]);
    expect(await all("Harold and the Purple Crayon, read by Harold.", ["Harold"], { read: ["Harold and the Purple Crayon"] })).toEqual(["Harold"]);
    expect(await all("Harold and the Purple Crayon, four times in a row.", ["Harold"], { read: ["Harold and the Purple Crayon"], people: ["Harold"] })).toEqual([]);
    expect(await all("Lunch with Harold.", ["Harold"], { titles: ["Harold and the Purple Crayon"] })).toEqual(["Harold"]);
    // Whoever the log knows by it stays who they are, and so does somebody a book is called after.
    expect(await all("Thought of Jane Eyre from the choir.", ["Jane Eyre"], { titles: ["Jane Eyre"], people: ["Jane Eyre"] })).toEqual(["Jane Eyre"]);
    expect(await all("Emma came by with the ladder.", ["Emma"], { titles: ["Emma"] })).toEqual(["Emma"]);
  });

  it("keeps whoever wrote or sings it, where the note has their name for that", async () => {
    // Everybody has heard of Ted Lasso too, so a model says "famous" of all of them until it is asked what is a title.
    const TITLES = ["Ted Lasso", "David Copperfield"];
    const all = async (text: string, name: string, role: "read" | "watched" | "listened", titles: string[] = []) => {
      const answers = perfect({ [name]: "famous" });
      const assistant: Assistant = {
        ...answers,
        async extract(request, ...rest) {
          const isTold = request.instructions === titleOrWhoRequest("", []).instructions && TITLES.includes(name);
          return isTold ? { value: { people: [{ number: 1, words: name, is: "no person" }] }, model: null, usage: null } : answers.extract(request, ...rest);
        },
      };
      const part = { words: text, links: [{ role, kind: "work", name, medium: null, detail: {} } satisfies ReadLink] as ReadLink[] };
      await mentionParts(assistant, text, [part], { people: [], titles });
      return part.links.flatMap(({ role, name, isPublic }) => (role === "mentioned" ? [{ name, isPublic }] : []));
    };
    expect(await all("Read some Mary Oliver by the window.", "Mary Oliver", "read")).toEqual([{ name: "Mary Oliver", isPublic: true }]);
    expect(await all("Listened to Phoebe Bridgers all morning.", "Phoebe Bridgers", "listened", ["Phoebe Bridgers"])).toEqual([{ name: "Phoebe Bridgers", isPublic: true }]);
    expect(await all("Two episodes of Ted Lasso, then bed.", "Ted Lasso", "watched")).toEqual([]);
    expect(await all("Started David Copperfield on the train.", "David Copperfield", "read")).toEqual([]);
  });

  it("knows who was not there after all: on a stage, made up, or an animal", async () => {
    const all = async (text: string, there: string[], said: Parameters<typeof perfect>[0], { people = [], works = [] }: { people?: string[]; works?: string[] } = {}) => {
      const part = { words: text, links: [...there.map((name) => link("with", name)), ...works.map((name): ReadLink => ({ role: "watched", kind: "work", name, medium: null, detail: {} }))] };
      await mentionParts(perfect(said), text, [part], { people: people.map((name) => person(name)) });
      return part.links.filter(({ kind }) => kind === "person").map(({ role, name, isPublic }) => `${role} ${name}${isPublic ? " *" : ""}`);
    };
    const DANA = { Dana: "someone they know" } as const;
    expect(await all("Phoebe Bridgers by the lake with Dana, two hours and no encore.", ["Phoebe Bridgers", "Dana"], { "Phoebe Bridgers": "famous", ...DANA })).toEqual(["with Dana", "mentioned Phoebe Bridgers *"]);
    // One name alone may be anybody's, and whoever signed your copy was there.
    expect(await all("Elvis patched the trailer, finally.", ["Elvis"], { Elvis: "famous" })).toEqual(["with Elvis"]);
    expect(await all("Ann Patchett read for an hour. Then she signed my copy and asked about the rowing.", ["Ann Patchett"], { "Ann Patchett": "famous" })).toEqual(["with Ann Patchett"]);
    expect(await all("Lunch with Fiona Apple from the choir.", ["Fiona Apple"], { "Fiona Apple": "famous" }, { people: ["Fiona Apple"] })).toEqual(["with Fiona Apple"]);
    expect(await all("My cousin Fiona Apple came for lunch.", ["Fiona Apple"], { "Fiona Apple": "famous" })).toEqual(["with Fiona Apple"]);
    // Whatever the model says of a title, it is none of the guests.
    expect(await all("Forrest Gump with Dana.", ["Forrest Gump", "Dana"], { "Forrest Gump": "someone they know", ...DANA }, { works: ["Forrest Gump"] })).toEqual(["with Dana"]);
    expect(await all("Harold and the Purple Crayon with Dana.", ["Harold", "Dana"], { Harold: "someone they know", ...DANA }, { works: ["Harold and the Purple Crayon"] })).toEqual(["with Dana"]);
    expect(await all("The Unlikely Pilgrimage of Harold Fry with Dana, on her porch.", ["Harold Fry", "Dana"], { "Harold Fry": "someone they know", ...DANA }, { works: ["The Unlikely Pilgrimage of Harold Fry"] })).toEqual(["with Dana"]);
    expect(await all("Harold and the Purple Crayon with Harold.", ["Harold"], { Harold: "someone they know" }, { works: ["Harold and the Purple Crayon"] })).toEqual(["with Harold"]);
    // Neither is somebody in a story, or an animal where the note has it do what they do.
    expect(await all("Two chapters with Watson and Dana.", ["Watson", "Dana"], { Watson: "a character", ...DANA })).toEqual(["with Dana"]);
    expect(await all("Two chapters with Watson and Dana.", ["Watson", "Dana"], { Watson: "a character", ...DANA }, { people: ["Watson"] })).toEqual(["with Watson", "with Dana"]);
    expect(await all("Miso came for the week, in a laundry basket. He purrs like a tractor.", ["Miso"], { Miso: "an animal" })).toEqual([]);
    expect(await all("Juno up all night, and the doctor said it is her ear.", ["Juno"], { Juno: "an animal" })).toEqual(["with Juno"]);
  });

  it("does not take the car for somebody, nor a shop for whoever it is called after", async () => {
    const all = async (text: string, name: string, places: string[] = []) => {
      const part = { words: text, links: places.map((place): ReadLink => ({ role: "at", kind: "place", name: place, medium: null, detail: {} })) };
      await mentionParts(perfect({ [name]: "someone they know" }), text, [part], { people: [] });
      return part.links.filter(({ kind }) => kind === "person").map(({ role, name: its }) => `${role} ${its}`);
    };
    expect(await all("Pearl wouldn't start, so we rowed.", "Pearl")).toEqual([]);
    expect(await all("Pearl wouldn't come, so we rowed.", "Pearl")).toEqual(["mentioned Pearl"]);
    expect(await all("Stopped at Trader Joe's for tulips.", "Joe", ["Trader Joe's"])).toEqual([]);
    expect(await all("Stopped at Trader Joe's for tulips, and Joe called.", "Joe", ["Trader Joe's"])).toEqual(["mentioned Joe"]);
  });

  it("does not take a town you were in for somebody", async () => {
    const all = async (text: string, ...towns: string[]) => {
      const part = { words: text, links: towns.map((name): ReadLink => ({ role: "at", kind: "place", name, medium: null, detail: {}, isTown: true })) };
      await mentionParts(perfect({ Madison: "someone they know" }), text, [part], { people: [] });
      return part.links.flatMap(({ role, name }) => (role === "mentioned" ? [name] : []));
    };
    expect(await all("Madison to Minneapolis, rain the whole time", "Madison", "Minneapolis")).toEqual([]);
    expect(await all("Madison drove me all the way to Madison", "Madison")).toEqual(["Madison"]);
    expect(await all("Told Madison about Minneapolis", "Minneapolis")).toEqual(["Madison"]);
  });

  it("puts each on the entry whose words name them, and nobody twice", async () => {
    const parts = [
      { words: "Lunch with Farid.", links: [link("with", "Farid Mansour")] },
      { words: "Then I wrote to Yusuf about Farid's idea.", links: [] as ReadLink[] },
    ];
    await mentionParts(perfect({ Farid: "someone they know", Yusuf: "someone they know" }), parts.map(({ words }) => words).join(" "), parts, { people: [] });
    expect(parts.map(({ links }) => links.map(({ role, name }) => `${role} ${name}`))).toEqual([["with Farid Mansour"], ["mentioned Farid", "mentioned Yusuf"]]);
  });

  it("takes a name as the note has it where the first reading cut an s off", async () => {
    const all = async (text: string, there: string, ...named: string[]) => {
      const part = { words: text, links: [link("with", there)] };
      await mentionParts(perfect(Object.fromEntries(named.map((name) => [name, "someone they know"]))), text, [part], { people: [] });
      return part.links.map(({ role, name }) => `${role} ${name}`);
    };
    expect(await all("told mags about the leak", "Mag", "Mags")).toEqual(["with Mags"]);
    expect(await all("carlo and carlos came", "Carlo", "Carlo", "Carlos")).toEqual(["with Carlo", "mentioned Carlos"]);
    expect(await all("hugos mom came by", "Hugo", "Hugo")).toEqual(["with Hugo"]);
    expect(await all("Coffee with Dana", "Dana Whitfield", "Dana")).toEqual(["with Dana Whitfield"]);
  });

  it("does not say who a shared sentence is about", async () => {
    const parts = [
      { words: "Lunch with Dana, then a film with Omar, and Priya was sick.", links: [link("with", "Dana")] },
      { words: "", links: [link("with", "Omar")] },
    ];
    await mentionParts(perfect({ Dana: "someone they know", Omar: "someone they know", Priya: "someone they know" }), parts[0]!.words, parts, { people: [] });
    expect(parts.map(({ links }) => links.map(({ role, name }) => `${role} ${name}`))).toEqual([["with Dana", "mentioned Priya"], ["with Omar"]]);
  });

  it("asks nothing about whom the log knows by their whole name", async () => {
    const text = "Thought of Dana Whitfield and Mom.";
    const part = { words: text, links: [] as ReadLink[] };
    const model = perfect({ "Dana Whitfield": "a character", Mom: "a character" });
    await mentionParts(model, text, [part], { people: [person("Dana Whitfield")] });
    expect(part.links.map(({ name }) => name)).toEqual(["Dana Whitfield", "Mom"]);
    expect(model.asked.map(({ shape }) => shape)).toEqual(["names"]);
  });

  it("knows who is who to you, also of whoever was there", async () => {
    const text = "Called my sister Magda. My cousin Thaddeus was sick.";
    const part = { words: text, links: [link("with", "Magda")] };
    await mentionParts(perfect({ Magda: "someone they know", Thaddeus: "famous" }), text, [part], { people: [] });
    expect(part.links).toEqual([{ ...link("with", "Magda"), relationship: "sister" }, { ...link("mentioned", "Thaddeus"), relationship: "cousin" }]);
  });

  it("goes on without them when nothing can be made of the answer", async () => {
    const part = { words: "Lunch with Farid.", links: [] as ReadLink[] };
    await mentionParts({ provider: "test", model: "test", extract: async () => ({ value: { nonsense: true }, model: null, usage: null }) }, "Lunch with Farid.", [part], { people: [] });
    expect(part.links).toEqual([]);
  });
});
