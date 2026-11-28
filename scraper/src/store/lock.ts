import { randomUUID } from "node:crypto";
import { link, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { uptime } from "node:os";
import { join } from "node:path";

/** Contents of `<dataDir>/.lock`. */
export interface LockInfo {
  pid: number;
  startedAt: string;
  command: string;
}

export function lockPath(dataDir: string): string {
  return join(dataDir, ".lock");
}

async function readLock(path: string): Promise<LockInfo | null> {
  try {
    const info = JSON.parse(await readFile(path, "utf8")) as Partial<LockInfo>;
    return typeof info.pid === "number" && typeof info.startedAt === "string" ? (info as LockInfo) : null;
  } catch {
    return null;
  }
}

/** A holder is alive when it started after the last boot (pids are reused across reboots) and its pid still exists. */
function isAlive(info: LockInfo): boolean {
  const bootedAt = Date.now() - uptime() * 1000;
  if (!(Date.parse(info.startedAt) >= bootedAt)) return false;
  try {
    process.kill(info.pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM"; // exists, owned by someone else
  }
}

/**
 * Takes the data-dir lock so two runs (manual and launchd, say) never work on the same files or submit the same
 * artists twice. The file appears atomically with its contents (hard link of a temp file). A lock whose process is gone,
 * that predates the last boot or that cannot be read is taken over. Returns the release function.
 */
export async function acquireLock(dataDir: string, command: string): Promise<() => Promise<void>> {
  await mkdir(dataDir, { recursive: true });
  const path = lockPath(dataDir);
  const mine: LockInfo = { pid: process.pid, startedAt: new Date().toISOString(), command };
  const tmp = `${path}.${process.pid}.${randomUUID()}.tmp`;
  await writeFile(tmp, JSON.stringify(mine) + "\n", "utf8");
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await link(tmp, path);
        return async () => {
          const now = await readLock(path);
          if (now && now.pid === mine.pid && now.startedAt === mine.startedAt) await rm(path, { force: true });
        };
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      }
      const holder = await readLock(path);
      if (holder && isAlive(holder)) {
        throw new Error(
          `Інший запуск скрейпера вже працює (команда «${holder.command}», pid ${holder.pid}, з ${holder.startedAt}). Дочекайтеся його завершення; якщо такого процесу вже немає, видаліть ${path}.`,
        );
      }
      await rm(path, { force: true }); // stale
    }
    throw new Error(`Не вдалося взяти блокування ${path}`);
  } finally {
    await rm(tmp, { force: true });
  }
}

/** Runs `fn` while holding the data-dir lock; releases it afterwards, also on error. */
export async function withLock<T>(dataDir: string, command: string, fn: () => Promise<T>): Promise<T> {
  const release = await acquireLock(dataDir, command);
  try {
    return await fn();
  } finally {
    await release();
  }
}
