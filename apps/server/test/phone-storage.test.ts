import { createRequire } from "node:module";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { setImmediate as aTurn } from "node:timers/promises";
import { build } from "esbuild";
import { expect, it } from "vitest";
import { fromTheApp } from "./phone.ts";

/**
 * What the app keeps on the phone for itself: what you chose, and words that are not saved yet
 * (apps/mobile/src/lib/storage.native.ts). The store is the real one of expo-sqlite. The database
 * behind it is a stand-in: as on a phone, it is open once for all who ask, and some wait for it.
 */

const theStore = build({
  entryPoints: [createRequire(new URL("../../mobile/package.json", import.meta.url)).resolve("expo-sqlite/kv-store")],
  bundle: true,
  write: false,
  format: "cjs",
  platform: "node",
  external: ["./index"],
}).then(({ outputFiles }) => outputFiles[0]?.text ?? "");
const theApp = [fromTheApp("lib/appearance.native.ts"), fromTheApp("lib/keep.native.ts")];

interface App {
  readAppearance: () => Promise<string | null>;
  writeAppearance: (value: string | null) => Promise<null>;
  keptWords: (key: string) => string;
  keepWords: (key: string, words: string) => void;
}

function aPhone() {
  const its = new DatabaseSync(":memory:");
  const database = {
    execSync: (query: string) => its.exec(query),
    getFirstSync: (query: string, ...values: SQLInputValue[]) => its.prepare(query).get(...values) ?? null,
    runSync: (query: string, ...values: SQLInputValue[]) => its.prepare(query).run(...values),
    withTransactionSync(work: () => void) {
      try {
        its.exec("BEGIN");
        work();
        its.exec("COMMIT");
      } catch (error) {
        if (its.isTransaction) its.exec("ROLLBACK");
        throw error;
      }
    },
    execAsync: (query: string) => aTurn().then(() => database.execSync(query)),
    getFirstAsync: (query: string, ...values: SQLInputValue[]) => aTurn().then(() => database.getFirstSync(query, ...values)),
    runAsync: (query: string, ...values: SQLInputValue[]) => aTurn().then(() => database.runSync(query, ...values)),
    async withTransactionAsync(work: () => Promise<void>) {
      try {
        await database.execAsync("BEGIN");
        await work();
        await database.execAsync("COMMIT");
      } catch (error) {
        await aTurn();
        if (its.isTransaction) its.exec("ROLLBACK");
        throw error;
      }
    },
  };
  const run = (code: string, needs: object) => {
    const module = { exports: {} };
    new Function("require", "module", "exports", code)(() => needs, module, module.exports);
    return module.exports;
  };
  /** Starts the app. What the phone keeps is there again, and the store has to be opened again. */
  return async () => {
    const store = run(await theStore, { openDatabaseSync: () => database, openDatabaseAsync: () => aTurn(database) });
    return Object.assign({}, ...(await Promise.all(theApp)).map((code) => run(code, store))) as App;
  };
}

it("has what was kept for whoever asks while the app starts, also for two at once", async () => {
  const start = aPhone();
  const before = await start();
  await before.writeAppearance("dark");
  before.keepWords("quick note", "Dinner with Dana");
  const found = [];
  // One waits for the store, and the other asks a little later each time.
  for (let turns = 0; turns < 12; turns++) {
    const app = await start();
    const appearance = app.readAppearance();
    for (let turn = 0; turn < turns; turn++) await aTurn();
    found.push([app.keptWords("quick note"), await appearance]);
  }
  expect(found).toEqual(found.map(() => ["Dinner with Dana", "dark"]));
});
