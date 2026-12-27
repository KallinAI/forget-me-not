import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { tags } from "../src/db/schema.ts";
import { createUser, findUserByEmail } from "../src/users.ts";
import { createTestContext, type TestContext } from "./helpers.ts";

/** What you do and what the assistant does meanwhile can each hold what the other is waiting for. */

let ctx: TestContext;
let ownerId: string;
beforeAll(async () => {
  ctx = await createTestContext();
  await createUser(ctx.db, { email: "me@example.test", name: "Someone" });
  ownerId = (await findUserByEmail(ctx.db, "me@example.test"))?.id ?? "";
});
afterAll(() => ctx.cleanup());

/** Resolves once both are there. */
function meeting(): () => Promise<void> {
  let there = 0;
  let open: () => void = () => undefined;
  const both = new Promise<void>((done) => (open = done));
  return () => {
    there += 1;
    if (there === 2) open();
    return both;
  };
}

it("does both when two are in each other's way", async () => {
  const [one, other] = await ctx.db.insert(tags).values([{ ownerId, name: "kites" }, { ownerId, name: "ferries" }]).returning({ id: tags.id });
  const both = meeting();
  let begun = 0;
  const say = (words: string, first = "", then = "") =>
    ctx.db.transaction(async (tx) => {
      begun += 1;
      await tx.update(tags).set({ about: words }).where(eq(tags.id, first));
      await both();
      await tx.update(tags).set({ about: words }).where(eq(tags.id, then));
      return words;
    });
  expect(await Promise.all([say("what I said", one?.id, other?.id), say("what it said", other?.id, one?.id)])).toEqual(["what I said", "what it said"]);
  expect(begun).toBe(3);
  // Whoever was second has the last word on both.
  const now = await ctx.db.select({ about: tags.about }).from(tags);
  expect(new Set(now.map(({ about }) => about)).size).toBe(1);
});

it("begins nothing anew that failed for another reason", async () => {
  let begun = 0;
  const twice = ctx.db.transaction(async (tx) => {
    begun += 1;
    await tx.insert(tags).values([{ ownerId, name: "kilns" }, { ownerId, name: "kilns" }]);
  });
  await expect(twice).rejects.toThrow();
  expect(begun).toBe(1);
});
