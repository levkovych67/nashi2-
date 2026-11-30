import Anthropic from "@anthropic-ai/sdk";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { batchesPath, collectBatches, MAX_BATCH_REQUESTS, readBatches, submitBatch } from "../src/claude/batch.ts";
import { readDraft } from "../src/claude/drafts.ts";
import { bundleTokens, estimateCost } from "../src/claude/cost.ts";
import { PROMPT_VERSION, requestParams } from "../src/claude/prompt.ts";
import { runSynthesize, selectForSynthesis } from "../src/claude/synthesize.ts";
import { bundleHash, bundlePath } from "../src/collect/collect.ts";
import type { Config } from "../src/config.ts";
import type { ArtistBundle } from "../src/sources/types.ts";
import { writeJsonAtomic } from "../src/store/files.ts";
import { readState, writeState } from "../src/store/state.ts";
import { errored, expired, FakeClaude, fakeMessage, makeBundle, okMessage, succeeded, validDraft } from "./helpers/claude.ts";

let dir = "";
let cfg: Pick<Config, "model" | "effort" | "dataDir" | "confirmUsd">;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "scraper-claude-"));
  cfg = { model: "claude-opus-5-5", effort: "medium", dataDir: dir, confirmUsd: 5 };
});
afterEach(() => rm(dir, { recursive: true, force: true }));

/** Writes bundles and `collect` state as the collect stage does. */
async function seed(ids: string[]): Promise<ArtistBundle[]> {
  const out: ArtistBundle[] = [];
  for (const id of ids) {
    const b = makeBundle(id);
    await writeJsonAtomic(bundlePath(dir, id), b);
    await writeState({ id, slug: b.artist.slug, collect: { at: b.collectedAt, bundleHash: bundleHash(b), errors: [] } }, dir);
    out.push(b);
  }
  return out;
}

const exists = (p: string) => stat(p).then(() => true, () => false);
const noClient = () => {
  throw new Error("the API must not be called");
};

describe("submitBatch", () => {
  it("creates one batch with custom_id = artist id and records it and the PENDING states before returning", async () => {
    const bundles = await seed(["a1", "a2"]);
    const client = new FakeClaude();
    const ids = await submitBatch(bundles, cfg, client);
    expect(ids).toEqual(["msgbatch_1"]);
    expect(client.created).toHaveLength(1);
    const { params, options } = client.created[0]!;
    expect(options).toEqual({ maxRetries: 0 }); // a retried create could pay twice
    expect(params.requests.map((r) => r.custom_id)).toEqual(["a1", "a2"]);
    expect(params.requests[0]!.params).toEqual(requestParams(bundles[0]!, cfg));
    const json = JSON.stringify(params);
    expect(json).not.toContain("\"fallbacks\"");
    expect(json).not.toContain("\"stream\"");

    expect(await readBatches(dir)).toEqual([
      {
        batchId: "msgbatch_1",
        createdAt: expect.any(String),
        artistIds: ["a1", "a2"],
        bundleHashes: { a1: bundleHash(bundles[0]!), a2: bundleHash(bundles[1]!) },
        model: "claude-opus-5-5",
        effort: "medium",
        promptVersion: PROMPT_VERSION,
        budget: "all",
        estimateUsd: expect.closeTo(estimateCost(bundles, cfg, "batch").usd, 9),
        estimates: { a1: bundleTokens(bundles[0]!), a2: bundleTokens(bundles[1]!) },
        status: "in_progress",
      },
    ]);
    for (const b of bundles) {
      expect((await readState(b.artist.id, dir))?.synthesize).toMatchObject({ status: "PENDING", batchId: "msgbatch_1", bundleHash: bundleHash(b), promptVersion: PROMPT_VERSION, model: "claude-opus-5-5" });
    }
  });

  it("never submits an artist whose batch is still pending", async () => {
    const bundles = await seed(["a1", "a2", "a3"]);
    const client = new FakeClaude();
    await submitBatch(bundles.slice(0, 2), cfg, client);
    expect(await submitBatch(bundles.slice(0, 2), cfg, client)).toEqual([]);
    expect(client.created).toHaveLength(1);
    expect(await submitBatch(bundles, cfg, client)).toEqual(["msgbatch_2"]);
    expect(client.created[1]!.params.requests.map((r) => r.custom_id)).toEqual(["a3"]);
  });

  it(`splits into batches of at most ${MAX_BATCH_REQUESTS} requests`, async () => {
    expect(MAX_BATCH_REQUESTS).toBe(1000);
    const bundles = await seed(["a1", "a2", "a3"]);
    const client = new FakeClaude();
    expect(await submitBatch(bundles, cfg, client, { chunkSize: 2 })).toEqual(["msgbatch_1", "msgbatch_2"]);
    expect(client.created.map((c) => c.params.requests.length)).toEqual([2, 1]);
  });

  it("a definite API error on create leaves nothing pending", async () => {
    const bundles = await seed(["a1"]);
    const client = new FakeClaude();
    client.createImpl = async () => {
      throw new Anthropic.RateLimitError(429, { type: "error", error: { type: "rate_limit_error", message: "slow down" } }, "slow down", new Headers());
    };
    await expect(submitBatch(bundles, cfg, client)).rejects.toBeInstanceOf(Anthropic.RateLimitError);
    expect(await readBatches(dir)).toEqual([]);
    expect((await readState("a1", dir))?.synthesize).toBeUndefined();
    client.createImpl = null;
    expect(await submitBatch(bundles, cfg, client)).toEqual(["msgbatch_1"]);
  });

  it("a 5xx on create is not proof that nothing was created: the record stays and is reconciled", async () => {
    const bundles = await seed(["a1"]);
    const client = new FakeClaude();
    client.createImpl = async (params) => {
      client.addBatch(params.requests.length);
      throw new Anthropic.InternalServerError(500, { type: "error", error: { type: "api_error", message: "Internal server error" } }, "Internal server error", new Headers());
    };
    await expect(submitBatch(bundles, cfg, client)).rejects.toBeInstanceOf(Anthropic.InternalServerError);
    expect(await readBatches(dir)).toMatchObject([{ batchId: null, status: "submitting" }]);
    client.createImpl = null;
    expect(await submitBatch(bundles, cfg, client)).toEqual([]);
    expect(client.created).toHaveLength(1);
    expect(await readBatches(dir)).toMatchObject([{ batchId: "msgbatch_1", status: "in_progress" }]);
  });

  it("a lost response on create (network) is reconciled from the batch list on the next run, not resubmitted", async () => {
    const bundles = await seed(["a1", "a2"]);
    const client = new FakeClaude();
    client.createImpl = async (params) => {
      client.addBatch(params.requests.length); // the server accepted it…
      throw new Anthropic.APIConnectionError({ message: "socket hang up" }); // …but the reply was lost
    };
    await expect(submitBatch(bundles, cfg, client)).rejects.toBeInstanceOf(Anthropic.APIConnectionError);
    expect(await readBatches(dir)).toMatchObject([{ batchId: null, status: "submitting", artistIds: ["a1", "a2"] }]);

    client.createImpl = null;
    expect(await submitBatch(bundles, cfg, client)).toEqual([]);
    expect(client.created).toHaveLength(1);
    expect(await readBatches(dir)).toMatchObject([{ batchId: "msgbatch_1", status: "in_progress", artistIds: ["a1", "a2"] }]);
    expect((await readState("a1", dir))?.synthesize).toMatchObject({ status: "PENDING", batchId: "msgbatch_1" });
  });

  it("a create that never reached the server is dropped on the next run and the artists are submitted again", async () => {
    const bundles = await seed(["a1"]);
    const client = new FakeClaude();
    client.createImpl = async () => {
      throw new Anthropic.APIConnectionError({ message: "offline" });
    };
    await expect(submitBatch(bundles, cfg, client)).rejects.toThrow();
    client.createImpl = null;
    expect(await submitBatch(bundles, cfg, client)).toEqual(["msgbatch_1"]);
    expect(await readBatches(dir)).toMatchObject([{ batchId: "msgbatch_1", status: "in_progress" }]);
  });

  it("an ambiguous lost create keeps its artists out of new batches, warns, and does not make --wait loop forever", async () => {
    await seed(["a1"]);
    const client = new FakeClaude();
    client.createImpl = async (params) => {
      client.addBatch(params.requests.length);
      client.addBatch(params.requests.length); // e.g. another tool created a same-sized batch at the same time
      throw new Anthropic.APIConnectionError({ message: "socket hang up" });
    };
    await expect(submitBatch([makeBundle("a1")], cfg, client)).rejects.toThrow();
    client.createImpl = null;
    const lines: string[] = [];
    const sleeps: number[] = [];
    const s = await runSynthesize(cfg, { mode: "batch", wait: true, log: (m) => lines.push(m) }, { client: () => client, sleep: async (ms) => void sleeps.push(ms) });
    expect(client.created).toHaveLength(1);
    expect(s).toMatchObject({ submitted: [], pendingBatches: 1 });
    expect(sleeps).toEqual([]);
    expect(lines.join("\n")).toMatch(/не вдалося однозначно/i);
    expect(await readBatches(dir)).toMatchObject([{ batchId: null, status: "submitting" }]);
  });
});

describe("collectBatches", () => {
  it("only polls a batch that has not ended", async () => {
    const bundles = await seed(["a1"]);
    const client = new FakeClaude();
    await submitBatch(bundles, cfg, client);
    const s = await collectBatches(cfg, client);
    expect(s).toMatchObject({ pendingBatches: 1, done: 0 });
    expect(client.calls).toContain("batches.retrieve");
    expect(client.calls).not.toContain("batches.results");
    expect(await exists(join(dir, "drafts", "a1.json"))).toBe(false);
  });

  it("matches results by custom_id, not by order, and writes drafts and state", async () => {
    const bundles = await seed(["a1", "a2", "a3"]);
    const client = new FakeClaude();
    const [id] = await submitBatch(bundles, cfg, client);
    client.end(id!, [succeeded("a3", okMessage(validDraft("a3"))), succeeded("a1", okMessage(validDraft("a1"))), succeeded("a2", okMessage(validDraft("a2")))]);
    const s = await collectBatches(cfg, client);
    expect(s).toMatchObject({ batchesCollected: 1, done: 3, failed: 0, retried: 0, pendingBatches: 0 });
    for (const b of bundles) {
      const id = b.artist.id;
      const d = await readDraft(dir, id);
      expect(d?.draft.reviewNotes).toEqual([id]);
      expect(d).toMatchObject({ artistId: id, model: "claude-opus-5-5", promptVersion: PROMPT_VERSION, bundleHash: bundleHash(b), mode: "batch" });
      const st = (await readState(id, dir))?.synthesize;
      expect(st).toMatchObject({ status: "done", batchId: "msgbatch_1", bundleHash: bundleHash(b), needsReview: false, servedBy: "claude-opus-5-5" });
      expect(st?.usage).toEqual([{ mode: "batch", model: "claude-opus-5-5", inputTokens: 1200, outputTokens: 3400, cacheCreationInputTokens: 0, cacheReadInputTokens: 2500 }]);
    }
    expect((await readBatches(dir))[0]!.status).toBe("collected");
    expect(client.direct).toHaveLength(0);
    // a second collect does nothing
    const calls = client.calls.length;
    expect(await collectBatches(cfg, client)).toMatchObject({ batchesCollected: 0, done: 0 });
    expect(client.calls.length).toBe(calls);
  });

  it("retries errored, expired, refused, truncated, invalid and missing results once with a direct request", async () => {
    const bundles = await seed(["e1", "e2", "e3", "e4", "e5", "e6", "ok"]);
    const client = new FakeClaude();
    const [id] = await submitBatch(bundles, cfg, client);
    client.end(id!, [
      errored("e1"),
      expired("e2"),
      succeeded("e3", fakeMessage({ stop_reason: "refusal", stop_details: { type: "refusal", category: "cyber", explanation: null } })),
      succeeded("e4", fakeMessage({ stop_reason: "max_tokens", text: "{" })),
      succeeded("e5", fakeMessage({ text: "{\"x\":1}" })),
      // e6 has no result at all
      succeeded("ok", okMessage(validDraft("ok"))),
    ]);
    client.directReply = (params) => okMessage(validDraft(`direct:${JSON.stringify(params.messages).match(/Гурт (e\d)/)?.[1]}`));
    const s = await collectBatches(cfg, client);
    expect(s).toMatchObject({ done: 7, failed: 0, retried: 6 });
    expect(client.direct).toHaveLength(6);
    for (const p of client.direct) expect(p.params).toMatchObject({ betas: ["server-side-fallback-2026-07-01"], fallbacks: "default", model: "claude-opus-5-5" });
    for (const e of ["e1", "e2", "e3", "e4", "e5", "e6"]) {
      expect((await readDraft(dir, e))?.draft.reviewNotes).toEqual([`direct:${e}`]);
      expect((await readDraft(dir, e))?.mode).toBe("direct");
    }
    expect((await readDraft(dir, "ok"))?.draft.reviewNotes).toEqual(["ok"]);
    // refused in the batch and then fine directly: both calls are on the bill
    expect((await readState("e3", dir))?.synthesize?.usage?.map((u) => u.mode)).toEqual(["batch", "direct"]);
    expect((await readState("e1", dir))?.synthesize?.usage?.map((u) => u.mode)).toEqual(["direct"]);
  });

  it("a second failure marks the artist for review with the error status and writes no draft", async () => {
    const bundles = await seed(["a1", "a2"]);
    const client = new FakeClaude();
    const [id] = await submitBatch(bundles, cfg, client);
    client.end(id!, [errored("a1"), succeeded("a2", fakeMessage({ stop_reason: "max_tokens", text: "{" }))]);
    client.directReply = () => fakeMessage({ stop_reason: "refusal", stop_details: { type: "refusal", category: "bio", explanation: null } });
    const s = await collectBatches(cfg, client);
    expect(s).toMatchObject({ done: 0, failed: 2, retried: 2 });
    const a1 = (await readState("a1", dir))?.synthesize;
    expect(a1).toMatchObject({ status: "REFUSED", needsReview: true, batchId: "msgbatch_1" });
    expect(a1?.error).toMatch(/ERRORED.*REFUSED/s);
    expect((await readState("a2", dir))?.synthesize).toMatchObject({ status: "REFUSED", needsReview: true });
    expect(await readDraft(dir, "a1")).toBeNull();
  });

  it("resumes an interrupted collect without paying again for artists already settled", async () => {
    const bundles = await seed(["a1", "a2"]);
    const client = new FakeClaude();
    const [id] = await submitBatch(bundles, cfg, client);
    client.end(id!, [errored("a1"), errored("a2")]);
    let n = 0;
    client.directReply = () => {
      if (++n === 2) throw new Anthropic.APIConnectionError({ message: "offline" });
      return okMessage(validDraft("retry"));
    };
    await expect(collectBatches(cfg, client)).rejects.toBeInstanceOf(Anthropic.APIConnectionError);
    expect((await readState("a1", dir))?.synthesize?.status).toBe("done");
    expect((await readBatches(dir))[0]!.status).toBe("ended");
    const s = await collectBatches(cfg, client);
    expect(s).toMatchObject({ batchesCollected: 1, done: 1, retried: 1 });
    expect(client.direct).toHaveLength(3); // a1 once, a2 twice (the failed attempt and the retry)
    expect((await readBatches(dir))[0]!.status).toBe("collected");
  });

  it("stops on an authentication error instead of marking artists", async () => {
    const bundles = await seed(["a1"]);
    const client = new FakeClaude();
    const [id] = await submitBatch(bundles, cfg, client);
    client.end(id!, [errored("a1")]);
    client.directReply = () => {
      throw new Anthropic.AuthenticationError(401, { type: "error", error: { type: "authentication_error", message: "bad key" } }, "bad key", new Headers());
    };
    await expect(collectBatches(cfg, client)).rejects.toBeInstanceOf(Anthropic.AuthenticationError);
    expect((await readState("a1", dir))?.synthesize?.status).toBe("PENDING");
  });

  it("a direct retry that the API rejects as a bad request marks the artist and goes on", async () => {
    const bundles = await seed(["a1", "a2"]);
    const client = new FakeClaude();
    const [id] = await submitBatch(bundles, cfg, client);
    client.end(id!, [errored("a1"), succeeded("a2", okMessage())]);
    client.directReply = () => {
      throw new Anthropic.BadRequestError(400, { type: "error", error: { type: "invalid_request_error", message: "prompt is too long" } }, "prompt is too long", new Headers());
    };
    expect(await collectBatches(cfg, client)).toMatchObject({ done: 1, failed: 1 });
    expect((await readState("a1", dir))?.synthesize).toMatchObject({ status: "ERRORED", needsReview: true });
    expect((await readState("a1", dir))?.synthesize?.error).toContain("prompt is too long");
  });
});

describe("collectBatches: versions, cost guard, lost batches, truncation, usage history", () => {
  it("stamps a batch draft with the prompt version and model it was made with, so a changed prompt re-selects it", async () => {
    const bundles = await seed(["a1", "a2"]);
    const client = new FakeClaude();
    const [id] = await submitBatch(bundles, cfg, client);
    // the batch was submitted by an older prompt with another model
    const recs = await readBatches(dir);
    recs[0]!.promptVersion = "2026-01-01.1";
    recs[0]!.model = "claude-opus-5";
    await writeJsonAtomic(batchesPath(dir), recs);
    client.end(id!, [succeeded("a1", okMessage(validDraft("old"))), errored("a2")]);
    await collectBatches(cfg, client);
    expect(await readDraft(dir, "a1")).toMatchObject({ promptVersion: "2026-01-01.1", mode: "batch" });
    expect((await readState("a1", dir))?.synthesize).toMatchObject({ status: "done", promptVersion: "2026-01-01.1", model: "claude-opus-5" });
    // the direct retry ran now, with the current prompt and model
    expect(client.direct[0]!.params.model).toBe("claude-opus-5-5");
    expect(await readDraft(dir, "a2")).toMatchObject({ promptVersion: PROMPT_VERSION, mode: "direct" });
    expect((await readState("a2", dir))?.synthesize).toMatchObject({ status: "done", promptVersion: PROMPT_VERSION, model: "claude-opus-5-5" });
    expect((await selectForSynthesis(cfg, {})).ids).toEqual(["a1"]);
  });

  it("holds direct retries above SCRAPER_CONFIRM_USD without --yes, keeping the successes", async () => {
    const bundles = await seed(["a1", "a2", "a3"]);
    const client = new FakeClaude();
    const [id] = await submitBatch(bundles, cfg, client);
    client.end(id!, [succeeded("a1", okMessage(validDraft("a1"))), errored("a2"), expired("a3")]);
    const lines: string[] = [];
    const tight = { ...cfg, confirmUsd: 0.0001 };
    const s = await collectBatches(tight, client, { log: (m) => lines.push(m) });
    expect(s).toMatchObject({ done: 1, retried: 0, retriesHeld: 2, batchesCollected: 0 });
    expect(client.direct).toHaveLength(0);
    expect(lines.join("\n")).toMatch(/--yes/);
    expect((await readState("a1", dir))?.synthesize?.status).toBe("done");
    expect((await readState("a2", dir))?.synthesize?.status).toBe("PENDING");
    expect((await readBatches(dir))[0]!.status).toBe("ended");
    // --wait does not spin on a held batch, and nothing is resubmitted
    const sleeps: number[] = [];
    const r = await runSynthesize(tight, { mode: "batch", wait: true }, { client: () => client, sleep: async (ms) => void sleeps.push(ms) });
    expect(sleeps).toEqual([]);
    expect(r).toMatchObject({ retriesHeld: 2, pendingBatches: 1, submitted: [] });
    // with --yes the retries run and the batch is collected
    const y = await collectBatches(tight, client, { yes: true });
    expect(y).toMatchObject({ done: 2, retried: 2, retriesHeld: 0, batchesCollected: 1 });
    expect(client.direct).toHaveLength(2);
    expect((await readBatches(dir))[0]!.status).toBe("collected");
  });

  it("a batch the API no longer knows (404) is marked lost and its artists are selected again, without stopping the run", async () => {
    await seed(["a1", "a2"]);
    const client = new FakeClaude();
    await writeJsonAtomic(batchesPath(dir), [
      { batchId: "msgbatch_gone", createdAt: "2026-11-01T00:00:00.000Z", artistIds: ["a1"], bundleHashes: { a1: "h" }, model: "claude-opus-5-5", effort: "medium", promptVersion: PROMPT_VERSION, status: "in_progress" },
    ]);
    const s1 = (await readState("a1", dir))!;
    s1.synthesize = { at: "2026-11-01T00:00:00.000Z", bundleHash: "h", promptVersion: PROMPT_VERSION, model: "claude-opus-5-5", batchId: "msgbatch_gone", status: "PENDING" };
    await writeState(s1, dir);
    const lines: string[] = [];
    const s = await collectBatches(cfg, client, { log: (m) => lines.push(m) });
    expect(s).toMatchObject({ lostBatches: 1, pendingBatches: 0 });
    expect((await readBatches(dir))[0]!.status).toBe("lost");
    expect((await readState("a1", dir))?.synthesize).toMatchObject({ status: "LOST", needsReview: false });
    expect(lines.join("\n")).toMatch(/не знайдено/);
    expect(lines.join("\n")).not.toMatch(/MODEL/);
    expect((await selectForSynthesis(cfg, {})).ids).toEqual(["a1", "a2"]);
  });

  it("a batch whose results are gone (404) is marked lost too", async () => {
    const bundles = await seed(["a1"]);
    const client = new FakeClaude();
    const [id] = await submitBatch(bundles, cfg, client);
    client.end(id!, []);
    client.messages.batches.results = async (bid: string) => {
      throw new Anthropic.NotFoundError(404, { type: "error", error: { type: "not_found_error", message: "gone" } }, `batch ${bid} results gone`, new Headers());
    };
    expect(await collectBatches(cfg, client)).toMatchObject({ lostBatches: 1 });
    expect((await readState("a1", dir))?.synthesize?.status).toBe("LOST");
  });

  it("retries a truncated answer with effort one level lower (never below low) and records the effort", async () => {
    const bundles = await seed(["a1"]);
    const client = new FakeClaude();
    const [id] = await submitBatch(bundles, { ...cfg, effort: "high" }, client);
    client.end(id!, [succeeded("a1", fakeMessage({ stop_reason: "max_tokens", text: "{" }))]);
    const lines: string[] = [];
    await collectBatches({ ...cfg, effort: "high" }, client, { log: (m) => lines.push(m) });
    expect(client.direct[0]!.params.output_config?.effort).toBe("medium");
    expect(await readDraft(dir, "a1")).toMatchObject({ effort: "medium", mode: "direct" });
    expect(lines.join("\n")).toMatch(/effort medium/);

    const b2 = await seed(["b1"]);
    const [id2] = await submitBatch(b2, { ...cfg, effort: "low" }, client);
    client.end(id2!, [succeeded("b1", fakeMessage({ stop_reason: "max_tokens", text: "{" }))]);
    await collectBatches({ ...cfg, effort: "low" }, client);
    expect(client.direct[1]!.params.output_config?.effort).toBe("low");
  });

  it("keeps the usage of earlier syntheses instead of overwriting it", async () => {
    await seed(["a1"]);
    const client = new FakeClaude();
    await runSynthesize(cfg, { mode: "direct" }, { client: () => client });
    const st = (await readState("a1", dir))!;
    st.synthesize!.promptVersion = "2026-01-01.1";
    await writeState(st, dir);
    await runSynthesize(cfg, { mode: "batch" }, { client: () => client }); // submit: PENDING keeps the history
    expect((await readState("a1", dir))?.synthesize?.usage).toHaveLength(1);
    client.end("msgbatch_1", [succeeded("a1", okMessage())]);
    await runSynthesize(cfg, { mode: "batch" }, { client: () => client });
    expect((await readState("a1", dir))?.synthesize?.usage?.map((u) => u.mode)).toEqual(["direct", "batch"]);
  });
});

describe("selection and runSynthesize", () => {
  it("selects artists whose bundle, prompt version or model changed, and skips pending ones", async () => {
    await seed(["a1", "a2", "a3", "a4"]);
    const client = new FakeClaude();
    await runSynthesize(cfg, { mode: "direct", ids: ["a1", "a2", "a3"] }, { client: () => client });
    expect((await selectForSynthesis(cfg, {})).ids).toEqual(["a4"]);

    const s2 = (await readState("a2", dir))!;
    s2.collect!.bundleHash = "changed";
    await writeState(s2, dir);
    const s3 = (await readState("a3", dir))!;
    s3.synthesize!.promptVersion = "2026-01-01.1";
    await writeState(s3, dir);
    expect((await selectForSynthesis(cfg, {})).ids).toEqual(["a2", "a3", "a4"]);
    expect((await selectForSynthesis({ ...cfg, model: "claude-opus-5" }, {})).ids).toEqual(["a1", "a2", "a3", "a4"]);
    expect((await selectForSynthesis(cfg, { force: true, ids: ["a1"] })).ids).toEqual(["a1"]);

    await submitBatch([makeBundle("a4")], cfg, client);
    expect((await selectForSynthesis(cfg, {})).ids).toEqual(["a2", "a3"]);
    expect((await selectForSynthesis(cfg, { force: true })).ids).toEqual(["a1", "a2", "a3"]);
    const sel = await selectForSynthesis(cfg, { ids: ["slug-a2", "nope"], limit: 1 });
    expect(sel.ids).toEqual(["a2"]);
    expect(sel.notFound).toEqual(["nope"]);
  });

  it("--dry-run prints an estimate and never touches the API", async () => {
    await seed(["a1", "a2"]);
    // an unfinished batch from an earlier run must not be polled either
    await writeJsonAtomic(batchesPath(dir), [{ batchId: "msgbatch_9", createdAt: "2026-11-28T00:00:00.000Z", artistIds: ["zz"], bundleHashes: { zz: "h" }, model: "claude-opus-5-5", promptVersion: PROMPT_VERSION, status: "in_progress" }]);
    const lines: string[] = [];
    const s = await runSynthesize({ ...cfg, confirmUsd: 0 }, { mode: "batch", dryRun: true, log: (m) => lines.push(m) }, { client: noClient });
    expect(s.dryRun).toBe(true);
    expect(s.estimate.artists).toBe(2);
    expect(s.estimate.usd).toBeGreaterThan(0);
    expect(s.submitted).toEqual([]);
    expect(lines.join("\n")).toMatch(/Оцінка/);
    expect(lines.join("\n")).toMatch(/\$/);
    expect((await readBatches(dir)).map((r) => r.batchId)).toEqual(["msgbatch_9"]);
    expect((await readState("a1", dir))?.synthesize).toBeUndefined();
  });

  it("stops before spending more than SCRAPER_CONFIRM_USD without --yes", async () => {
    await seed(["a1"]);
    const client = new FakeClaude();
    await expect(runSynthesize({ ...cfg, confirmUsd: 0.01 }, { mode: "batch" }, { client: () => client })).rejects.toThrow(/--yes/);
    expect(client.calls).toEqual([]);
    const s = await runSynthesize({ ...cfg, confirmUsd: 0.01 }, { mode: "batch", yes: true }, { client: () => client });
    expect(s.submitted).toEqual(["msgbatch_1"]);
  });

  it("an interrupted run (batches.json written, states not) only collects next time", async () => {
    const bundles = await seed(["a1", "a2"]);
    const client = new FakeClaude();
    const before = await Promise.all(bundles.map((b) => readState(b.artist.id, dir)));
    const [id] = await submitBatch(bundles, cfg, client);
    for (const s of before) await writeState(s!, dir); // the process died before writing the states

    const s1 = await runSynthesize(cfg, { mode: "batch" }, { client: () => client });
    expect(s1).toMatchObject({ submitted: [], pendingBatches: 1 });
    expect(client.created).toHaveLength(1);

    client.end(id!, [succeeded("a2", okMessage(validDraft("a2"))), succeeded("a1", okMessage(validDraft("a1")))]);
    const s2 = await runSynthesize(cfg, { mode: "batch" }, { client: () => client });
    expect(s2).toMatchObject({ submitted: [], done: 2, pendingBatches: 0 });
    expect(client.created).toHaveLength(1);
    expect((await readDraft(dir, "a1"))?.draft.reviewNotes).toEqual(["a1"]);
    expect((await readState("a1", dir))?.synthesize).toMatchObject({ status: "done", batchId: id });
  });

  it("--wait polls every 60 s until the batch has ended and collects it", async () => {
    await seed(["a1"]);
    const client = new FakeClaude();
    const sleeps: number[] = [];
    const sleep = async (ms: number) => {
      sleeps.push(ms);
      if (sleeps.length === 2) client.end("msgbatch_1", [succeeded("a1", okMessage())]);
    };
    const s = await runSynthesize(cfg, { mode: "batch", wait: true }, { client: () => client, sleep });
    expect(sleeps).toEqual([60_000, 60_000]);
    expect(s).toMatchObject({ submitted: ["msgbatch_1"], done: 1, pendingBatches: 0 });
    expect(await readDraft(dir, "a1")).not.toBeNull();
  });

  it("direct mode writes drafts one by one and records usage", async () => {
    await seed(["a1", "a2"]);
    const client = new FakeClaude();
    client.directReply = (p) => (JSON.stringify(p.messages).includes("Гурт a2") ? fakeMessage({ stop_reason: "max_tokens", text: "{" }) : okMessage());
    const s = await runSynthesize(cfg, { mode: "direct" }, { client: () => client });
    expect(s).toMatchObject({ done: 1, failed: 1, submitted: [] });
    expect(client.created).toHaveLength(0);
    expect((await readState("a1", dir))?.synthesize).toMatchObject({ status: "done", usage: [{ mode: "direct" }] });
    expect((await readState("a2", dir))?.synthesize).toMatchObject({ status: "TRUNCATED", needsReview: true });
    expect(await readDraft(dir, "a2")).toBeNull();
  });

  it("does not ask for credentials when there is nothing to do", async () => {
    const s = await runSynthesize(cfg, { mode: "batch" }, { client: noClient });
    expect(s).toMatchObject({ submitted: [], done: 0, pendingBatches: 0 });
  });
});

describe("CLI", () => {
  const cli = (...args: string[]) => {
    const env: NodeJS.ProcessEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("ANTHROPIC_") && !k.startsWith("CLAUDE_") && !k.startsWith("SCRAPER_")));
    Object.assign(env, { SCRAPER_DATA_DIR: dir, ANTHROPIC_API_KEY: "", ANTHROPIC_CONFIG_DIR: join(dir, "no-anthropic-config") });
    return spawnSync(process.execPath, ["--disable-warning=ExperimentalWarning", join(import.meta.dirname, "..", "src", "cli.ts"), ...args], { env, encoding: "utf8" });
  };

  it("a second concurrent run stops with a clear message before doing anything", async () => {
    await seed(["a1"]);
    await writeJsonAtomic(join(dir, ".lock"), { pid: process.pid, startedAt: new Date().toISOString(), command: "collect" });
    for (const args of [["synthesize", "--mode", "direct", "--yes"], ["collect"]]) {
      const r = cli(...args);
      expect(r.status).toBe(1);
      expect(r.stderr).toMatch(/Інший запуск скрейпера вже працює/);
    }
    expect((await readState("a1", dir))?.synthesize).toBeUndefined();
  });

  it("synthesize --dry-run prints an estimate without credentials", async () => {
    await seed(["a1"]);
    const r = cli("synthesize", "--dry-run");
    expect(r.stderr).toBe("");
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/Оцінка/);
    expect(r.stdout).toMatch(/Пробний запуск/);
    expect(await exists(batchesPath(dir))).toBe(false);
    expect(JSON.parse(await readFile(join(dir, "state", "a1.json"), "utf8")).synthesize).toBeUndefined();
  });
});
