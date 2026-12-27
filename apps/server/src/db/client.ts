import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { kindOf } from "../faults.ts";
import * as schema from "./schema.ts";

export type Db = ReturnType<typeof createDb>["db"];
/** The same query interface, inside or outside a transaction. */
export type DbOrTx = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Two that each hold what the other is waiting for. After a second the database ends one of them, as if it had never begun. */
const isDeadlock = (error: unknown): boolean => error instanceof Error && (("code" in error && error.code === "40P01") || isDeadlock(error.cause));
/** So often one that was ended is begun anew. */
const MOST_ANEW = 3;

export function createDb(databaseUrl: string) {
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 10 });
  // One that was not in use, as when Postgres is started again. The next query opens a new one.
  pool.on("error", (error) => console.error(`A connection to the database was lost: ${kindOf(error)}`));
  const db = drizzle({ client: pool, schema });
  const begin = db.transaction.bind(db);
  // What you do and what the assistant does meanwhile can be in each other's way. That is no reason to tell you that something went wrong.
  db.transaction = async (work, config) => {
    for (let left = MOST_ANEW; ; left--) {
      try {
        return await begin(work, config);
      } catch (error) {
        if (left === 0 || !isDeadlock(error)) throw error;
      }
    }
  };
  return { pool, db };
}

/** Finds the migrations folder both when running from source and from the built bundle. */
export function defaultMigrationsDir(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [resolve(here, "../../drizzle"), resolve(here, "../drizzle"), resolve(here, "drizzle")];
  const found = candidates.find((dir) => existsSync(resolve(dir, "meta/_journal.json")));
  if (!found) throw new Error(`No migrations folder found. Looked in: ${candidates.join(", ")}`);
  return found;
}

export async function runMigrations(db: Db, migrationsFolder = defaultMigrationsDir()): Promise<void> {
  await migrate(db, { migrationsFolder });
}
