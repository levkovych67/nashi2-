import { cachedJson, type CacheOptions } from "../http/cache.ts";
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
