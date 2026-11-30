import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminApiError, DELETE_TIMEOUT_MS, LIST_TIMEOUT_MS, MAX_BODY_BYTES, NashiAdminClient, dispatcherFor, PUT_TIMEOUT_MS } from "../src/backend/client.ts";
import type { EnrichmentInput, EnrichmentTarget } from "../src/backend/types.ts";
import { readHiddenTargets, runSync } from "../src/sync.ts";

afterEach(() => vi.restoreAllMocks());

function target(id: string, over: Partial<EnrichmentTarget> = {}): EnrichmentTarget {
  return {
    id,
    slug: `slug-${id}`,
    name: `Artist ${id}`,
    kind: "PERSON",
    status: "PUBLISHED",
    source: "WIKIPEDIA",
    wikidataId: null,
    wikiTitle: null,
    dates: { birth: null, death: null, activeFrom: null, activeTo: null },
    placeName: null,
    links: [],
    youtubeChannelUrl: null,
    enrichment: null,
    ...over,
  } as EnrichmentTarget;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

const noSleep = async () => {};

function input(): EnrichmentInput {
  return { contentHash: "h", aiModel: "m", biography: { paragraphs: ["x"], sources: [], license: "CC BY-SA 4.0" }, images: [], works: [], videos: [], music: [], projects: [], products: [], links: [] } as EnrichmentInput;
}

describe("NashiAdminClient.listTargets", () => {
  it("reads all pages of 500 with the bearer header", async () => {
    const calls: { url: string; auth: string | null; signal: unknown }[] = [];
    const fetchImpl = (async (u: unknown, init?: RequestInit) => {
      calls.push({ url: String(u), auth: new Headers(init?.headers).get("authorization"), signal: init?.signal });
      const page = Number(new URL(String(u)).searchParams.get("page"));
      return json({ items: page === 0 ? [target("a"), target("b")] : [target("c")], page, size: 500, total: 3 });
    }) as typeof fetch;
    const client = new NashiAdminClient("https://api.test/api/v2/", "secret", fetchImpl, noSleep);
    const all = await client.listTargets();
    expect(all.map((t) => t.id)).toEqual(["a", "b", "c"]);
    expect(calls.map((c) => c.url)).toEqual([
      "https://api.test/api/v2/admin/enrichment/artists?page=0&size=500",
      "https://api.test/api/v2/admin/enrichment/artists?page=1&size=500",
    ]);
    expect(calls.every((c) => c.auth === "Bearer secret")).toBe(true);
  });

  it("stops on an empty page even if total is larger", async () => {
    const fetchImpl = (async () => json({ items: [], page: 0, size: 500, total: 9 })) as typeof fetch;
    expect(await new NashiAdminClient("https://api.test", "t", fetchImpl, noSleep).listTargets()).toEqual([]);
  });

  it("401 says the token is wrong, without printing it", async () => {
    const fetchImpl = (async () => json({ code: "UNAUTHORIZED", title: "x", status: 401 }, 401)) as typeof fetch;
    const err = await new NashiAdminClient("https://api.test", "topsecret", fetchImpl, noSleep).listTargets().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AdminApiError);
    expect(err).toMatchObject({ status: 401, code: "UNAUTHORIZED", message: "Неправильний NASHI_ADMIN_API_TOKEN" });
    expect(String((err as Error).message)).not.toContain("topsecret");
  });

  it("404 on list says the admin API is disabled", async () => {
    const fetchImpl = (async () => json({ code: "NOT_FOUND" }, 404)) as typeof fetch;
    await expect(new NashiAdminClient("https://api.test", "t", fetchImpl, noSleep).listTargets()).rejects.toMatchObject({
      status: 404,
      message: "Адмін-API вимкнене на сервері: задайте NASHI_ADMIN_API_TOKEN в infra/.env",
    });
  });

  it("retries 502/503/504 twice and then succeeds or gives up", async () => {
    let calls = 0;
    const sleeps: number[] = [];
    const ok = (async () => (++calls < 3 ? new Response("bad gateway", { status: 502 }) : json({ items: [target("a")], page: 0, size: 500, total: 1 }))) as typeof fetch;
    const all = await new NashiAdminClient("https://api.test", "t", ok, async (ms) => void sleeps.push(ms)).listTargets();
    expect(all).toHaveLength(1);
    expect(calls).toBe(3);
    expect(sleeps).toHaveLength(2);

    let n = 0;
    const down = (async () => (n++, new Response("", { status: 503 }))) as typeof fetch;
    await expect(new NashiAdminClient("https://api.test", "t", down, noSleep).listTargets()).rejects.toMatchObject({ status: 503 });
    expect(n).toBe(3);
  });

  it("wraps network failures", async () => {
    const fetchImpl = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    await expect(new NashiAdminClient("https://api.test", "t", fetchImpl, noSleep).listTargets()).rejects.toMatchObject({ code: "NETWORK" });
  });

  it("uses a 60 s timeout for list", async () => {
    const spy = vi.spyOn(AbortSignal, "timeout");
    const fetchImpl = (async () => json({ items: [], page: 0, size: 500, total: 0 })) as typeof fetch;
    await new NashiAdminClient("https://api.test", "t", fetchImpl, noSleep).listTargets();
    expect(spy).toHaveBeenCalledWith(LIST_TIMEOUT_MS);
    expect(LIST_TIMEOUT_MS).toBe(60_000);
  });
});

describe("NashiAdminClient.putEnrichment / deleteEnrichment", () => {
  it("PUTs a string JSON body with bearer and a 15 min timeout", async () => {
    const spy = vi.spyOn(AbortSignal, "timeout");
    let seen: { url: string; method?: string; body: unknown; headers: Headers } | undefined;
    const result = { artistId: "a1", slug: "s", storedImages: 1, linkedImages: 0, skippedImages: [], updatedAt: "2026-11-28T10:00:00Z" };
    const fetchImpl = (async (u: unknown, init?: RequestInit) => {
      seen = { url: String(u), method: init?.method, body: init?.body, headers: new Headers(init?.headers) };
      return json(result);
    }) as typeof fetch;
    const res = await new NashiAdminClient("https://api.test/api/v2", "secret", fetchImpl, noSleep).putEnrichment("a1", input());
    expect(res).toEqual(result);
    expect(seen?.url).toBe("https://api.test/api/v2/admin/enrichment/artists/a1");
    expect(seen?.method).toBe("PUT");
    expect(typeof seen?.body).toBe("string");
    expect(seen?.headers.get("authorization")).toBe("Bearer secret");
    expect(seen?.headers.get("content-type")).toBe("application/json");
    expect(spy).toHaveBeenCalledWith(PUT_TIMEOUT_MS);
    expect(PUT_TIMEOUT_MS).toBeGreaterThanOrEqual(15 * 60_000);
  });

  it("refuses a body over 512 KB without calling the server", async () => {
    let calls = 0;
    const fetchImpl = (async () => (calls++, json({}))) as typeof fetch;
    const big = { ...input(), biography: { paragraphs: ["я".repeat(MAX_BODY_BYTES)], sources: [], license: "x" } } as EnrichmentInput;
    await expect(new NashiAdminClient("https://api.test", "t", fetchImpl, noSleep).putEnrichment("a1", big)).rejects.toMatchObject({
      code: "BODY_TOO_LARGE",
      message: expect.stringContaining("512 КБ"),
    });
    expect(calls).toBe(0);
  });

  it("400 parses errors[] into fieldErrors", async () => {
    const fetchImpl = (async () =>
      json({ code: "VALIDATION_FAILED", errors: [{ field: "images[2].credit.sourceUrl", message: "must be absolute" }, { field: "body", message: "too big" }] }, 400)) as typeof fetch;
    const err = (await new NashiAdminClient("https://api.test", "t", fetchImpl, noSleep).putEnrichment("a1", input()).catch((e: unknown) => e)) as AdminApiError;
    expect(err.status).toBe(400);
    expect(err.code).toBe("VALIDATION_FAILED");
    expect(err.fieldErrors).toEqual([
      { field: "images[2].credit.sourceUrl", message: "must be absolute" },
      { field: "body", message: "too big" },
    ]);
    expect(err.message).toContain("images[2].credit.sourceUrl: must be absolute");
  });

  it("DELETEs and resolves on 204", async () => {
    let method: string | undefined;
    const fetchImpl = (async (_u: unknown, init?: RequestInit) => {
      method = init?.method;
      return new Response(null, { status: 204 });
    }) as typeof fetch;
    await expect(new NashiAdminClient("https://api.test", "t", fetchImpl, noSleep).deleteEnrichment("a1")).resolves.toBeUndefined();
    expect(method).toBe("DELETE");
  });
});

describe("runSync", () => {
  it("skips HIDDEN, writes targets.json and counts without / stale enrichment", async () => {
    const now = Date.parse("2026-11-28T00:00:00Z");
    const fresh = { contentHash: "h", updatedAt: "2026-11-01T00:00:00Z" };
    const old = { contentHash: "h", updatedAt: "2026-06-01T00:00:00Z" };
    const items = [target("a"), target("b", { enrichment: fresh }), target("c", { enrichment: old }), target("d", { status: "HIDDEN" })];
    const fetchImpl = (async () => json({ items, page: 0, size: 500, total: 4 })) as typeof fetch;
    const dir = await mkdtemp(join(tmpdir(), "sync-"));
    const summary = await runSync(new NashiAdminClient("https://api.test", "t", fetchImpl, noSleep), dir, now);
    expect(summary).toMatchObject({ total: 3, withoutEnrichment: 1, stale: 1, hidden: 1 });
    const saved = JSON.parse(await readFile(join(dir, "targets.json"), "utf8")) as EnrichmentTarget[];
    expect(saved.map((t) => t.id)).toEqual(["a", "b", "c"]);
    // the hidden ones are kept apart for the portrait mode (D-143)
    expect(((await readHiddenTargets(dir)) as EnrichmentTarget[]).map((t) => t.id)).toEqual(["d"]);
  });

  it("keeps the disciplines the server sends and counts by the primary one; none means MUSIC", async () => {
    const items = [target("a"), target("b", { disciplines: ["PAINTING", "LITERATURE"] } as Partial<EnrichmentTarget>), target("c", { disciplines: ["LITERATURE"] } as Partial<EnrichmentTarget>)];
    const fetchImpl = (async () => json({ items, page: 0, size: 500, total: 3 })) as typeof fetch;
    const dir = await mkdtemp(join(tmpdir(), "sync-"));
    const summary = await runSync(new NashiAdminClient("https://api.test", "t", fetchImpl, noSleep), dir);
    expect(summary.byDiscipline).toMatchObject({ MUSIC: 1, PAINTING: 1, LITERATURE: 1, ACTING: 0 });
    const saved = JSON.parse(await readFile(join(dir, "targets.json"), "utf8")) as EnrichmentTarget[];
    expect(saved[1]!.disciplines).toEqual(["PAINTING", "LITERATURE"]);
    expect(saved[0]!.disciplines).toBeUndefined();
  });

  it("an older data dir without targets-hidden.json has no hidden artists", async () => {
    expect(await readHiddenTargets(await mkdtemp(join(tmpdir(), "sync-")))).toEqual([]);
  });
});

describe("client robustness", () => {
  const put = (fetchImpl: typeof fetch, sleep: (ms: number) => Promise<void> = noSleep) => new NashiAdminClient("https://api.test", "t", fetchImpl, sleep).putEnrichment("a1", input());

  it("passes a dispatcher with headers/body timeouts above the PUT timeout", async () => {
    let init: (RequestInit & { dispatcher?: unknown }) | undefined;
    const fetchImpl = (async (_u: unknown, i?: RequestInit) => {
      init = i;
      return json({ artistId: "a1" });
    }) as typeof fetch;
    await put(fetchImpl);
    const opts = (init?.dispatcher as { [k: symbol]: { headersTimeout?: number; bodyTimeout?: number } } | undefined) ?? {};
    const sym = Object.getOwnPropertySymbols(opts).find((s) => s.toString().includes("options"));
    const o = sym ? opts[sym] : undefined;
    expect(init?.dispatcher).toBeDefined();
    expect(o?.headersTimeout).toBeGreaterThanOrEqual(PUT_TIMEOUT_MS);
    expect(o?.bodyTimeout).toBeGreaterThanOrEqual(PUT_TIMEOUT_MS);
  });

  it("dispatcher for list/delete is sized to 60 s", async () => {
    expect(dispatcherFor(DELETE_TIMEOUT_MS)).not.toBe(dispatcherFor(PUT_TIMEOUT_MS));
    expect(dispatcherFor(PUT_TIMEOUT_MS)).toBe(dispatcherFor(PUT_TIMEOUT_MS));
  });

  it.each([400, 401, 500])("does not retry PUT on %i", async (status) => {
    let calls = 0;
    const fetchImpl = (async () => (calls++, json({ code: "X" }, status))) as typeof fetch;
    await expect(put(fetchImpl)).rejects.toMatchObject({ status });
    expect(calls).toBe(1);
  });

  it("retries PUT on 503 and honours Retry-After capped at 60 s", async () => {
    let calls = 0;
    const sleeps: number[] = [];
    const fetchImpl = (async () => {
      calls++;
      if (calls === 1) return new Response("", { status: 503, headers: { "retry-after": "7" } });
      if (calls === 2) return new Response("", { status: 503, headers: { "retry-after": "3600" } });
      return json({ artistId: "a1" });
    }) as typeof fetch;
    await put(fetchImpl, async (ms) => void sleeps.push(ms));
    expect(calls).toBe(3);
    expect(sleeps).toEqual([7000, 60_000]);
  });

  it("wraps a malformed 200 body", async () => {
    const fetchImpl = (async () => new Response("<html>", { status: 200 })) as typeof fetch;
    await expect(put(fetchImpl)).rejects.toMatchObject({ code: "BAD_RESPONSE", message: expect.stringContaining("не JSON") });
  });

  it("404 on PUT names the artist", async () => {
    const fetchImpl = (async () => json({ code: "NOT_FOUND" }, 404)) as typeof fetch;
    await expect(put(fetchImpl)).rejects.toMatchObject({ message: "Митця не знайдено на сервері (або адмін-API вимкнене): a1" });
  });
});
