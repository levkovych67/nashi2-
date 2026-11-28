import { readFile } from "node:fs/promises";
import { getConfig } from "../config.ts";
import { cachedJson, cachePath, type CacheOptions } from "../http/cache.ts";
import { politeFetch } from "../http/polite.ts";
import { decodeBody } from "./text.ts";
import { writeJsonAtomic } from "../store/files.ts";
import type { SourceError } from "./types.ts";

export type SourceOptions = CacheOptions;

/** Source responses are reused for 30 days (the plan's collect refresh interval). */
export const SOURCE_TTL_DAYS = 30;

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export function buildUrl(base: string, params: Record<string, string | number>): string {
  const url = new URL(base);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  return url.toString();
}

/** Cached polite GET. Returns the parsed body or an error entry (404, network failure, bad JSON); never throws. */
export async function fetchSourceJson<T>(source: string, url: string, opts: SourceOptions): Promise<{ data: T } | { error: SourceError }> {
  try {
    const res = await cachedJson<T>(url, SOURCE_TTL_DAYS, opts);
    if (res.data === null) return { error: { source, message: `${url}: не знайдено (HTTP ${res.status})` } };
    return { data: res.data };
  } catch (e) {
    return { error: { source, message: errorMessage(e) } };
  }
}

interface TextCacheEntry {
  url: string;
  fetchedAt: number;
  status: number;
  body: string;
}

/** Cached polite GET of a text body (XML, HTML). Only 2xx responses are returned and cached; anything else, and failures, become an error entry. */
export async function fetchSourceText(
  source: string,
  url: string,
  opts: SourceOptions,
  extra: { accept: string; maxBytes?: number; html?: boolean },
): Promise<{ text: string; url: string } | { error: SourceError }> {
  try {
    const dataDir = opts.dataDir ?? getConfig().dataDir;
    const now = opts.now ?? Date.now;
    const path = cachePath(dataDir, url);
    try {
      const hit = JSON.parse(await readFile(path, "utf8")) as TextCacheEntry;
      if (now() - hit.fetchedAt < SOURCE_TTL_DAYS * 86_400_000) return { text: hit.body, url: hit.url };
    } catch {
      // no usable cache entry
    }
    const res = await politeFetch(url, { ...opts, accept: extra.accept, maxBytes: extra.maxBytes ?? opts.maxBytes });
    if (res.status < 200 || res.status >= 300) return { error: { source, message: `${url}: HTTP ${res.status}` } };
    const body = extra.html ? decodeBody(res.bytes, res.contentType) : res.body;
    await writeJsonAtomic(path, { url: res.url || url, fetchedAt: now(), status: res.status, body } satisfies TextCacheEntry);
    return { text: body, url: res.url || url };
  } catch (e) {
    return { error: { source, message: errorMessage(e) } };
  }
}
