import { beforeEach, describe, expect, it } from "vitest";
import { politeFetch, resetPoliteState, USER_AGENT } from "../src/http/polite.ts";

function fakeClock() {
  let t = 1_000_000;
  const sleeps: number[] = [];
  return {
    sleeps,
    now: () => t,
    sleep: async (ms: number) => {
      sleeps.push(ms);
      t += ms;
    },
  };
}

function textResponse(body: string, init: ResponseInit = {}): Response {
  return new Response(body, { status: 200, headers: { "content-type": "text/plain" }, ...init });
}

beforeEach(() => resetPoliteState());

describe("politeFetch", () => {
  it("sends the User-Agent and Accept headers", async () => {
    const clock = fakeClock();
    let seen: Headers | undefined;
    const fetchImpl = (async (_u: unknown, init?: RequestInit) => {
      seen = new Headers(init?.headers);
      return textResponse("ok");
    }) as typeof fetch;
    const res = await politeFetch("https://example.org/a", { ...clock, fetchImpl, accept: "application/json" });
    expect(USER_AGENT).toBe("NashiScraper/1.0 (+https://nashi.now)");
    expect(seen?.get("user-agent")).toBe(USER_AGENT);
    expect(seen?.get("accept")).toBe("application/json");
    expect(res).toMatchObject({ status: 200, url: "https://example.org/a", contentType: "text/plain", body: "ok" });
  });

  it("waits the per-host interval between two requests to the same host", async () => {
    const clock = fakeClock();
    const fetchImpl = (async () => textResponse("x")) as typeof fetch;
    await politeFetch("https://musicbrainz.org/ws/1", { ...clock, fetchImpl });
    await politeFetch("https://musicbrainz.org/ws/2", { ...clock, fetchImpl });
    expect(clock.sleeps).toEqual([1100]);
  });

  it("uses 1000 ms for Wikimedia hosts and 300 ms for others, independent per host", async () => {
    const clock = fakeClock();
    const fetchImpl = (async () => textResponse("x")) as typeof fetch;
    for (const host of ["uk.wikipedia.org", "commons.wikimedia.org", "www.wikidata.org", "example.com"]) {
      await politeFetch(`https://${host}/1`, { ...clock, fetchImpl });
      await politeFetch(`https://${host}/2`, { ...clock, fetchImpl });
    }
    expect(clock.sleeps).toEqual([1000, 1000, 1000, 300]);
  });

  it("serialises concurrent requests to one host", async () => {
    const clock = fakeClock();
    let active = 0;
    let maxActive = 0;
    const fetchImpl = (async () => {
      active++;
      maxActive = Math.max(maxActive, active);
      await Promise.resolve();
      active--;
      return textResponse("x");
    }) as typeof fetch;
    await Promise.all([1, 2, 3].map((i) => politeFetch(`https://example.com/${i}`, { ...clock, fetchImpl })));
    expect(maxActive).toBe(1);
    expect(clock.sleeps).toEqual([300, 300]);
  });

  it("honours Retry-After on 429 and retries", async () => {
    const clock = fakeClock();
    let calls = 0;
    const fetchImpl = (async () => {
      calls++;
      return calls === 1 ? new Response("", { status: 429, headers: { "retry-after": "2" } }) : textResponse("ok");
    }) as typeof fetch;
    const res = await politeFetch("https://example.com/a", { ...clock, fetchImpl });
    expect(res.body).toBe("ok");
    expect(calls).toBe(2);
    expect(clock.sleeps).toContain(2000);
  });

  it("fails after 3 retries (4 attempts) on persistent 503", async () => {
    const clock = fakeClock();
    let calls = 0;
    const fetchImpl = (async () => {
      calls++;
      return new Response("", { status: 503 });
    }) as typeof fetch;
    await expect(politeFetch("https://example.com/a", { ...clock, fetchImpl })).rejects.toMatchObject({ code: "RETRIES_EXHAUSTED" });
    expect(calls).toBe(4);
  });

  it("retries network errors and then gives up", async () => {
    const clock = fakeClock();
    let calls = 0;
    const fetchImpl = (async () => {
      calls++;
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    await expect(politeFetch("https://example.com/a", { ...clock, fetchImpl })).rejects.toMatchObject({ code: "RETRIES_EXHAUSTED" });
    expect(calls).toBe(4);
  });

  it("returns 404 without retrying", async () => {
    const clock = fakeClock();
    let calls = 0;
    const fetchImpl = (async () => {
      calls++;
      return new Response("nope", { status: 404 });
    }) as typeof fetch;
    const res = await politeFetch("https://example.com/a", { ...clock, fetchImpl });
    expect(res.status).toBe(404);
    expect(calls).toBe(1);
  });

  it("rejects bodies over maxBytes with TOO_LARGE", async () => {
    const clock = fakeClock();
    const fetchImpl = (async () => textResponse("x".repeat(100))) as typeof fetch;
    await expect(politeFetch("https://example.com/a", { ...clock, fetchImpl, maxBytes: 50 })).rejects.toMatchObject({ code: "TOO_LARGE" });
  });

  it("rejects when Content-Length already exceeds maxBytes", async () => {
    const clock = fakeClock();
    const fetchImpl = (async () => textResponse("x", { headers: { "content-length": "999999999" } })) as typeof fetch;
    await expect(politeFetch("https://example.com/a", { ...clock, fetchImpl })).rejects.toMatchObject({ code: "TOO_LARGE" });
  });

  it("passes a timeout signal to fetch", async () => {
    const clock = fakeClock();
    let signal: AbortSignal | null | undefined;
    const fetchImpl = (async (_u: unknown, init?: RequestInit) => {
      signal = init?.signal;
      return textResponse("x");
    }) as typeof fetch;
    await politeFetch("https://example.com/a", { ...clock, fetchImpl });
    expect(signal).toBeInstanceOf(AbortSignal);
  });

  it("stops at once when Retry-After exceeds 60 s", async () => {
    const clock = fakeClock();
    let calls = 0;
    const fetchImpl = (async () => {
      calls++;
      return new Response("", { status: 429, headers: { "retry-after": "3600" } });
    }) as typeof fetch;
    await expect(politeFetch("https://example.com/a", { ...clock, fetchImpl })).rejects.toMatchObject({ code: "RETRIES_EXHAUSTED" });
    expect(calls).toBe(1);
    expect(clock.sleeps.every((s) => s <= 60_000)).toBe(true);
  });

  it.each(["-5", "soon-ish"])("stops at once on invalid Retry-After %s", async (value) => {
    const clock = fakeClock();
    let calls = 0;
    const fetchImpl = (async () => {
      calls++;
      return new Response("", { status: 503, headers: { "retry-after": value } });
    }) as typeof fetch;
    await expect(politeFetch("https://example.com/a", { ...clock, fetchImpl })).rejects.toMatchObject({ code: "RETRIES_EXHAUSTED" });
    expect(calls).toBe(1);
  });

  it("accepts the HTTP-date form within the cap and refuses a far-future date", async () => {
    const clock = fakeClock();
    let calls = 0;
    const soon = new Date(1_000_000 + 5000).toUTCString();
    const fetchImpl = (async () => {
      calls++;
      return calls === 1 ? new Response("", { status: 429, headers: { "retry-after": soon } }) : textResponse("ok");
    }) as typeof fetch;
    const res = await politeFetch("https://example.com/a", { ...clock, fetchImpl });
    expect(res.body).toBe("ok");
    expect(clock.sleeps.some((s) => s >= 4000 && s <= 5000)).toBe(true);

    const far = new Date(1_000_000 + 3_600_000).toUTCString();
    const farFetch = (async () => new Response("", { status: 429, headers: { "retry-after": far } })) as typeof fetch;
    await expect(politeFetch("https://example.com/b", { ...clock, fetchImpl: farFetch })).rejects.toMatchObject({ code: "RETRIES_EXHAUSTED" });
  });

  it("does not add the host interval after a Retry-After sleep", async () => {
    const clock = fakeClock();
    let calls = 0;
    const fetchImpl = (async () => {
      calls++;
      return calls === 1 ? new Response("", { status: 429, headers: { "retry-after": "2" } }) : textResponse("ok");
    }) as typeof fetch;
    await politeFetch("https://musicbrainz.org/a", { ...clock, fetchImpl });
    expect(clock.sleeps).toEqual([2000]);
  });
});
