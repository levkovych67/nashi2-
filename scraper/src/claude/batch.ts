import Anthropic from "@anthropic-ai/sdk";
import type { MessageBatch, MessageBatchIndividualResponse, MessageBatchResult } from "@anthropic-ai/sdk/resources/messages/batches";
import { readFile } from "node:fs/promises";
import { bundleHash, bundlePath } from "../collect/collect.ts";
import { EFFORTS, type Config, type Effort } from "../config.ts";
import type { Profile } from "../disciplines.ts";
import type { ArtistBundle } from "../sources/types.ts";
import { emptyState, readState, writeState } from "../store/state.ts";
import { batchesPath, isOpen, readBatches, recordProfile, writeBatches, type BatchRecord } from "./batchRecords.ts";
import { classifyError, type ClaudeClient } from "./client.ts";
import { bundleTokens, estimateCost, tokensUsd, type CallUsage, type Calibrations, type TokenEstimate } from "./cost.ts";
import { interpretMessage, synthesizeDirect, type DraftResult } from "./direct.ts";
import { recordOutcome } from "./drafts.ts";
import { promptVersionFor } from "./profiles.ts";
import { bundleProfile, requestParams } from "./prompt.ts";
import { budgetStatus, CAP_SAFETY, describeBudget } from "./spend.ts";

/** Requests per Message Batch. */
export const MAX_BATCH_REQUESTS = 1000;
/** Allowed difference between our clock and the API's `created_at` when matching a batch whose create reply was lost. */
const CLOCK_SKEW_MS = 10 * 60_000;
/** The API's rule for `custom_id`. */
const CUSTOM_ID = /^[a-zA-Z0-9_-]{1,64}$/;

export { batchesPath, isOpen, readBatches, recordProfile, type BatchRecord } from "./batchRecords.ts";

export type SynthConfig = Pick<Config, "model" | "effort" | "dataDir">;

type Log = (message: string) => void;

/** Artists in an open batch (including one whose create is unconfirmed). */
export async function pendingArtistIds(dataDir: string): Promise<Set<string>> {
  return new Set((await readBatches(dataDir)).filter(isOpen).flatMap((r) => r.artistIds));
}

export async function loadBundle(dataDir: string, id: string): Promise<ArtistBundle> {
  return JSON.parse(await readFile(bundlePath(dataDir, id), "utf8")) as ArtistBundle;
}

async function markPending(dataDir: string, rec: BatchRecord, slugs: Map<string, string> = new Map()): Promise<void> {
  for (const id of rec.artistIds) {
    const state = (await readState(id, dataDir)) ?? emptyState(id, slugs.get(id) ?? "");
    state.synthesize = {
      at: rec.createdAt,
      bundleHash: rec.bundleHashes[id] ?? "",
      promptVersion: rec.promptVersion,
      model: rec.model,
      batchId: rec.batchId!,
      status: "PENDING",
      ...(state.synthesize?.usage ? { usage: state.synthesize.usage } : {}),
      ...(rec.estimates?.[id] ? { estimate: rec.estimates[id] } : {}),
    };
    await writeState(state, dataDir);
  }
}

function requestCount(b: MessageBatch): number {
  const c = b.request_counts;
  return c.processing + c.succeeded + c.errored + c.canceled + c.expired;
}

/**
 * Settles `submitting` records left by a crash or a lost reply: a batch created at that time with the same number of
 * requests is adopted (exactly one match), none means the create never reached the API and the record is dropped,
 * several leave the record in place (its artists stay out of new batches) with a warning.
 */
export async function reconcileSubmitting(dataDir: string, client: ClaudeClient, log: Log = () => {}): Promise<void> {
  const records = await readBatches(dataDir);
  const open = records.filter((r) => r.batchId === null);
  if (open.length === 0) return;
  const known = new Set(records.map((r) => r.batchId).filter((id): id is string => !!id));
  const earliest = Math.min(...open.map((r) => Date.parse(r.createdAt))) - CLOCK_SKEW_MS;
  const seen: MessageBatch[] = [];
  for await (const b of client.messages.batches.list({ limit: 100 })) {
    if (Date.parse(b.created_at) < earliest) break; // newest first
    if (!known.has(b.id)) seen.push(b);
  }
  const adopted: BatchRecord[] = [];
  for (const rec of open) {
    const from = Date.parse(rec.createdAt) - CLOCK_SKEW_MS;
    const matches = seen.filter((b) => Date.parse(b.created_at) >= from && requestCount(b) === rec.artistIds.length);
    if (matches.length === 1) {
      const b = matches[0]!;
      rec.batchId = b.id;
      rec.status = b.processing_status;
      seen.splice(seen.indexOf(b), 1);
      adopted.push(rec);
      log(`Знайдено batch ${b.id}, створення якого не було підтверджено: продовжуємо з ним.`);
    } else if (matches.length === 0) {
      records.splice(records.indexOf(rec), 1);
      log(`Batch від ${rec.createdAt} не було створено: митців (${rec.artistIds.length}) буде подано знову.`);
    } else {
      log(`Увага: не вдалося однозначно визначити batch від ${rec.createdAt} (кандидатів: ${matches.length}). Його митців не подаємо; перевірте batch у Console і виправте ${batchesPath(dataDir)}.`);
    }
  }
  await writeBatches(dataDir, records);
  for (const rec of adopted) await markPending(dataDir, rec);
}

export interface SubmitOptions {
  chunkSize?: number;
  log?: Log;
  /** The spend budget the batches are charged to (D-149); `all` by default. */
  budget?: string;
  /** Calibration of the batch's `estimateUsd` (see `observedCalibration`); the record keeps the base estimates per artist. */
  calibration?: Calibrations;
}

/**
 * Submits Message Batches (≤ 1000 requests each, `custom_id` = artist id) and returns their ids. Artists already in an
 * open batch are skipped. `batches.json` and the artists' `PENDING` state are written before returning.
 */
export async function submitBatch(bundles: ArtistBundle[], cfg: SynthConfig, client: ClaudeClient, opts: SubmitOptions = {}): Promise<string[]> {
  const { chunkSize = MAX_BATCH_REQUESTS, log = () => {} } = opts;
  await reconcileSubmitting(cfg.dataDir, client, log);
  const records = await readBatches(cfg.dataDir);
  const pending = new Set(records.filter(isOpen).flatMap((r) => r.artistIds));
  const seen = new Set<string>();
  const todo = bundles.filter((b) => !pending.has(b.artist.id) && !seen.has(b.artist.id) && seen.add(b.artist.id));
  const bad = todo.find((b) => !CUSTOM_ID.test(b.artist.id));
  if (bad) throw new Error(`Id митця «${bad.artist.id}» не годиться як custom_id batch`);

  // one profile per batch: its record carries that profile's prompt version and schema
  const chunks: { profile: Profile; chunk: ArtistBundle[] }[] = [];
  for (const profile of ["music", "arts"] as const) {
    const group = todo.filter((b) => bundleProfile(b) === profile);
    for (let i = 0; i < group.length; i += chunkSize) chunks.push({ profile, chunk: group.slice(i, i + chunkSize) });
  }
  const ids: string[] = [];
  for (const { profile, chunk } of chunks) {
    const requests = chunk.map((b) => ({ custom_id: b.artist.id, params: requestParams(b, cfg) }));
    const calibrated: Record<string, TokenEstimate> = Object.fromEntries(chunk.map((b) => [b.artist.id, bundleTokens(b, opts.calibration)]));
    const rec: BatchRecord = {
      batchId: null,
      createdAt: new Date().toISOString(),
      artistIds: chunk.map((b) => b.artist.id),
      bundleHashes: Object.fromEntries(chunk.map((b) => [b.artist.id, bundleHash(b)])),
      model: cfg.model,
      effort: cfg.effort,
      promptVersion: promptVersionFor(profile),
      ...(profile === "arts" ? { profile } : {}),
      budget: opts.budget ?? "all",
      estimateUsd: Object.values(calibrated).reduce((n, t) => n + tokensUsd(t, cfg.model, "batch"), 0),
      estimates: Object.fromEntries(chunk.map((b) => [b.artist.id, bundleTokens(b)])),
      status: "submitting",
    };
    records.push(rec);
    await writeBatches(cfg.dataDir, records);
    let batch: MessageBatch;
    try {
      // no SDK retries: a retried create whose first reply was lost would start a second, paid batch
      batch = await client.messages.batches.create({ requests }, { maxRetries: 0 });
    } catch (e) {
      if (e instanceof Anthropic.APIError && e.status !== undefined && e.status < 500) {
        // a 4xx answer means the API created nothing
        records.splice(records.indexOf(rec), 1);
        await writeBatches(cfg.dataDir, records);
      } else {
        // network trouble or a 5xx: the batch may exist all the same
        log(`Не вдалося підтвердити створення batch: наступний запуск перевірить список batch в API і не подасть цих митців удруге.`);
      }
      throw e;
    }
    rec.batchId = batch.id;
    rec.status = batch.processing_status;
    await writeBatches(cfg.dataDir, records);
    await markPending(cfg.dataDir, rec, new Map(chunk.map((b) => [b.artist.id, b.artist.slug])));
    log(`Подано batch ${batch.id}: митців ${chunk.length}.`);
    ids.push(batch.id);
  }
  return ids;
}

export interface CollectBatchesSummary {
  batchesCollected: number;
  done: number;
  failed: number;
  retried: number;
  /** Artists whose direct retry waits for `--yes` (estimate above `confirmUsd`). */
  retriesHeld: number;
  /** Batches the API no longer knows (404). */
  lostBatches: number;
  pendingBatches: number;
  /** Retries held because they would pass `--max-usd`. */
  capReached?: boolean;
}

export interface CollectOptions {
  log?: Log;
  /** Allow direct retries whose estimate is above `confirmUsd`. */
  yes?: boolean;
  /** Hard spend cap of the batch's budget (`--max-usd`, D-149): retries that would pass it are held. */
  maxUsd?: number | null;
}

export type CollectConfig = SynthConfig & Pick<Config, "confirmUsd">;

function lowerEffort(e: Effort): Effort {
  return EFFORTS[Math.max(0, EFFORTS.indexOf(e) - 1)]!;
}

type OpenRecord = BatchRecord & { batchId: string };

/** A batch failure that gets one direct retry. */
interface Retry {
  id: string;
  first: { status: string; detail?: string };
  usage: CallUsage[];
  bundle: ArtistBundle;
}

/** Settles what costs nothing more: successes, cancellations, missing bundles. Returns the artists that need a retry. */
async function settleFree(cfg: CollectConfig, rec: OpenRecord, id: string, result: MessageBatchResult | undefined, summary: CollectBatchesSummary): Promise<Retry | null> {
  const state = await readState(id, cfg.dataDir);
  const common = {
    artist: { id, slug: state?.slug ?? "" },
    requestedModel: rec.model,
    promptVersion: rec.promptVersion,
    effort: rec.effort ?? null,
    batchId: rec.batchId,
    bundleHash: rec.bundleHashes[id] ?? "",
    budget: rec.budget ?? "all",
    ...(rec.estimates?.[id] ? { estimate: rec.estimates[id] } : {}),
    mode: "batch" as const,
    at: new Date().toISOString(),
  };
  const usage: CallUsage[] = [];
  let first: Retry["first"];
  if (result?.type === "succeeded") {
    const r = interpretMessage(result.message, "batch", rec.model, recordProfile(rec));
    usage.push(...r.usage);
    if (r.status === "OK") {
      await recordOutcome(cfg.dataDir, { ...common, status: "OK", draft: r.draft, servedBy: r.model, usage });
      summary.done++;
      return null;
    }
    first = { status: r.status, detail: r.detail };
  } else if (result?.type === "errored") {
    first = { status: "ERRORED", detail: `${result.error.error.type}: ${result.error.error.message}` };
  } else if (result?.type === "expired") {
    first = { status: "EXPIRED" };
  } else if (result?.type === "canceled") {
    // somebody cancelled the batch on purpose: no paid retry; the artist is selected again on the next run
    await recordOutcome(cfg.dataDir, { ...common, status: "CANCELED", error: "batch: CANCELED", usage });
    summary.failed++;
    return null;
  } else {
    first = { status: "MISSING", detail: "немає результату в batch" };
  }
  try {
    return { id, first, usage, bundle: await loadBundle(cfg.dataDir, id) };
  } catch {
    await recordOutcome(cfg.dataDir, { ...common, status: first.status, error: `${describe(first)}; пакет не знайдено`, usage });
    summary.failed++;
    return null;
  }
}

const describe = (first: Retry["first"]) => `batch: ${first.status}${first.detail ? ` (${first.detail})` : ""}`;

/**
 * One direct retry with the current prompt and model; a truncated answer is retried with effort one level lower
 * (never below `low`). The outcome is stamped with what was actually sent.
 */
async function retryDirect(cfg: CollectConfig, client: ClaudeClient, rec: OpenRecord, retry: Retry, summary: CollectBatchesSummary, log: Log): Promise<void> {
  const { id, first, bundle } = retry;
  const effort = first.status === "TRUNCATED" ? lowerEffort(rec.effort ?? cfg.effort) : cfg.effort;
  const firstText = describe(first);
  summary.retried++;
  log(`  ${id}: ${firstText} — повтор прямим запитом${first.status === "TRUNCATED" ? ` з effort ${effort}` : ""}`);
  const common = {
    artist: { id, slug: bundle.artist.slug },
    requestedModel: cfg.model,
    promptVersion: promptVersionFor(bundleProfile(bundle)),
    effort,
    batchId: rec.batchId,
    bundleHash: bundleHash(bundle),
    budget: rec.budget ?? "all",
    mode: "direct" as const,
    at: new Date().toISOString(),
  };
  const usage = [...retry.usage];
  let r: DraftResult;
  try {
    r = await synthesizeDirect(bundle, { ...cfg, effort }, client);
  } catch (e) {
    if (classifyError(e) !== "rejected") throw e; // stop; the batch is not marked collected, so the next run resumes here
    await recordOutcome(cfg.dataDir, { ...common, status: "ERRORED", error: `${firstText}; direct: ERRORED (${e instanceof Error ? e.message : String(e)})`, usage });
    summary.failed++;
    return;
  }
  usage.push(...r.usage);
  if (r.status === "OK") {
    await recordOutcome(cfg.dataDir, { ...common, status: "OK", draft: r.draft, servedBy: r.model, usage });
    summary.done++;
  } else {
    await recordOutcome(cfg.dataDir, { ...common, status: r.status, error: `${firstText}; direct: ${r.status}${r.detail ? ` (${r.detail})` : ""}`, usage });
    summary.failed++;
    log(`  ${id}: повтор теж невдалий (${r.status}) — потребує перевірки`);
  }
}

/** The API no longer knows the batch: mark it lost and let its waiting artists be selected again. */
async function markLost(cfg: CollectConfig, records: BatchRecord[], rec: OpenRecord, summary: CollectBatchesSummary, log: Log): Promise<void> {
  rec.status = "lost";
  await writeBatches(cfg.dataDir, records);
  for (const id of rec.artistIds) {
    const state = await readState(id, cfg.dataDir);
    if (state?.synthesize?.batchId !== rec.batchId || state.synthesize.status !== "PENDING") continue;
    state.synthesize = { ...state.synthesize, status: "LOST", needsReview: false };
    await writeState(state, cfg.dataDir);
  }
  summary.lostBatches++;
  log(`Увага: batch ${rec.batchId} не знайдено в API (404). Його митців (${rec.artistIds.length}) буде подано знову наступним запуском.`);
}

const isNotFound = (e: unknown) => e instanceof Anthropic.NotFoundError;

/**
 * Polls unfinished batches and collects ended ones: results are matched by `custom_id`, valid drafts go to
 * `drafts/<id>.json`, failures get one direct retry — unless the retries' estimate is above `confirmUsd` and `yes` is
 * not set; then only the successes are settled and the batch stays `ended` for a later run. A batch is marked `collected`
 * only when every artist is settled, so an interrupted collect resumes without redoing (and paying for) settled ones.
 */
export async function collectBatches(cfg: CollectConfig, client: ClaudeClient, opts: CollectOptions = {}): Promise<CollectBatchesSummary> {
  const log = opts.log ?? (() => {});
  const summary: CollectBatchesSummary = { batchesCollected: 0, done: 0, failed: 0, retried: 0, retriesHeld: 0, lostBatches: 0, pendingBatches: 0, capReached: false };
  await reconcileSubmitting(cfg.dataDir, client, log);
  const records = await readBatches(cfg.dataDir);
  let retryUsd = 0; // retries approved in this call, against `confirmUsd`
  for (const r of records) {
    if (!isOpen(r)) continue;
    if (r.batchId === null) {
      summary.pendingBatches++;
      continue;
    }
    const rec = r as OpenRecord;
    if (rec.status !== "ended") {
      let b: MessageBatch;
      try {
        b = await client.messages.batches.retrieve(rec.batchId);
      } catch (e) {
        if (!isNotFound(e)) throw e;
        await markLost(cfg, records, rec, summary, log);
        continue;
      }
      if (b.processing_status !== rec.status) {
        rec.status = b.processing_status;
        await writeBatches(cfg.dataDir, records);
      }
      if (rec.status !== "ended") {
        summary.pendingBatches++;
        log(`Batch ${rec.batchId}: ще обробляється (готово ${requestCount(b) - b.request_counts.processing} з ${requestCount(b)}).`);
        continue;
      }
    }
    // read every result first: retries take minutes and must not hold the results stream open
    const expected = new Set(rec.artistIds);
    const results = new Map<string, MessageBatchIndividualResponse["result"]>();
    try {
      for await (const x of await client.messages.batches.results(rec.batchId)) {
        if (expected.has(x.custom_id) && !results.has(x.custom_id)) results.set(x.custom_id, x.result);
      }
    } catch (e) {
      if (!isNotFound(e)) throw e;
      await markLost(cfg, records, rec, summary, log);
      continue;
    }
    log(`Batch ${rec.batchId}: збираю результати (${results.size} з ${rec.artistIds.length}).`);

    const retries: Retry[] = [];
    for (const id of rec.artistIds) {
      const s = (await readState(id, cfg.dataDir))?.synthesize;
      if (s?.batchId === rec.batchId && s.status !== "PENDING") continue; // settled by an earlier, interrupted collect
      const retry = await settleFree(cfg, rec, id, results.get(id), summary);
      if (retry) retries.push(retry);
    }
    if (retries.length > 0) {
      const cost = retries.reduce((sum, x) => sum + estimateCost([x.bundle], cfg, "direct").usd, 0);
      if (retryUsd + cost > cfg.confirmUsd && !opts.yes) {
        summary.retriesHeld += retries.length;
        log(
          `Batch ${rec.batchId}: повтор прямим запитом для ${retries.length} митців коштуватиме ≈ $${cost.toFixed(2)} — більше за SCRAPER_CONFIRM_USD ($${cfg.confirmUsd.toFixed(2)}). Успішні результати збережено; щоб повторити решту, запустіть synthesize з --yes.`,
        );
        continue; // stays `ended`: the next run settles the rest
      }
      if (opts.maxUsd != null) {
        // this batch's successes are already in the ledger; its own estimate no longer counts as pending
        const b = await budgetStatus(cfg.dataDir, rec.budget ?? "all", opts.maxUsd, rec.batchId);
        if (b.remainingUsd! < cost * CAP_SAFETY) {
          summary.retriesHeld += retries.length;
          summary.capReached = true;
          log(`Batch ${rec.batchId}: повтор прямим запитом для ${retries.length} митців ≈ $${cost.toFixed(2)} перевищив би ліміт --max-usd. ${describeBudget(b)}. Успішні результати збережено.`);
          continue;
        }
      }
      retryUsd += cost;
      for (const retry of retries) await retryDirect(cfg, client, rec, retry, summary, log);
    }
    rec.status = "collected";
    await writeBatches(cfg.dataDir, records);
    summary.batchesCollected++;
    log(`Batch ${rec.batchId} зібрано. ${describeBudget(await budgetStatus(cfg.dataDir, rec.budget ?? "all", opts.maxUsd))}.`);
  }
  return summary;
}
