import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cachedJson } from "../src/http/cache.ts";
import { resetPoliteState } from "../src/http/polite.ts";

const DAY = 86_400_000;
let dir: string;
beforeEach(async () => {
  resetPoliteState();
  dir = await mkdtemp(join(tmpdir(), "scraper-cache-"));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

function setup(responses: Array<{ status: number; body: string }>) {
  let t = 1_000_000;
  let calls = 0;
  const fetchImpl = (async () => {
    const r = responses[Math.min(calls, responses.length - 1)]!;
    calls++;
    return new Response(r.body, { status: r.status });
  }) as typeof fetch;
  return {
    calls: () => calls,
    advance: (ms: number) => (t += ms),
    opts: { dataDir: dir, fetchImpl, now: () => t, sleep: async (ms: number) => void (t += ms) },
  };
}

describe("cachedJson", () => {
  it("second call is served from disk without touching the network", async () => {
    const s = setup([{ status: 200, body: '{"a":1}' }]);
    expect(await cachedJson<{ a: number }>("https://example.com/x", 30, s.opts)).toEqual({ status: 200, data: { a: 1 } });
    expect(await cachedJson<{ a: number }>("https://example.com/x", 30, s.opts)).toEqual({ status: 200, data: { a: 1 } });
    expect(s.calls()).toBe(1);
  });

  it("refetches after the TTL has expired", async () => {
    const s = setup([{ status: 200, body: '{"a":1}' }, { status: 200, body: '{"a":2}' }]);
    await cachedJson("https://example.com/x", 30, s.opts);
    s.advance(29 * DAY);
    expect((await cachedJson<{ a: number }>("https://example.com/x", 30, s.opts)).data).toEqual({ a: 1 });
    s.advance(2 * DAY);
    expect((await cachedJson<{ a: number }>("https://example.com/x", 30, s.opts)).data).toEqual({ a: 2 });
    expect(s.calls()).toBe(2);
  });

  it("caches 404 as null data", async () => {
    const s = setup([{ status: 404, body: "not found" }]);
    expect(await cachedJson("https://example.com/missing", 30, s.opts)).toEqual({ status: 404, data: null });
    expect(await cachedJson("https://example.com/missing", 30, s.opts)).toEqual({ status: 404, data: null });
    expect(s.calls()).toBe(1);
  });

  it("throws on other non-2xx statuses and does not cache them", async () => {
    const s = setup([{ status: 403, body: "no" }, { status: 200, body: "{}" }]);
    await expect(cachedJson("https://example.com/x", 30, s.opts)).rejects.toMatchObject({ code: "HTTP_ERROR" });
    expect((await cachedJson("https://example.com/x", 30, s.opts)).status).toBe(200);
  });

  it("throws on invalid JSON", async () => {
    const s = setup([{ status: 200, body: "<html>" }]);
    await expect(cachedJson("https://example.com/x", 30, s.opts)).rejects.toMatchObject({ code: "BAD_JSON" });
  });
});
