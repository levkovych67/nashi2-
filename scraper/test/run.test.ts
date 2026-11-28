import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EnrichmentInput, EnrichmentResult, EnrichmentTarget } from "../src/backend/types.ts";
import type { ProfileDraft } from "../src/claude/schema.ts";
import { resetPoliteState } from "../src/http/polite.ts";
import { resetRobotsCache } from "../src/http/robots.ts";
import { outPath } from "../src/assemble/assemble.ts";
import { writeReport } from "../src/report.ts";
import { runPipeline } from "../src/run.ts";
import { readState } from "../src/store/state.ts";
import type { AdminClient } from "../src/export/export.ts";
import { fakeFetch, fixture, type Responder } from "./helpers/fixtures.ts";
import { FakeClaude, fakeMessage } from "./helpers/claude.ts";

const version = vi.hoisted(() => ({ current: "2026-11-28.2" }));
vi.mock("../src/claude/prompt.ts", async (importOriginal) => {
  const m = await importOriginal<typeof import("../src/claude/prompt.ts")>();
  return {
    ...m,
    get PROMPT_VERSION() {
      return version.current;
    },
  };
});

let dir = "";
beforeEach(async () => {
  version.current = "2026-11-28.2";
  resetPoliteState();
  resetRobotsCache();
  dir = await mkdtemp(join(tmpdir(), "scraper-run-"));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const NOW = () => Date.parse("2026-11-28T10:00:00Z");
const cfg = () => ({ dataDir: dir, model: "claude-opus-5-5", effort: "medium" as const, confirmUsd: 5 });

function target(id: string, over: Partial<EnrichmentTarget> = {}): EnrichmentTarget {
  return {
    id, slug: `slug-${id}`, name: `Артист ${id}`, kind: "BAND", status: "PUBLISHED", source: "WIKIPEDIA", wikidataId: null, wikiTitle: `Артист ${id}`,
    dates: { birth: null, death: null, activeFrom: null, activeTo: null }, placeName: null, links: [], youtubeChannelUrl: null, enrichment: null, ...over,
  } as EnrichmentTarget;
}

/** In-memory admin API: remembers what was PUT and reports it back in the target list. */
class FakeServer implements AdminClient {
  store = new Map<string, { contentHash: string; updatedAt: string }>();
  puts: string[] = [];
  base: EnrichmentTarget[];
  constructor(base: EnrichmentTarget[]) {
    this.base = base;
  }
  listTargets = async () => this.base.map((t) => ({ ...t, enrichment: this.store.get(t.id) ?? t.enrichment }));
  putEnrichment = async (id: string, input: EnrichmentInput): Promise<EnrichmentResult> => {
    this.puts.push(id);
    const updatedAt = new Date(NOW()).toISOString();
    this.store.set(id, { contentHash: input.contentHash, updatedAt });
    return { artistId: id, slug: `slug-${id}`, storedImages: 0, linkedImages: 0, skippedImages: [], updatedAt };
  };
  deleteEnrichment = async (id: string) => void this.store.delete(id);
}

const wikipedia: Responder = async (u) => (u.hostname.endsWith(".wikipedia.org") ? { body: await fixture("wikipedia/uk-Okean-Elzy.json") } : null);

const draft: ProfileDraft = {
  sourceChecks: [{ documentId: "wp-uk", verdict: "SAME" }],
  biography: { paragraphs: [{ text: "Український гурт.", documentIds: ["wp-uk"] }], usesWikipediaText: true },
  photos: [], works: [], music: [], videos: [], projects: [], products: [], links: [],
  needsReview: false,
  reviewNotes: [],
};

function setup(targets: EnrichmentTarget[]) {
  const server = new FakeServer(targets);
  const claude = new FakeClaude();
  claude.directReply = () => fakeMessage({ text: JSON.stringify(draft) });
  const { fetchImpl, requests } = fakeFetch([wikipedia]);
  const go = (opts: Partial<Parameters<typeof runPipeline>[2]> = {}) =>
    runPipeline(cfg(), { admin: server, claude: () => claude, source: { fetchImpl, sleep: async () => {}, now: NOW }, sleep: async () => {} }, { mode: "direct", ...opts });
  return { server, claude, requests, go };
}

describe("run", () => {
  it("takes two artists all the way to the server", async () => {
    const { server, claude, go } = setup([target("a1"), target("a2")]);
    const s = await go();
    expect(s.sync.total).toBe(2);
    expect(s.collect.processed).toBe(2);
    expect(s.synthesize.done).toBe(2);
    expect(s.assemble.assembled).toBe(2);
    expect(s.export.exported).toBe(2);
    expect(server.puts).toEqual(["a1", "a2"]);
    expect(claude.direct).toHaveLength(2);
    const out = JSON.parse(await readFile(outPath(dir, "a1"), "utf8")) as EnrichmentInput;
    expect(out.biography?.paragraphs).toEqual(["Український гурт."]);
    expect((await readState("a1", dir))?.export?.status).toBe("done");
  });

  it("does nothing the second time", async () => {
    const { server, claude, requests, go } = setup([target("a1"), target("a2")]);
    await go();
    const calls = { claude: claude.calls.length, puts: server.puts.length, http: requests.length };
    const s = await go();
    expect(s.collect.processed).toBe(0);
    expect(s.synthesize.selected).toBe(0);
    expect(s.assemble).toMatchObject({ assembled: 0, unchanged: 2 });
    expect(s.export).toMatchObject({ exported: 0, unchanged: 2 });
    expect({ claude: claude.calls.length, puts: server.puts.length, http: requests.length }).toEqual(calls);
  });

  it("a new PROMPT_VERSION re-runs only synthesize and export", async () => {
    const { server, claude, requests, go } = setup([target("a1"), target("a2")]);
    await go();
    const http = requests.length;
    version.current = "2026-12-01.1";
    // a different answer, so the profile really changes
    claude.directReply = () => fakeMessage({ text: JSON.stringify({ ...draft, biography: { ...draft.biography!, paragraphs: [{ text: "Оновлений текст.", documentIds: ["wp-uk"] }] } }) });
    const s = await go();
    expect(s.collect.processed).toBe(0);
    expect(requests.length).toBe(http); // nothing was fetched again
    expect(s.synthesize.done).toBe(2);
    expect(s.export.exported).toBe(2);
    expect(server.puts).toEqual(["a1", "a2", "a1", "a2"]);
    expect(claude.direct).toHaveLength(4);
  });

  it("--new-only leaves artists that already have an enrichment alone, and stale ones are collected again", async () => {
    const stale = { contentHash: "0".repeat(64), updatedAt: "2026-01-01T00:00:00Z" };
    const fresh = { contentHash: "1".repeat(64), updatedAt: "2026-11-20T00:00:00Z" };
    const { go } = setup([target("new"), target("old", { enrichment: stale }), target("ok", { enrichment: fresh })]);
    const onlyNew = await go({ newOnly: true });
    expect(onlyNew.collect.processed).toBe(1);
    const rest = await go();
    expect(rest.collect.processed).toBe(1); // "old": older than 90 days; "ok" is fresh
    expect((await readState("old", dir))?.collect).toBeDefined();
    expect((await readState("ok", dir))?.collect).toBeUndefined();
  });

  it("--limit caps the artists taken per run; the next run goes on", async () => {
    const { go, server } = setup([target("a1"), target("a2"), target("a3")]);
    await go({ limit: 2 });
    expect(server.puts).toEqual(["a1", "a2"]);
    await go({ limit: 2 });
    expect(server.puts).toEqual(["a1", "a2", "a3"]);
  });

  it("holds back needsReview profiles until --include-flagged, and the report lists them", async () => {
    const { go, claude, server } = setup([target("a1")]);
    claude.directReply = () => fakeMessage({ text: JSON.stringify({ ...draft, needsReview: true, reviewNotes: ["Дати суперечать одна одній"] }) });
    const s = await go();
    expect(s.export).toMatchObject({ exported: 0, flagged: 1 });
    const report = await writeReport(dir, new Date(NOW()));
    expect(report.markdown).toContain("Потребують перевірки (1)");
    expect(report.markdown).toContain("Дати суперечать одна одній");
    await go({ includeFlagged: true });
    expect(server.puts).toEqual(["a1"]);
  });

  it("report prices the recorded usage per model and counts drop reasons", async () => {
    const { go, claude } = setup([target("a1")]);
    claude.directReply = () => fakeMessage({ text: JSON.stringify({ ...draft, works: [{ candidateId: "ghost" }] }), usage: { input_tokens: 1_000_000, output_tokens: 100_000, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 } });
    await go();
    const { data, markdown } = await writeReport(dir, new Date(NOW()));
    expect(data.calls).toBe(1);
    expect(data.usd).toBeCloseTo(6, 5); // 1M × $4 + 0.1M × $20
    expect(data.byModel["claude-opus-5-5"]?.calls).toBe(1);
    expect(markdown).toContain("Разом: $6.00");
    expect(data.dropReasons).toEqual([{ reason: "works: невідомий candidateId", count: 1 }]);
  });
});
