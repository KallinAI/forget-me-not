import { randomUUID } from "node:crypto";
import type { ThingKind } from "@forget-me-not/schema";
import { describe, expect, it } from "vitest";
import { askGaps } from "../src/assist/doubts.ts";
import type { BuiltLink } from "../src/assist/match.ts";

/** What a note leaves open, and is asked about. */

const KIND: Record<string, ThingKind> = { at: "place", with: "person", ate: "dish", watched: "work", listened: "work" };
const link = (role: BuiltLink["link"]["role"], name: string): BuiltLink => ({
  link: { role, detail: {}, thing: { id: randomUUID(), kind: KIND[role] ?? "person", name } },
  position: 0,
  said: name,
  key: name,
  candidates: null,
});
const asks = (words: string, ...links: BuiltLink[]) => askGaps({ entryId: "one", part: { title: "", words, adds: true, links: [], where: null, setAside: [] } as never, links }, { often: [], places: [] }).map(({ text }) => text);

describe("who was there", () => {
  it("is asked when the note says that you were not alone", () => {
    expect(asks("We rowed over to Floriole for waffles", link("at", "Floriole"))).toEqual(["Who were you with at Floriole?"]);
    expect(asks("Rowed over to Floriole together", link("at", "Floriole"))).toEqual(["Who were you with at Floriole?"]);
  });

  it("is not asked about something you put together", () => {
    for (const words of ["Rowed to the pier. I need to start putting together a real plan", "Glued the old lamp back together at the pier", "Tried to pull myself together at the pier", "Pieced a sail together by the pier", "Got the crates together for the ferry at the pier", "The canoe is back together. Rowed to the pier"])
      expect(asks(words, link("at", "The Pier House")), words).toEqual([]);
  });
});
