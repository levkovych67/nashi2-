import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { EnrichmentTarget } from "../src/backend/types.ts";
import { collectBatches, readBatches, submitBatch } from "../src/claude/batch.ts";
import { calibrationOf, MIN_CALIBRATION_SAMPLES } from "../src/claude/calibration.ts";
import { bundleTokens, ESTIMATE_MODELS, priorTokens, tokensUsd, type TokenEstimate } from "../src/claude/cost.ts";
import { recordOutcome } from "../src/claude/drafts.ts";
import { ARTS_PROMPT_VERSION, PROMPT_VERSION } from "../src/claude/prompt.ts";
import { budgetStatus, CAP_SAFETY, describeBudget, readSpend, recordSpend } from "../src/claude/spend.ts";
import { runSynthesize } from "../src/claude/synthesize.ts";
import { bundleHash, bundlePath, runCollect } from "../src/collect/collect.ts";
import { estimateResearch } from "../src/claude/research.ts";
import { estimateSelection, renderEstimate } from "../src/estimate.ts";
import { collectReport } from "../src/report.ts";
import type { ArtistBundle } from "../src/sources/types.ts";
import { writeJsonAtomic } from "../src/store/files.ts";
import { readState, writeState, type ArtistState } from "../src/store/state.ts";
import { hiddenTargetsPath, targetsPath } from "../src/sync.ts";
import { errored, FakeClaude, fakeMessage, makeBundle, okMessage, succeeded } from "./helpers/claude.ts";

let dir = "";
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "scraper-cost-"));
});
afterEach(() => rm(dir, { recursive: true, force: true }));
const cfg = () => ({ model: "claude-opus-5-5", effort: "medium" as const, dataDir: dir, confirmUsd: 1000 });

async function seed(bundles: ArtistBundle[]): Promise<void> {
  for (const b of bundles) {
    await writeJsonAtomic(bundlePath(dir, b.artist.id), b);
    await writeState({ id: b.artist.id, slug: b.artist.slug, collect: { at: b.collectedAt, bundleHash: bundleHash(b), errors: [], ...(b.artist.disciplines ? { disciplines: b.artist.disciplines } : {}) } }, dir);
  }
}
const painter = (id: string) => makeBundle(id, { disciplines: ["PAINTING"] } as Partial<EnrichmentTarget>);
const usdOf = (b: ArtistBundle, mode: "batch" | "direct") => tokensUsd(bundleTokens(b), "claude-opus-5-5", mode);

describe("the spend ledger", () => {
  it("records every synthesis outcome under its budget and discipline; the budget counts spend and batches in work", async () => {
    await seed([painter("p1")]);
    const usage = [{ mode: "batch" as const, model: "claude-opus-5-5", inputTokens: 1_000_000, outputTokens: 0, cacheCreationInputTokens: 0, cacheReadInputTokens: 0 }];
    await recordOutcome(dir, { artist: { id: "p1", slug: "s" }, status: "ERRORED", bundleHash: "h", promptVersion: ARTS_PROMPT_VERSION, requestedModel: "claude-opus-5-5", effort: "medium", mode: "batch", usage, at: "2026-12-01T00:00:00Z", budget: "painting" });
    const spend = await readSpend(dir);
    expect(spend).toEqual([{ at: "2026-12-01T00:00:00Z", budget: "painting", artistId: "p1", discipline: "PAINTING", kind: "synthesize", usd: 2 }]);
    await writeJsonAtomic(join(dir, "batches.json"), [
      { batchId: "b1", createdAt: "x", artistIds: ["a"], bundleHashes: {}, model: "m", promptVersion: "v", budget: "painting", estimateUsd: 3, status: "in_progress" },
      { batchId: "b2", createdAt: "x", artistIds: ["b"], bundleHashes: {}, model: "m", promptVersion: "v", budget: "painting", estimateUsd: 50, status: "collected" },
      { batchId: "b3", createdAt: "x", artistIds: ["c"], bundleHashes: {}, model: "m", promptVersion: "v", budget: "literature", estimateUsd: 7, status: "ended" },
    ]);
    const s = await budgetStatus(dir, "painting", 10);
    expect(s).toEqual({ budget: "painting", spentUsd: 2, pendingUsd: 3, capUsd: 10, remainingUsd: 5 });
    expect(describeBudget(s)).toBe("Бюджет «painting»: витрачено $2.00, у роботі (batch) ≈ $3.00, ліміт $10.00, лишилось ≈ $5.00");
    expect((await budgetStatus(dir, "painting", null)).remainingUsd).toBeNull();
    expect((await budgetStatus(dir, "painting", 10, "b1")).pendingUsd).toBe(0);
  });

  it("skips zero-cost entries and survives a line cut by a crash", async () => {
    await recordSpend(dir, [{ at: "t", budget: "all", artistId: "a", discipline: "MUSIC", kind: "synthesize", usd: 0 }]);
    expect(await readSpend(dir)).toEqual([]);
    await recordSpend(dir, [{ at: "t", budget: "all", artistId: "a", discipline: "MUSIC", kind: "research", usd: 0.5 }]);
    const { appendFile } = await import("node:fs/promises");
    await appendFile(join(dir, "spend.jsonl"), '{"at":"t","budg');
    expect((await readSpend(dir)).map((e) => e.usd)).toEqual([0.5]);
  });
});

describe("the hard cap (--max-usd) on synthesis", () => {
  it("batch: submits only the artists whose estimates (×1.2) fit in what is left of the budget", async () => {
    const bundles = [painter("p1"), painter("p2"), painter("p3")];
    await seed(bundles);
    const one = usdOf(bundles[0]!, "batch");
    const client = new FakeClaude();
    const lines: string[] = [];
    const s = await runSynthesize(cfg(), { mode: "batch", disciplines: ["PAINTING"], maxUsd: one * CAP_SAFETY * 2.5, log: (m) => lines.push(m) }, { client: () => client });
    expect(s.capReached).toBe(true);
    expect(s.heldByCap).toBe(1);
    expect(client.created[0]!.params.requests.map((r) => r.custom_id)).toEqual(["p1", "p2"]);
    const [rec] = await readBatches(dir);
    expect(rec).toMatchObject({ budget: "painting", profile: "arts", promptVersion: ARTS_PROMPT_VERSION });
    expect(rec!.estimateUsd).toBeCloseTo(one * 2, 9);
    expect(lines.join("\n")).toMatch(/Ліміт --max-usd: у межах залишку бюджету 2 з 3/);
    // the batch in work counts against the cap: a second run sends nothing more
    const again = await runSynthesize(cfg(), { mode: "batch", disciplines: ["PAINTING"], maxUsd: one * CAP_SAFETY * 2.5 }, { client: () => client });
    expect(again.heldByCap).toBe(1);
    expect(client.created).toHaveLength(1);
  });

  it("batch: nothing is sent when the budget is already spent; another budget is not affected", async () => {
    await seed([painter("p1")]);
    await recordSpend(dir, [{ at: "t", budget: "painting", artistId: "x", discipline: "PAINTING", kind: "synthesize", usd: 10 }]);
    const client = new FakeClaude();
    const s = await runSynthesize(cfg(), { mode: "batch", disciplines: ["PAINTING"], maxUsd: 10 }, { client: () => client });
    expect(s).toMatchObject({ capReached: true, heldByCap: 1, submitted: [] });
    expect(client.calls).toEqual([]);
    const other = await runSynthesize(cfg(), { mode: "batch", disciplines: ["PAINTING"], maxUsd: 10, budget: "painting-2" }, { client: () => client });
    expect(other.submitted).toHaveLength(1);
  });

  it("direct: stops before the call that could pass the cap, with real spend counted as it goes", async () => {
    const bundles = [painter("p1"), painter("p2"), painter("p3")];
    await seed(bundles);
    const client = new FakeClaude();
    // each answer costs exactly $1 (250 000 input tokens at $4/M)
    client.directReply = () => ({ ...okMessage(), usage: { input_tokens: 250_000, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 } }) as never;
    const s = await runSynthesize(cfg(), { mode: "direct", disciplines: ["PAINTING"], maxUsd: 2 + usdOf(bundles[2]!, "direct") * CAP_SAFETY - 0.0001 }, { client: () => client });
    expect(client.direct).toHaveLength(2);
    expect(s).toMatchObject({ capReached: true, heldByCap: 1 });
    expect(s.budget).toMatchObject({ budget: "painting", spentUsd: 2 });
    expect((await readSpend(dir)).map((e) => [e.artistId, e.usd, e.kind])).toEqual([["p1", 1, "synthesize"], ["p2", 1, "synthesize"]]);
  });

  it("holds direct retries of a collected batch that would pass the cap, keeping the successes", async () => {
    const bundles = [makeBundle("m1"), makeBundle("m2")];
    await seed(bundles);
    const client = new FakeClaude();
    const [batchId] = await submitBatch(bundles, cfg(), client, { budget: "music" });
    client.end(batchId!, [succeeded("m1", okMessage()), errored("m2")]);
    const lines: string[] = [];
    const s = await collectBatches(cfg(), client, { maxUsd: 0.0001, log: (m) => lines.push(m) });
    expect(s).toMatchObject({ done: 1, retried: 0, retriesHeld: 1, capReached: true });
    expect(client.direct).toHaveLength(0);
    expect(lines.join("\n")).toMatch(/перевищив би ліміт --max-usd/);
    expect((await readState("m1", dir))?.synthesize?.status).toBe("done");
    const s2 = await collectBatches(cfg(), client, { maxUsd: 100 });
    expect(s2).toMatchObject({ retried: 1, batchesCollected: 1 });
  });

  it("research stops at the cap and is recorded in the ledger", async () => {
    const poor = [makeBundle("r1"), makeBundle("r2")];
    const NOW = Date.parse("2026-11-28T10:00:00Z");
    for (const b of poor) {
      await writeJsonAtomic(bundlePath(dir, b.artist.id), b);
      await writeState({ id: b.artist.id, slug: b.artist.slug, collect: { at: new Date(NOW).toISOString(), bundleHash: bundleHash(b), errors: [] } }, dir);
    }
    const fake = new FakeClaude();
    fake.directReply = () => fakeMessage({ content: [{ type: "text", text: "ФАКТІВ НЕМАЄ", citations: null }], usage: { input_tokens: 1_000_000, output_tokens: 100 } }); // $4: past the cap at once
    const rcfg = { model: "claude-opus-5-5", effort: "medium" as const, confirmUsd: 1000 };
    const perArtist = estimateResearch(1, rcfg).usd * CAP_SAFETY;
    const targets = poor.map((b) => ({ ...b.artist, wikidataId: null, wikiTitle: null, links: [] }) as EnrichmentTarget);
    const s = await runCollect(targets, { dataDir: dir, now: () => NOW, research: { cfg: rcfg, client: () => fake, budget: "music", maxUsd: perArtist * 1.5 } });
    expect(fake.direct).toHaveLength(1);
    expect(s.research?.capReached).toBe(true);
    expect((await readSpend(dir)).map((e) => [e.artistId, e.kind, e.budget])).toEqual([["r1", "research", "music"]]);
  });
});

describe("calibration from this data dir's own runs", () => {
  const measured = (id: string, disciplines: ("PAINTING" | "MUSIC")[] | undefined, estimate: TokenEstimate, used: TokenEstimate): ArtistState => ({
    id, slug: id, collect: { at: "x", bundleHash: "h", errors: [], ...(disciplines ? { disciplines } : {}) },
    synthesize: { at: "x", bundleHash: "h", promptVersion: "v", model: "m", status: "done", measured: { estimate, used } },
  });

  it("replaces the arts assumption with real input/output ratios after 20 profiles; fewer keep factor 1", () => {
    const est = { input: 8000, cacheRead: 2000, output: 3000 };
    const used = { input: 9000, cacheRead: 2000, output: 1500 };
    const states = Array.from({ length: MIN_CALIBRATION_SAMPLES }, (_, i) => measured(`p${i}`, ["PAINTING"], est, used));
    const cal = calibrationOf([...states, measured("m1", undefined, est, used)]);
    expect(cal.arts).toEqual({ input: 1.1, output: 0.5, samples: 20 });
    expect(cal.music).toEqual({ input: 1, output: 1, samples: 0 });
  });

  it("a successful single call records its base estimate and real tokens", async () => {
    await seed([makeBundle("m1")]);
    const estimate = bundleTokens(makeBundle("m1"));
    await recordOutcome(dir, { artist: { id: "m1", slug: "s" }, status: "OK", draft: undefined, bundleHash: "h", promptVersion: "v", requestedModel: "m", effort: null, mode: "direct", usage: [], at: "t", estimate });
    expect((await readState("m1", dir))?.synthesize?.measured).toBeUndefined(); // no draft: not OK
    const client = new FakeClaude();
    await runSynthesize(cfg(), { mode: "direct" }, { client: () => client });
    expect((await readState("m1", dir))?.synthesize?.measured).toEqual({ estimate, used: { input: 1200, cacheRead: 2500, output: 3400 } });
  });
});

describe("report --estimate", () => {
  async function targets(list: EnrichmentTarget[], hidden: EnrichmentTarget[] = []): Promise<void> {
    await writeJsonAtomic(targetsPath(dir), list);
    await writeJsonAtomic(hiddenTargetsPath(dir), hidden);
  }

  it("counts what is up to date, in a batch, to synthesize with and without a bundle, and prices it per model", async () => {
    const done = makeBundle("m1");
    const fresh = makeBundle("m2");
    const p1 = painter("p1");
    await seed([done, fresh, p1]);
    const st = (await readState("m1", dir))!;
    st.synthesize = { at: "x", bundleHash: bundleHash(done), promptVersion: PROMPT_VERSION, model: "claude-opus-5-5", status: "done" };
    await writeState(st, dir);
    const p2 = painter("p2").artist; // imported, not collected yet
    await targets([done.artist, fresh.artist, p1.artist, p2, makeBundle("x1", { disciplines: ["LITERATURE"] } as Partial<EnrichmentTarget>).artist]);

    const e = await estimateSelection(cfg(), { mode: "batch", disciplines: ["MUSIC", "PAINTING"] });
    expect(e).toMatchObject({ selected: 4, upToDate: 1, inBatch: 0, toSynthesize: 3, withBundle: 2, withoutBundle: 1 });
    expect(e.byDiscipline).toMatchObject({ MUSIC: 1, PAINTING: 2, LITERATURE: 0 });
    const expected = { input: 0, cacheRead: 0, output: 0 };
    for (const t of [bundleTokens(fresh), bundleTokens(p1), priorTokens("arts")]) {
      expected.input += t.input;
      expected.cacheRead += t.cacheRead;
      expected.output += t.output;
    }
    expect(e.tokens).toEqual(expected);
    expect(e.usd).toBeCloseTo(tokensUsd(expected, "claude-opus-5-5", "batch"), 9);
    expect(e.perModel.map((m) => m.model)).toEqual(ESTIMATE_MODELS);
    const sonnet = e.perModel.find((m) => m.model === "claude-sonnet-5-5")!;
    expect(sonnet.directUsd).toBeCloseTo(sonnet.batchUsd * 2, 9);
    expect(e.perModel[0]!.batchUsd).toBeGreaterThan(sonnet.batchUsd);
    expect(e.fitInCap).toBeNull();

    const all = await estimateSelection(cfg(), { mode: "batch", disciplines: ["MUSIC", "PAINTING"], all: true });
    expect(all.toSynthesize).toBe(4);
    const lines = renderEstimate(e, "дисципліни MUSIC, PAINTING").join("\n");
    expect(lines).toMatch(/до Claude: 3 \(з пакетом — точна оцінка: 2; без пакета — за середнім, спершу collect: 1\)/);
    expect(lines).toMatch(/claude-haiku-5-5/);
    expect(lines).toMatch(/припущення ×1.5/);
    expect(lines).toMatch(/Бюджет «music\+painting»: витрачено \$0.00/);
  });

  it("tells how many fit under a cap and leaves out artists waiting in a batch", async () => {
    const bundles = [painter("p1"), painter("p2"), painter("p3")];
    await seed(bundles);
    await targets(bundles.map((b) => b.artist));
    await submitBatch([bundles[0]!], cfg(), new FakeClaude(), { budget: "painting" });
    const e = await estimateSelection(cfg(), { mode: "batch", disciplines: ["PAINTING"], maxUsd: usdOf(bundles[0]!, "batch") * 2 * CAP_SAFETY });
    expect(e.inBatch).toBe(1);
    expect(e.toSynthesize).toBe(2);
    expect(e.budget.pendingUsd).toBeCloseTo(usdOf(bundles[0]!, "batch"), 9);
    expect(e.fitInCap).toBe(1); // a cap for two, minus the batch in work, leaves room for one more
  });

  it("selects by --ids, reports unknown ones and never calls Claude", async () => {
    const b = makeBundle("m1");
    await seed([b]);
    await targets([b.artist]);
    const e = await estimateSelection(cfg(), { mode: "direct", ids: ["slug-m1", "nobody"] });
    expect(e).toMatchObject({ selected: 1, toSynthesize: 1, notFound: ["nobody"] });
  });
});

describe("report shows spend by budget and discipline", () => {
  it("sums the ledger and counts artists by primary discipline", async () => {
    await seed([painter("p1"), makeBundle("m1")]);
    await recordSpend(dir, [
      { at: "t", budget: "painting", artistId: "p1", discipline: "PAINTING", kind: "synthesize", usd: 0.05 },
      { at: "t", budget: "painting", artistId: "p1", discipline: "PAINTING", kind: "research", usd: 0.4 },
      { at: "t", budget: "all", artistId: "m1", discipline: "MUSIC", kind: "portrait", usd: 0.01 },
    ]);
    const d = await collectReport(dir);
    expect(d.spend.byBudget).toEqual({ painting: 0.45, all: 0.01 });
    expect(d.spend.byKind).toMatchObject({ synthesize: 0.05, research: 0.4, portrait: 0.01 });
    expect(d.byDiscipline).toMatchObject({ PAINTING: { artists: 1 }, MUSIC: { artists: 1 } });
  });
});
