import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** `{ set = 0 }` in a pattern: a property called like that, with a default. */
const DEFAULT_FOR_SET = /[{,]\s*(?:set|get)\s*=(?![=>])/;

const OURS = [join(import.meta.dirname, "../src"), join(import.meta.dirname, "../../../apps/mobile/src")];

describe("what the phone's engine can compile", () => {
  it("knows the pattern when it sees it", () => {
    for (const line of ["({ words, set = 0 }) => words", "const { set = 0, words } = value;", "function of({ get = null }) {"]) expect(line).toMatch(DEFAULT_FOR_SET);
    for (const line of ["const set = 0;", "{ set: 0 }", "({ set }) => set ?? 0", "{ words, set: its = 0 }", "(set) => ({ ...set })", "a === b, set === 0"]) expect(line).not.toMatch(DEFAULT_FOR_SET);
  });

  // Neither the type check nor the browser build notices, only the build for Android does, and that takes minutes.
  it("no property called set or get has a default in a pattern", () => {
    const found = OURS.flatMap((folder) =>
      readdirSync(folder, { recursive: true, encoding: "utf8" })
        .filter((file) => /\.tsx?$/.test(file))
        .filter((file) => DEFAULT_FOR_SET.test(readFileSync(join(folder, file), "utf8"))),
    );
    expect(found).toEqual([]);
  });
});
