import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach } from "vitest";
import { resetPoliteState } from "../../src/http/polite.ts";
import type { SourceOptions } from "../../src/sources/fetch.ts";

const FIXTURES = join(import.meta.dirname, "..", "fixtures");

export async function fixture(path: string): Promise<string> {
  return readFile(join(FIXTURES, path), "utf8");
}

export async function fixtureJson<T = any>(path: string): Promise<T> {
  return JSON.parse(await fixture(path)) as T;
}

export type Responder = (url: URL) => Promise<{ status?: number; body: string } | null> | { status?: number; body: string } | null;

/** Offline `fetch`: the first responder that returns non-null wins; no match is a 404. Records requested URLs. */
export function fakeFetch(responders: Responder[]): { fetchImpl: typeof fetch; requests: string[] } {
  const requests: string[] = [];
  const fetchImpl = (async (input: string | URL | Request) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    requests.push(url.href);
    for (const r of responders) {
      const hit = await r(url);
      if (hit) return new Response(hit.body, { status: hit.status ?? 200 });
    }
    return new Response("{}", { status: 404 });
  }) as typeof fetch;
  return { fetchImpl, requests };
}

/** Temp data dir + instant sleep for each test; call inside `describe`. Returns a getter of options for the source adapters. */
export function useSourceEnv(): (fetchImpl: typeof fetch) => SourceOptions {
  let dir = "";
  beforeEach(async () => {
    resetPoliteState();
    dir = await mkdtemp(join(tmpdir(), "scraper-src-"));
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));
  return (fetchImpl) => ({ dataDir: dir, fetchImpl, sleep: async () => {} });
}

export const WIKIDATA_BAND = "Q1008489";
export const MBID_BAND = "87a417d3-f118-43e0-bece-3de1bd90fce0";
