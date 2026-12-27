import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { addDays } from "@forget-me-not/schema";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { answerAsked } from "../answer.ts";
import { readNext } from "../assist/fill.ts";
import { asJustWritten, heldAgainst, linesOf, type RightLog, type RightSearch, searchesFor, wrongAnswer, wrongFound } from "../assist/logTrial.ts";
import { daysToGoOver, goOver } from "../assist/night.ts";
import { type Assistant, createAssistant } from "../assist/provider.ts";
import { createDb, runMigrations } from "../db/client.ts";
import { asked, entries, entrySources, inTelling, listItems, lists, notes, things } from "../db/schema.ts";
import { loadEnv, loadModelSettings } from "../env.ts";
import { hydrateEntries } from "../queries.ts";
import { searchLog } from "../search.ts";

/**
 * Has every note of a private copy of a log read anew, the way this version
 * reads, and says what comes out other than it should. Then it looks for
 * everything that should be on them, and asks the questions in the file. Of an
 * entry that was written or changed by hand only the words count here, so that
 * what somebody had to put right themselves is no longer right by itself.
 *
 *   log:try right.json --from lml_own_live [--only TEXT] [--times N] [--show] [--afresh] [--as-is] MODEL_URL=... MODEL_NAME=...
 *
 * The file says what is right (assist/logTrial.ts), and `--from` names the
 * database with the copy, on the server that DATABASE_URL leads to
 * (scripts/copy-log.sh makes one). That one is never changed: all this happens
 * in a copy of it, which is gone at the end.
 *
 * What the model answered is kept next to the file, in a folder `replies`, so
 * that a second run asks only what is asked in another way by now. `--afresh`
 * asks everything again, and with `--times` each run has answers of its own.
 * With `--as-is` no note is read again: it says what is wrong in the log as it
 * is, which is where mistakes of older versions show. `--show` says what is on
 * the entries of each note, what it put on lists, and what is asked about it.
 */

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { from: { type: "string" }, only: { type: "string", default: "" }, times: { type: "string", default: "1" }, show: { type: "boolean", default: false }, afresh: { type: "boolean", default: false }, "as-is": { type: "boolean", default: false } },
});
const settings = Object.fromEntries(positionals.flatMap((one) => [/^([A-Z][A-Z0-9_]*)=(.*)$/.exec(one)].flatMap((found) => (found ? [[found[1] as string, found[2] as string]] : []))));
const [file] = positionals.filter((one) => !/^[A-Z][A-Z0-9_]*=/.test(one));
if (!file || !values.from || !/^\w+$/.test(values.from) || !(Number(values.times) >= 1)) {
  console.error("Usage: log:try <file with what is right> --from <database with the copy> [--only TEXT] [--times N] [--show] [--afresh] [--as-is] [MODEL_URL=... MODEL_NAME=...]");
  process.exit(2);
}
const model = createAssistant(loadModelSettings({ ...process.env, ...settings }));
if (!model) {
  console.error("No model is set up. Give MODEL_URL and MODEL_NAME, or ANTHROPIC_API_KEY.");
  process.exit(2);
}
const right = JSON.parse(await readFile(file, "utf8")) as RightLog;
const wanted = right.notes.filter(({ note, lines }) => values.only.split("|").some((part) => `${note} ${lines.join(" ")}`.toLowerCase().includes(part.toLowerCase())));
const replies = join(file, "..", "replies");
await mkdir(replies, { recursive: true, mode: 0o700 });

/** The same model, which is only asked what it was not asked before. */
function remembering(assistant: Assistant, run: number, said: (line: string) => void): Assistant {
  return {
    ...assistant,
    async extract(request) {
      const key = createHash("sha256").update(JSON.stringify([assistant.model, run, request.shape, request.instructions, request.known ?? "", request.text])).digest("hex");
      const at = join(replies, `${key}.json`);
      const before = values.afresh ? null : await readFile(at, "utf8").catch(() => null);
      const began = Date.now();
      const reply = before ? (JSON.parse(before) as Awaited<ReturnType<Assistant["extract"]>>) : await assistant.extract(request);
      if (!before) await writeFile(at, JSON.stringify(reply), { mode: 0o600 });
      said(`${request.shape}${before ? "" : ` ${((Date.now() - began) / 1000).toFixed(1)} s`}: ${JSON.stringify(reply.value)}`);
      return reply;
    },
  };
}

const home = new URL(loadEnv().DATABASE_URL);
const copy = `${values.from}_try`;
/** Asks the server something outside of the copy. */
async function onServer(...statements: string[]): Promise<void> {
  const { pool } = createDb(home.href);
  for (const statement of statements) await pool.query(statement);
  await pool.end();
}

let [facts, found, extra, wrong] = [0, 0, 0, 0];
for (let run = 1; run <= Number(values.times); run += 1) {
  await onServer(`drop database if exists ${copy} with (force)`, `create database ${copy} template ${values.from}`);
  const url = new URL(home);
  url.pathname = `/${copy}`;
  const { db, pool } = createDb(url.href);
  try {
    await runMigrations(db);
    const allNotes = () => db.select().from(notes).orderBy(asc(notes.createdAt), asc(notes.capturedAt));
    let all = await allNotes();
    const noteOf = (id: string) => all.find((note) => note.id.startsWith(id.toLowerCase()));
    // In the order they were written, since each is read with what those before it left in the log.
    const its = all.filter(({ id }) => wanted.some(({ note }) => noteOf(note)?.id === id));
    const ownerId = its[0]?.ownerId;
    if (!ownerId || its.length < wanted.length || its.some((note) => note.ownerId !== ownerId)) throw new Error("Not every note in the file is in that log, or they are not all of one person.");

    const ids = its.map(({ id }) => id);
    // What somebody wrote on an entry themselves is not in the note, and is still to be found later.
    const written = await db
      .select({ noteId: entrySources.noteId, title: entries.title, body: entries.body })
      .from(entries)
      .innerJoin(entrySources, eq(entrySources.entryId, entries.id))
      .where(and(inArray(entrySources.noteId, ids), sql`${entries.clioAt} is distinct from ${entries.updatedAt}`));
    if (!values["as-is"])
      await db.transaction(async (tx) => {
        await tx.update(notes).set({ readState: "off" }).where(eq(notes.readState, "waiting"));
        await asJustWritten(tx, ownerId, ids);
      });
    all = await allNotes();

    const asks: string[] = [];
    const assistant = remembering(model, run, (line) => asks.push(line));
    const entriesOf = async (noteId: string) => {
      const rows = await db.select({ row: entries }).from(entries).innerJoin(entrySources, eq(entrySources.entryId, entries.id)).where(eq(entrySources.noteId, noteId)).orderBy(asc(entries.createdAt), ...inTelling);
      return hydrateEntries(db, ownerId, rows.map(({ row }) => row));
    };
    /** What a note put on lists, and what is asked about it. */
    const besides = async (noteId: string) => {
      const puts = await db.select({ list: lists.name, line: listItems.line, thing: things.name }).from(listItems).innerJoin(lists, eq(lists.id, listItems.listId)).leftJoin(things, eq(things.id, listItems.thingId)).where(eq(listItems.noteId, noteId));
      const asks = await db.select({ text: asked.text, state: asked.state }).from(asked).where(eq(asked.noteId, noteId)).orderBy(asc(asked.position));
      return [...puts.map(({ list, line, thing }) => `on ${list}: ${line ?? thing}`), ...asks.flatMap(({ text, state }) => (text ? [`asks: ${text}${state === "open" ? "" : ` (${state})`}`] : []))];
    };
    for (const { id, text } of values["as-is"] ? [] : its) {
      asks.length = 0;
      const began = Date.now();
      // One after the other, in the order they were written.
      let outcome = await readNext(db, assistant);
      for (let tries = 1; outcome === "unusable" && tries < 3; tries += 1) {
        await db.update(notes).set({ readNextAt: null }).where(eq(notes.readState, "waiting"));
        outcome = await readNext(db, assistant);
      }
      if (outcome === "away") throw new Error("The model does not answer.");
      if (values.show) console.log(`\n${id.slice(0, 8)} ${(text ?? "").slice(0, 100)} (${asks.length} requests, ${((Date.now() - began) / 1000).toFixed(0)} s)\n    ${asks.join("\n    ")}`);
    }
    const over = values["as-is"] ? [] : await daysToGoOver(db, { quietMs: 0, ownerId });
    for (const { day } of over) if (its.some((note) => note.day === day)) await goOver(db, assistant, ownerId, day);

    for (const one of wanted) {
      const note = noteOf(one.note);
      const now = note ? await entriesOf(note.id) : [];
      const held = heldAgainst(now, one, note?.tagsOn ?? []);
      [facts, found, extra] = [facts + held.facts, found + held.found, extra + held.extra.length];
      if (held.missed.length + held.extra.length === 0 && !values.show) continue;
      console.log(`\n${one.note} ${(note?.text ?? "").replaceAll("\n", " ").slice(0, 90)}`);
      for (const line of held.missed) console.log(`    missing: ${line}`);
      for (const line of held.extra) console.log(`    one too many: ${line}`);
      if (values.show) for (const entry of now) console.log(`    is: ${entry.title}\n        ${linesOf(entry).join("\n        ")}`);
      if (values.show && note) for (const line of await besides(note.id)) console.log(`    ${line}`);
    }

    if (values.only === "") {
      for (const { noteId, title, body } of written) {
        const [entry, another] = noteId ? await entriesOf(noteId) : [];
        if (entry && !another) await db.update(entries).set({ title, body }).where(eq(entries.id, entry.id));
      }
      const last = all.filter((note) => note.ownerId === ownerId).reduce((day, note) => (note.day > day ? note.day : day), "0000-00-00");
      const say = (what: string, problems: string[]) => {
        if (problems.length === 0) return;
        wrong += 1;
        console.log(`\n${what}\n    ${problems.join("\n    ")}`);
      };
      const look = async (search: RightSearch) => {
        const { entries } = await searchLog(db, ownerId, { ...(search.for ? { q: search.for } : {}), ...(search.tag ? { tag: search.tag } : {}) });
        say(`Looking for ${search.tag ? `#${search.tag}` : `"${search.for}"`}`, wrongFound(entries, search));
      };
      const searches = [...searchesFor(right), ...(right.searches ?? [])];
      for (const search of searches) await look(search);
      for (const question of right.questions ?? []) {
        const answer = await answerAsked(db, assistant, ownerId, { question: question.ask, today: question.today ?? addDays(last, 1) });
        say(question.ask, wrongAnswer(answer, question));
        const { inShort, asked, fromTag, fromLists } = answer;
        const lines = [
          JSON.stringify(inShort),
          JSON.stringify(asked),
          ...(fromTag ? [`#${fromTag.tag} ${fromTag.after} ${fromTag.wanted ?? ""}, ${fromTag.known.map(({ detail, said }) => `${detail}: ${said}`).join("; ")}${fromTag.unsaid.length > 0 ? `, not found: ${fromTag.unsaid.join(", ")}` : ""}`] : []),
          ...(fromLists ? [`lists: ${fromLists.lists.map(({ name }) => name).join(", ")}`] : []),
          ...(answer.said ?? []).map(({ date, words }) => `${date} says: ${words}`),
          ...answer.entries.slice(0, 5).map(({ date, title }) => `${date} ${title}`),
        ];
        if (values.show) console.log(`\n${question.ask}\n    ${lines.join("\n    ")}`);
      }
      console.log(`\n${searches.length} searches and ${right.questions?.length ?? 0} questions, ${wrong} of them wrong.`);
    }
  } finally {
    await pool.end();
    await onServer(`drop database if exists ${copy} with (force)`);
  }
}
console.log(`${found} of ${facts} things that belong on the notes are there, and ${extra} that do not.`);
