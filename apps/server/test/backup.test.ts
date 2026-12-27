import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

/**
 * The nightly backup, in the image it runs in, with stand-ins for whatever asks the
 * database or waits. One that is broken, or gone too early, is only noticed when it is needed.
 */

const deploy = resolve(import.meta.dirname, "../../../deploy");
const run = promisify(execFile);
let folder: string;
const at = (...path: string[]) => join(folder, ...path);

/** Each says what it was called with. `sleep` ends the script the last time, which otherwise goes on forever. */
const STAND_INS = {
  pg_dump: `for a in "$@"; do case "$a" in --file=*) echo half > "\${a#--file=}" ;; esac; done
echo dump >> /log/dumps; [ "$(wc -l < /log/dumps)" -gt "$BROKEN_DUMPS" ]`,
  pg_restore: "exit 0",
  pg_isready: `echo asked >> /log/asked; [ "$(wc -l < /log/asked)" -gt "$NOT_READY" ]`,
  sleep: `echo "$1" >> /log/sleeps; [ "$(wc -l < /log/sleeps)" -lt "$SLEEPS" ]`,
};

beforeEach(async () => {
  folder = await realpath(await mkdtemp(join(tmpdir(), "backup-")));
  for (const name of ["bin", "log", "backups/data", "data/uploads"]) await mkdir(at(name), { recursive: true });
  for (const [name, does] of Object.entries(STAND_INS)) await writeFile(at("bin", name), `#!/bin/bash\n${does}\n`, { mode: 0o755 });
  await writeFile(at("env"), "AUTH_SECRET=made-up\n");
});
afterEach(() => rm(folder, { recursive: true, force: true }));

const have = async (...names: string[]) => {
  for (const name of names) await mkdir(at("backups/data", name));
};
const today = () => new Date().toISOString().slice(0, 10).replaceAll("-", "");
/** What is kept, with "now" for what was made today. */
const kept = async () => (await readdir(at("backups/data"))).sort().map((name) => (name.startsWith(today()) && name !== `${today()}T000000Z` ? "now" : name));
const waited = async () => (await readFile(at("log/sleeps"), "utf8").catch(() => "")).trim().split("\n").filter(Boolean).map(Number);

async function backup(mode: "once" | "loop", { up = 90_000, sleeps = 1, broken = 0, notReady = 0, keepDays = 14 } = {}): Promise<string> {
  await writeFile(at("uptime"), `${up}.25 1000.00\n`);
  const image = /^ {2}backup:\n {4}image: (\S+)/m.exec(await readFile(join(deploy, "compose.yaml"), "utf8"))?.[1] ?? "";
  const mounts = [`${at("bin")}:/stand-ins:ro`, `${at("log")}:/log`, `${at("backups")}:/backups`, `${at("data/uploads")}:/data/uploads:ro`, `${at("env")}:/keys/env:ro`, `${at("uptime")}:/proc/uptime:ro`, `${join(deploy, "backup.sh")}:/backup.sh:ro`];
  const settings = [`KEEP_DAYS=${keepDays}`, `SLEEPS=${sleeps}`, `BROKEN_DUMPS=${broken}`, `NOT_READY=${notReady}`, "PATH=/stand-ins:/usr/bin:/bin"];
  const args = ["run", "--rm", "--network", "none", "--user", `${process.getuid?.() ?? 1000}:${process.getgid?.() ?? 1000}`, ...mounts.flatMap((one) => ["-v", one]), ...settings.flatMap((one) => ["-e", one]), "--entrypoint", "/bin/bash", image, "/backup.sh", mode];
  const { stdout, stderr } = await run("docker", args).catch((ended: { stdout: string; stderr: string }) => ended);
  return stdout + stderr;
}

describe("a backup", () => {
  it("has the older ones go by how many days there are, and never by the clock", async () => {
    await have("20200101T090000Z", "20200105T090000Z", "20200105T120000Z", "20200201T090000Z", "20990101T090000Z", "something else");
    expect(await backup("once", { keepDays: 3 })).toContain("backup written");
    expect(await kept()).toEqual(["20200201T090000Z", "now", "20990101T090000Z", "something else"]);
    expect((await readdir(at("backups/data", (await readdir(at("backups/data"))).find((name) => name.startsWith(today())) ?? ""))).sort()).toEqual(["SHA256SUMS", "db.dump", "uploads.tar.gz"]);
    expect(await readFile(at("backups/keys/env"), "utf8")).toBe("AUTH_SECRET=made-up\n");
  });

  it("is none when it breaks off, and all others stay", async () => {
    await have("20200101T090000Z", "20200105T090000Z");
    expect(await backup("once", { broken: 1, keepDays: 1 })).not.toContain("backup written");
    expect(await kept()).toEqual(["20200101T090000Z", "20200105T090000Z"]);
  });

  it("is one when only the older ones could not be removed", async () => {
    await have("20200101T090000Z");
    await writeFile(at("bin/rm"), "#!/bin/bash\nexit 1\n", { mode: 0o755 });
    await have(`${today()}T000000Z`);
    const said = await backup("loop", { sleeps: 2, keepDays: 1 });
    expect(said).toContain("old backups could not be removed");
    expect(said).not.toContain("FAILED");
    expect(await kept()).toEqual(["20200101T090000Z", `${today()}T000000Z`, "now"]);
  });

  it("is tried again at night until it works", async () => {
    await have(`${today()}T000000Z`);
    const said = await backup("loop", { broken: 2, sleeps: 4 });
    const [night = 0, ...more] = await waited();
    expect(night).toBeGreaterThan(0);
    expect(night).toBeLessThanOrEqual(86_400);
    expect(more.slice(0, 2)).toEqual([600, 600]);
    expect(said.match(/BACKUP FAILED/g)).toHaveLength(2);
    expect(said.match(/backup written/g)).toHaveLength(1);
    expect(await kept()).toEqual([`${today()}T000000Z`, "now"]);
  });

  it("waits after a start of the machine, until its clock is right and the database is there", async () => {
    await have("20200101T090000Z.partial");
    expect(await backup("loop", { up: 25, notReady: 2, sleeps: 4 })).toContain("backup written");
    expect((await waited()).slice(0, 3)).toEqual([575, 2, 2]);
    expect(await kept()).toEqual(["now"]);
  });

  it("does not wait when only its container was started, and takes none when today has one", async () => {
    await have(`${today()}T000000Z`);
    expect(await backup("loop")).toBe("");
    expect(await waited()).toHaveLength(1);
    expect(await kept()).toEqual([`${today()}T000000Z`]);
  });
});
