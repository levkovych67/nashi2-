import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { loadConfig } from "../config.ts";
import { writeJsonAtomic } from "../store/files.ts";
import { PoliteError, politeFetch, type PoliteOptions } from "./polite.ts";

const DAY_MS = 86_400_000;

export interface CacheOptions extends PoliteOptions {
  dataDir?: string;
}

interface CacheEntry<T> {
  url: string;
  fetchedAt: number;
  status: number;
  data: T | null;
}

export function cachePath(dataDir: string, url: string): string {
  const host = new URL(url).hostname.toLowerCase();
  const hash = createHash("sha1").update(url).digest("hex");
  return join(dataDir, "cache", host, `${hash}.json`);
}

async function readEntry<T>(path: string): Promise<CacheEntry<T> | null> {
  try {
    return JSON.parse(await readFile(path, "utf8")) as CacheEntry<T>;
  } catch {
    return null;
  }
}

/** GET url as JSON with an on-disk cache. 404 is cached too (data: null); other non-2xx statuses throw and are not cached. */
export async function cachedJson<T>(url: string, ttlDays: number, opts: CacheOptions = {}): Promise<{ status: number; data: T | null }> {
  const dataDir = opts.dataDir ?? loadConfig().dataDir;
  const now = opts.now ?? Date.now;
  const path = cachePath(dataDir, url);

  const hit = await readEntry<T>(path);
  if (hit && now() - hit.fetchedAt < ttlDays * DAY_MS) return { status: hit.status, data: hit.data };

  const res = await politeFetch(url, { ...opts, accept: opts.accept ?? "application/json" });
  let data: T | null = null;
  if (res.status >= 200 && res.status < 300) {
    try {
      data = JSON.parse(res.body) as T;
    } catch {
      throw new PoliteError("BAD_JSON", `${url}: відповідь не є JSON`);
    }
  } else if (res.status !== 404) {
    throw new PoliteError("HTTP_ERROR", `${url}: HTTP ${res.status}`);
  }
  await writeJsonAtomic(path, { url, fetchedAt: now(), status: res.status, data } satisfies CacheEntry<T>);
  return { status: res.status, data };
}
