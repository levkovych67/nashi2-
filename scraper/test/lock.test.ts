import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { acquireLock, lockPath, withLock } from "../src/store/lock.ts";

let dir = "";
beforeEach(async () => void (dir = await mkdtemp(join(tmpdir(), "scraper-lock-"))));
afterEach(() => rm(dir, { recursive: true, force: true }));

const exists = (p: string) => stat(p).then(() => true, () => false);

describe("data-dir lock", () => {
  it("writes pid and start time, refuses a second holder with a clear message, and frees the lock on release", async () => {
    const release = await acquireLock(dir, "synthesize");
    const info = JSON.parse(await readFile(lockPath(dir), "utf8"));
    expect(info).toMatchObject({ pid: process.pid, command: "synthesize" });
    expect(Date.parse(info.startedAt)).toBeGreaterThan(0);
    await expect(acquireLock(dir, "collect")).rejects.toThrow(/Інший запуск скрейпера вже працює.*synthesize.*pid \d+/s);
    await release();
    expect(await exists(lockPath(dir))).toBe(false);
    const again = await acquireLock(dir, "collect");
    await again();
  });

  it("takes over a lock whose process is gone", async () => {
    const dead = spawnSync(process.execPath, ["-e", ""]).pid;
    await writeFile(lockPath(dir), JSON.stringify({ pid: dead, startedAt: new Date().toISOString(), command: "collect" }));
    const release = await acquireLock(dir, "synthesize");
    expect(JSON.parse(await readFile(lockPath(dir), "utf8")).pid).toBe(process.pid);
    await release();
  });

  it("takes over a lock written before the last boot (the pid may belong to another process now)", async () => {
    await writeFile(lockPath(dir), JSON.stringify({ pid: process.pid, startedAt: "1970-01-02T00:00:00.000Z", command: "collect" }));
    const release = await acquireLock(dir, "synthesize");
    await release();
  });

  it("takes over an unreadable lock file", async () => {
    await writeFile(lockPath(dir), "garbage");
    const release = await acquireLock(dir, "synthesize");
    await release();
  });

  it("release does not remove somebody else's lock", async () => {
    const release = await acquireLock(dir, "synthesize");
    await writeFile(lockPath(dir), JSON.stringify({ pid: process.pid, startedAt: new Date(Date.now() + 1000).toISOString(), command: "other" }));
    await release();
    expect(await exists(lockPath(dir))).toBe(true);
  });

  it("withLock releases after the work, also when it throws, and creates the data dir", async () => {
    const nested = join(dir, "new", "data");
    expect(await withLock(nested, "collect", async () => 42)).toBe(42);
    await expect(withLock(nested, "collect", async () => { throw new Error("boom"); })).rejects.toThrow("boom");
    expect(await exists(lockPath(nested))).toBe(false);
  });
});
