import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { readBetter, startNoteReader } from "./assist/fill.ts";
import { startNights } from "./assist/night.ts";
import { createAssistant } from "./assist/provider.ts";
import { createAuth } from "./auth.ts";
import { readAdded, readByHand } from "./byHand.ts";
import { createConnect } from "./connect/connections.ts";
import { createDb, runMigrations } from "./db/client.ts";
import { loadEnv } from "./env.ts";
import { faultOf } from "./faults.ts";
import { createLookup } from "./lookup/lookup.ts";
import { createMailer } from "./mail.ts";
import { placeTold } from "./notes.ts";
import { placeWaiting } from "./placing.ts";
import { createShares } from "./share/shares.ts";
import { createTranscriber, startTranscriptionWorker } from "./transcribe.ts";

// What nobody dealt with ends the server, as it would without this, and it is started again. Only then all of the error would be printed.
process.on("uncaughtException", (error) => {
  console.error(`The server cannot go on: ${faultOf(error)}`);
  process.exit(1);
});

const env = loadEnv();
const { db, pool } = createDb(env.DATABASE_URL);

await runMigrations(db, env.MIGRATIONS_DIR);
// Notes from before they were entries, and days that were told in one go.
const placed = (await db.transaction(placeWaiting)) + (await placeTold(db));
if (placed > 0) console.log(`${placed} notes are entries now.`);

const mailer = createMailer(env);
const auth = createAuth({ db, env, mailer });
const assistant = createAssistant(env);
const again = assistant ? await readBetter(db) : 0;
if (again > 0) console.log(`${again} notes are read again, better than before.`);
const byHand = assistant ? (await readByHand(db)) + (await readAdded(db)) : 0;
if (byHand > 0) console.log(`${byHand} entries that were written or added to by hand are read now, too.`);
const reader = assistant ? startNoteReader({ db, assistant }) : null;
const connect = createConnect(env);
const nights = assistant ? startNights({ db, assistant, connect }) : null;
const transcriber = createTranscriber(env);
const transcription = transcriber ? startTranscriptionWorker({ db, uploadsDir: env.UPLOADS_DIR, transcriber, onDone: reader?.nudge }) : null;
const lookup = createLookup(env);
const shares = createShares({ db, connect, env });
await shares.start();
const app = createApp({ db, auth, env, connect, lookup, shares, onRecordingStored: transcription?.nudge, assistant, onNoteWaiting: reader?.nudge, onLookAgain: nights?.nudge, modelTrouble: reader?.trouble });

const server = serve({ fetch: app.fetch, hostname: env.HOST, port: env.PORT }, (info) => {
  console.log(`Forget Me Not listening on http://${info.address}:${info.port} (public address ${env.BASE_URL})`);
  if (!env.SMTP_URL) console.log("No SMTP_URL set: login codes are printed to this log instead of emailed.");
  if (!transcriber) console.log("No TRANSCRIBE_URL set: voice notes are kept and wait to be transcribed.");
  console.log(env.SHARE_URL ? `Shared pages are at ${env.SHARE_URL}.` : "No SHARE_URL set: nothing can be shared.");
  console.log(connect.immich ? "Photos: people can connect their Immich account." : "No IMMICH_URL set: days are shown without photos from Immich.");
  console.log(
    assistant
      ? `Notes are filled in by ${assistant.model} (${assistant.provider}).`
      : "No model set up (ANTHROPIC_API_KEY or MODEL_URL): notes stay the way they are written.",
  );
});

const shutdown = () => {
  server.close(() => {
    void (transcription?.stop() ?? Promise.resolve())
      .catch(() => undefined)
      .then(() => reader?.stop())
      .then(() => nights?.stop())
      .then(() => shares.close())
      .then(() => pool.end())
      .then(() => process.exit(0));
  });
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
