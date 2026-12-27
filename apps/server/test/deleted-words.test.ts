import { randomUUID } from "node:crypto";
import type { NoteUploadResult, ReadNote } from "@forget-me-not/schema";
import { eq, sql } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { answerAsked } from "../src/answer.ts";
import { readNext } from "../src/assist/fill.ts";
import { nameNext } from "../src/assist/nameEarlier.ts";
import { goOver } from "../src/assist/night.ts";
import { type Assistant, AssistantProblem } from "../src/assist/provider.ts";
import { notes, tagLooks } from "../src/db/schema.ts";
import { lookNext } from "../src/older.ts";
import { assistant, ctx, day, form, get, lined, ownerId, send, write } from "./note-bench.ts";

/** What you delete or write anew goes to no model any more, whatever it is just being read for. "Doctor" stands for what somebody took out of their log here. */

/** A stand-in model that has something happen during its first request, and keeps what it is sent after that. */
function during(happens: () => Promise<unknown>, firstAnswer?: unknown) {
  const later: string[] = [];
  let isOver = false;
  const model: Assistant = {
    ...assistant,
    extract: async (request) => {
      if (isOver) later.push(`${request.shape}: ${request.text}`);
      const answer = await assistant.extract(request);
      if (isOver) return answer;
      isOver = true;
      await happens();
      return firstAnswer === undefined ? answer : { ...answer, value: firstAnswer };
    },
  };
  return { model, later };
}
/** What was asked with that word in it, by the shape of the answer. */
const withWord = (word: string, sent: readonly string[]) => sent.filter((text) => text.includes(word)).map((text) => text.split(":")[0]);
const withDoctor = (sent: readonly string[]) => withWord("doctor", sent);
const inAWhile = () => new Date(Date.now() + 2 * 60_000);
/** A note that could not be read yet, since the model is not there. */
async function waiting(date: string, text: string): Promise<{ noteId: string; entryId: string }> {
  const start = text.slice(0, 12);
  lined.notes.set(start, new AssistantProblem("Not now.", { away: true }));
  const { id } = await write(date, text);
  lined.notes.set(start, [form("With Dana", { people: ["Dana"], how: "in_person" })]);
  return { noteId: id, entryId: (await day(date)).entries[0]?.id ?? "" };
}

describe("an entry you wrote anew", () => {
  it("does not go to the model in its old words when its note was still to be read", async () => {
    const { noteId, entryId } = await waiting("2026-06-01", "Lunch with Dana. The doctor said it is nothing.");
    await send("PUT", `/api/entries/${entryId}`, { date: "2026-06-01", title: "Lunch with Dana", noteIds: [noteId] });
    const sent: string[] = [];
    const model: Assistant = { ...assistant, extract: (request) => (sent.push(`${request.shape}: ${request.text}`), assistant.extract(request)) };
    await readNext(ctx.db, model, inAWhile());
    expect((await day("2026-06-01")).entries).toMatchObject([{ title: "Lunch with Dana", body: null }]);
    expect(withDoctor(sent)).toEqual([]);
  });

  it("goes no further in its old words when its note was being read just then", async () => {
    const { noteId, entryId } = await waiting("2026-06-02", "Lunch with Dana. The doctor said it is nothing.");
    const { model, later } = during(() => send("PUT", `/api/entries/${entryId}`, { date: "2026-06-02", title: "Lunch with Dana", noteIds: [noteId] }));
    await readNext(ctx.db, model, inAWhile());
    expect(withDoctor(later)).toEqual([]);
  });

  it("goes no further in its old words while everybody in it is looked for", async () => {
    lined.notes.set("Lunch with", [form("Lunch")]);
    lined.named.set("Lunch with", { people: ["Mirela"] });
    const { id: noteId } = await write("2026-06-03", "Lunch with Mirela. The doctor said it is nothing.");
    const [entry] = (await day("2026-06-03")).entries;
    await ctx.db.update(notes).set({ namedVersion: 0 }).where(eq(notes.id, noteId));
    const { model, later } = during(() => send("PUT", `/api/entries/${entry?.id}`, { date: "2026-06-03", title: "Lunch with Mirela", noteIds: [noteId] }));
    await nameNext(ctx.db, model);
    expect(withDoctor(later)).toEqual([]);
  });

  it("does not go to the model in its old words when you left none", async () => {
    lined.notes.set("Lunch with", [form("Lunch", { people: ["Dana"], how: "in_person" })]);
    const { id: noteId } = await write("2026-06-04", "Lunch with Dana. The doctor said it is nothing.");
    const [entry] = (await day("2026-06-04")).entries;
    const links = entry?.links.map(({ role, thing, detail }) => ({ role, thingId: thing.id, detail }));
    await send("PUT", `/api/entries/${entry?.id}`, { date: "2026-06-04", title: null, body: null, links, noteIds: [noteId] });
    // As when everybody in a note is to be found better than before.
    await ctx.db.update(notes).set({ namedVersion: 0 }).where(eq(notes.id, noteId));
    const sent: string[] = [];
    const model: Assistant = { ...assistant, extract: (request) => (sent.push(`${request.shape}: ${request.text}`), assistant.extract(request)) };
    await nameNext(ctx.db, model);
    expect(withDoctor(sent)).toEqual([]);
  });

  it("goes no further in its old words while it is held against a tag", async () => {
    const id = randomUUID();
    await send("PUT", `/api/entries/${id}`, { date: "2026-06-05", body: "Mended the kite. The doctor said it is nothing." }, 201);
    // What is written by hand is read as well. With the tag there already, that would put it on, and there would be nothing to look at.
    await ctx.settled();
    lined.tags.set("Mended the kite", ["repairs"]);
    await send("PUT", "/api/tags/repairs", { about: "things I mended", details: [{ id: randomUUID(), name: "What it is", kind: "words" }] });
    await ctx.settled();
    await ctx.db.execute(sql`update tag_looks set state = 'waiting' where entry_id = ${id}`);
    const { model, later } = during(() => send("PUT", `/api/entries/${id}`, { date: "2026-06-05", body: "Mended the kite." }));
    expect(await lookNext(ctx.db, model)).toBe("done");
    // It still waits, and is looked at the way it is by now.
    expect(await lookNext(ctx.db, model)).toBe("done");
    expect(withDoctor(later)).toEqual([]);
    expect(later.length).toBeGreaterThan(0);
    expect(await ctx.db.select({ state: tagLooks.state }).from(tagLooks).where(eq(tagLooks.entryId, id))).toEqual([{ state: "fits" }]);
  });
});

describe("a note you deleted", () => {
  it("is not sent again while its day is gone over", async () => {
    await write("2026-06-06", "Planted the tomatoes");
    await write("2026-06-06", "Called the doctor, it is nothing");
    const gone = (await day("2026-06-06")).entries.find(({ title }) => title?.includes("doctor"));
    // An answer that cannot be used is asked for once more.
    const { model, later } = during(() => send("DELETE", `/api/entries/${gone?.id}`), { nothing: "of use" });
    await goOver(ctx.db, model, ownerId, "2026-06-06");
    expect(withDoctor(later)).toEqual([]);
  });
});

describe("another entry you deleted", () => {
  afterEach(() => void vi.restoreAllMocks());
  // With each of your tags the model is shown how an entry or two that have it begin.
  const withTag = async () => {
    const id = randomUUID();
    await send("PUT", `/api/entries/${id}`, { date: "2026-05-30", title: "Quillfeather raised the rent", tags: ["landlord"] }, 201);
    // What is written by hand is read as well.
    await ctx.settled();
    return id;
  };

  it("is not shown as an example of its tag any more to a note that is being read just then", async () => {
    const id = await withTag();
    await waiting("2026-06-09", "Lunch with Dana, then the ferry home.");
    const later: string[] = [];
    let isOver = false;
    const model: Assistant = {
      ...assistant,
      extract: async (request) => {
        if (isOver) later.push(`${request.shape}: ${request.instructions} ${request.text}`);
        else {
          isOver = true;
          await send("DELETE", `/api/entries/${id}`);
        }
        return assistant.extract(request);
      },
    };
    await readNext(ctx.db, model, inAWhile());
    // It is begun anew right away.
    await readNext(ctx.db, model);
    expect((await day("2026-06-09")).notes).toMatchObject([{ reading: "done" }]);
    expect(later.length).toBeGreaterThan(0);
    expect(withWord("Quillfeather", later)).toEqual([]);
  });

  it("nor to a part of an old note, which is read all the same", async () => {
    const id = await withTag();
    const ask = assistant.extract;
    const later: string[] = [];
    const asked = vi.spyOn(assistant, "extract").mockImplementation(async (request) => {
      if (asked.mock.calls.length === 1) await send("DELETE", `/api/entries/${id}`);
      else later.push(`${request.shape}: ${request.instructions} ${request.text}`);
      return ask(request);
    });
    lined.notes.set("Lunch with", [form("Lunch with Dana", { people: ["Dana"], how: "in_person" })]);
    const { entries } = await send<ReadNote>("POST", "/api/imports/notes/read", { date: "2019-05-14", text: "Lunch with Dana, then the ferry home." });
    expect(entries).toHaveLength(1);
    expect(later.length).toBeGreaterThan(0);
    expect(withWord("Quillfeather", later)).toEqual([]);
  });
});

describe("an entry that a question comes upon", () => {
  /** Asks about the kiln, and has something happen while the entries that speak of it are read. */
  async function askedWhile(happens: () => Promise<unknown>): Promise<string[]> {
    const sent: string[] = [];
    const model: Assistant = {
      ...assistant,
      extract: async ({ shape, text }) => {
        const extracted = (value: unknown) => ({ value, model: null, usage: null });
        if (shape === "question") return extracted({ want: "list", show: "entries", did: "anything", names: [], workMedium: null, reaction: null, progress: null, from: null, to: null, words: ["kiln"] });
        sent.push(`${shape}: ${text}`);
        await happens();
        // It picks none of them, and is asked once more then.
        return extracted({ answers: [] });
      },
    };
    await answerAsked(ctx.db, model, ownerId, { question: "Why was the kiln cold?", today: "2026-06-20" });
    return sent;
  }
  const save = (id: string, title: string, status = 201) => send("PUT", `/api/entries/${id}`, { date: "2026-05-28", title }, status);

  it("is not sent again once you deleted it or wrote it anew", async () => {
    const [kiln, other] = [randomUUID(), randomUUID()];
    await save(kiln, "The kiln was cold, and the doctor said it is nothing");
    await save(other, "Swept the floor around the kiln");
    await ctx.settled();
    expect(withDoctor(await askedWhile(async () => undefined))).toEqual(["tells", "tells"]);
    expect(withDoctor(await askedWhile(() => save(kiln, "The kiln was cold", 200)))).toEqual(["tells"]);
    await save(kiln, "The kiln was cold, and the doctor said it is nothing", 200);
    await ctx.settled();
    expect(withDoctor(await askedWhile(() => send("DELETE", `/api/entries/${kiln}`)))).toEqual(["tells"]);
    expect(withDoctor(await askedWhile(async () => undefined))).toEqual([]);
  });
});

describe("a note whose words you change while it is being read", () => {
  it("is read right away in the new ones, and that was no failed try", async () => {
    const { noteId } = await waiting("2026-06-07", "Lunch with Dana. The doctor said it is nothing.");
    const { model, later } = during(() => send("PATCH", `/api/notes/${noteId}`, { text: "Lunch with Dana" }));
    // The reader of the bench would be there first otherwise.
    lined.notes.set("Lunch with Dana", new AssistantProblem("Not now.", { away: true }));
    await readNext(ctx.db, model, inAWhile());
    expect(withDoctor(later)).toEqual([]);
    const [row] = await ctx.db.select({ attempts: notes.readAttempts, state: notes.readState }).from(notes).where(eq(notes.id, noteId));
    expect(row).toEqual({ attempts: 0, state: "waiting" });
  });
});

it("is all still there for whoever did not change anything", async () => {
  const { note } = await send<NoteUploadResult>("PUT", `/api/notes/${randomUUID()}`, { capturedAt: "2026-06-08T18:00:00Z", timezone: "UTC", text: "Tea with Dana" }, 201);
  await ctx.settled();
  expect((await get<{ notes: { id: string; reading: string }[] }>("/api/days/2026-06-08")).notes).toMatchObject([{ id: note.id, reading: "done" }]);
});
