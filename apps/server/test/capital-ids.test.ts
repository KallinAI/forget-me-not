import { createHash, randomUUID } from "node:crypto";
import type { NoteDTO, NoteUploadResult } from "@forget-me-not/schema";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestContext, type TestContext } from "./helpers.ts";
import { person, type Person } from "./person.ts";

/** Ids are compared as text in places, so one in capitals has to come to the same as the one in small letters. */

let ctx: TestContext;
let dana: Person;

beforeAll(async () => {
  ctx = await createTestContext();
  dana = await person(ctx, "dana@example.com");
});
afterAll(() => ctx.cleanup());

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const file = (clientId: string) => ({ clientId, kind: "photo" as const, mimeType: "image/jpeg", byteSize: JPEG.length, sha256: createHash("sha256").update(JPEG).digest("hex") });
const note = (text: string, attachments: ReturnType<typeof file>[]) => ({ capturedAt: "2026-12-20T18:04:11.000-06:00", timezone: "America/Chicago", text, attachments });

describe("an id in capitals", () => {
  it("of a note whose words change says which files the note has", async () => {
    const photo = randomUUID();
    const { note: saved } = await dana.send<NoteUploadResult>("PUT", `/api/notes/${randomUUID()}`, note("Walked to the lake", [file(photo)]));
    await dana.send("PUT", `/api/media/${photo}`, JPEG);
    const small = await dana.send<NoteDTO>("PATCH", `/api/notes/${saved.id}`, { text: "Walked to the lake and back" });
    const capital = await dana.send<NoteDTO>("PATCH", `/api/notes/${saved.id.toUpperCase()}`, { text: "Walked to the lake and back" });
    expect(small.media).toHaveLength(1);
    // It is waiting anew by then, since a moment later.
    expect({ ...capital, waitingSince: null }).toEqual({ ...small, waitingSince: null });
  });

  it("of a note that is sent twice makes one note, with one file", async () => {
    const [id, photo] = [randomUUID(), randomUUID()];
    const first = await dana.send<NoteUploadResult>("PUT", `/api/notes/${id}`, note("Fed the ducks", [file(photo)]));
    const again = await dana.send<NoteUploadResult>("PUT", `/api/notes/${id.toUpperCase()}`, note("Fed the ducks", [file(photo.toUpperCase())]));
    expect(again).toEqual({ ...first, created: false });
    await dana.send("PUT", `/api/media/${photo.toUpperCase()}`, JPEG);
  });

  it("of a person or a place shows the same page", async () => {
    const [mirela, bakery] = [randomUUID(), randomUUID()];
    const entry = await dana.entry({
      title: "Lunch with Mirela",
      date: "2026-12-20",
      tags: ["friends"],
      links: [{ thingId: mirela, role: "with", detail: { medium: "in_person" } }, { thingId: bakery, role: "at" }],
      newThings: [{ id: mirela, kind: "person", name: "Mirela" }, { id: bakery, kind: "place", name: "Floriole" }],
    } as never);
    expect(entry.links).toHaveLength(2);
    for (const id of [mirela, bakery]) {
      const small = await dana.get(`/api/things/${id}`);
      expect(await dana.get(`/api/things/${id.toUpperCase()}`)).toEqual(small);
      expect(await dana.get(`/api/entries?thing=${id.toUpperCase()}`)).toEqual(await dana.get(`/api/entries?thing=${id}`));
    }
  });
});
