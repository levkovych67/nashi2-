import Anthropic from "@anthropic-ai/sdk";
import type { MessageBatch, MessageBatchIndividualResponse, MessageBatchResult } from "@anthropic-ai/sdk/resources/messages/batches";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { bundleHash, bundlePath } from "../collect/collect.ts";
import type { Config } from "../config.ts";
import type { ArtistBundle } from "../sources/types.ts";
import { writeJsonAtomic } from "../store/files.ts";
import { emptyState, readState, writeState } from "../store/state.ts";
import { classifyError, type ClaudeClient } from "./client.ts";
import type { CallUsage } from "./cost.ts";
import { interpretMessage, synthesizeDirect, type DraftResult } from "./direct.ts";
import { recordOutcome } from "./drafts.ts";
import { PROMPT_VERSION, requestParams } from "./prompt.ts";

/** Requests per Message Batch. */
export const MAX_BATCH_REQUESTS = 1000;
/** Allowed difference between our clock and the API's `created_at` when matching a batch whose create reply was lost. */
const CLOCK_SKEW_MS = 10 * 60_000;
/** The API's rule for `custom_id`. */
const CUSTOM_ID = /^[a-zA-Z0-9_-]{1,64}$/;

/**
 * One line of `batches.json`. `submitting` (with `batchId: null`) is written before `batches.create`, so a reply lost to
 * a crash or the network is found again by `reconcileSubmitting` instead of paying for a second batch.
 */
export interface BatchRecord {
  batchId: string | null;
  createdAt: string;
  artistIds: string[];
  /** Hash of each bundle as it was sent. */
  bundleHashes: Record<string, string>;
  model: string;
  promptVersion: string;
  status: "submitting" | MessageBatch["processing_status"] | "collected";
}

export type SynthConfig = Pick<Config, "model" | "effort" | "dataDir">;

type Log = (message: string) => void;

export function batchesPath(dataDir: string): string {
  return join(dataDir, "batches.json");
}

export async function readBatches(dataDir: string): Promise<BatchRecord[]> {
  try {
    return JSON.parse(await readFile(batchesPath(dataDir), "utf8")) as BatchRecord[];
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw e;
  }
}

async function writeBatches(dataDir: string, records: BatchRecord[]): Promise<void> {
  await writeJsonAtomic(batchesPath(dataDir), records);
}

/** Artists in a batch that has not been collected yet (including one whose create is unconfirmed). */
export async function pendingArtistIds(dataDir: string): Promise<Set<string>> {
  return new Set((await readBatches(dataDir)).filter((r) => r.status !== "collected").flatMap((r) => r.artistIds));
}

export async function loadBundle(dataDir: string, id: string): Promise<ArtistBundle> {
  return JSON.parse(await readFile(bundlePath(dataDir, id), "utf8")) as ArtistBundle;
}

async function markPending(dataDir: string, rec: BatchRecord, slugs: Map<string, string> = new Map()): Promise<void> {
  for (const id of rec.artistIds) {
    const state = (await readState(id, dataDir)) ?? emptyState(id, slugs.get(id) ?? "");
    state.synthesize = { at: rec.createdAt, bundleHash: rec.bundleHashes[id] ?? "", promptVersion: rec.promptVersion, model: rec.model, batchId: rec.batchId!, status: "PENDING" };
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
}

/**
 * Submits Message Batches (≤ 1000 requests each, `custom_id` = artist id) and returns their ids. Artists already in an
 * uncollected batch are skipped. `batches.json` and the artists' `PENDING` state are written before returning.
 */
export async function submitBatch(bundles: ArtistBundle[], cfg: SynthConfig, client: ClaudeClient, opts: SubmitOptions = {}): Promise<string[]> {
  const { chunkSize = MAX_BATCH_REQUESTS, log = () => {} } = opts;
  await reconcileSubmitting(cfg.dataDir, client, log);
  const records = await readBatches(cfg.dataDir);
  const pending = new Set(records.filter((r) => r.status !== "collected").flatMap((r) => r.artistIds));
  const seen = new Set<string>();
  const todo = bundles.filter((b) => !pending.has(b.artist.id) && !seen.has(b.artist.id) && seen.add(b.artist.id));
  const bad = todo.find((b) => !CUSTOM_ID.test(b.artist.id));
  if (bad) throw new Error(`Id митця «${bad.artist.id}» не годиться як custom_id batch`);

  const ids: string[] = [];
  for (let i = 0; i < todo.length; i += chunkSize) {
    const chunk = todo.slice(i, i + chunkSize);
    const requests = chunk.map((b) => ({ custom_id: b.artist.id, params: requestParams(b, cfg) }));
    const rec: BatchRecord = {
      batchId: null,
      createdAt: new Date().toISOString(),
      artistIds: chunk.map((b) => b.artist.id),
      bundleHashes: Object.fromEntries(chunk.map((b) => [b.artist.id, bundleHash(b)])),
      model: cfg.model,
      promptVersion: PROMPT_VERSION,
      status: "submitting",
    };
    records.push(rec);
    await writeBatches(cfg.dataDir, records);
    let batch: MessageBatch;
    try {
      // no SDK retries: a retried create whose first reply was lost would start a second, paid batch
      batch = await client.messages.batches.create({ requests }, { maxRetries: 0 });
    } catch (e) {
      if (e instanceof Anthropic.APIError && e.status !== undefined) {
        // the API answered with an error, so nothing was created
        records.splice(records.indexOf(rec), 1);
        await writeBatches(cfg.dataDir, records);
      } else {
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
  pendingBatches: number;
}

interface CollectOptions {
  log?: Log;
}

/** Retries a failed batch request once with a direct request, then records the outcome. */
async function settleArtist(
  cfg: SynthConfig,
  client: ClaudeClient,
  rec: BatchRecord & { batchId: string },
  id: string,
  result: MessageBatchResult | undefined,
  summary: CollectBatchesSummary,
  log: Log,
): Promise<void> {
  const state = await readState(id, cfg.dataDir);
  const artist = { id, slug: state?.slug ?? "" };
  const at = new Date().toISOString();
  const common = { artist, requestedModel: rec.model, batchId: rec.batchId, at };
  const usage: CallUsage[] = [];
  let first: { status: string; detail?: string };

  if (result?.type === "succeeded") {
    const r = interpretMessage(result.message, "batch");
    if (r.usage) usage.push(r.usage);
    if (r.status === "OK") {
      await recordOutcome(cfg.dataDir, { ...common, status: "OK", draft: r.draft, servedBy: r.model, bundleHash: rec.bundleHashes[id] ?? "", mode: "batch", usage });
      summary.done++;
      return;
    }
    first = { status: r.status, detail: r.detail };
  } else if (result?.type === "errored") {
    first = { status: "ERRORED", detail: `${result.error.error.type}: ${result.error.error.message}` };
  } else if (result?.type === "expired") {
    first = { status: "EXPIRED" };
  } else if (result?.type === "canceled") {
    // somebody cancelled the batch on purpose: no paid retry; the artist is selected again on the next run
    await recordOutcome(cfg.dataDir, { ...common, status: "CANCELED", error: "batch: CANCELED", bundleHash: rec.bundleHashes[id] ?? "", mode: "batch", usage });
    summary.failed++;
    return;
  } else {
    first = { status: "MISSING", detail: "немає результату в batch" };
  }

  const firstText = `batch: ${first.status}${first.detail ? ` (${first.detail})` : ""}`;
  let bundle: ArtistBundle;
  try {
    bundle = await loadBundle(cfg.dataDir, id);
  } catch {
    await recordOutcome(cfg.dataDir, { ...common, status: first.status, error: `${firstText}; пакет не знайдено`, bundleHash: rec.bundleHashes[id] ?? "", mode: "batch", usage });
    summary.failed++;
    return;
  }
  summary.retried++;
  log(`  ${id}: ${firstText} — повтор прямим запитом`);
  const sent = { bundleHash: bundleHash(bundle), mode: "direct" as const };
  let retry: DraftResult;
  try {
    retry = await synthesizeDirect(bundle, cfg, client);
  } catch (e) {
    if (classifyError(e) !== "rejected") throw e; // stop; the batch is not marked collected, so the next run resumes here
    await recordOutcome(cfg.dataDir, { ...common, ...sent, status: "ERRORED", error: `${firstText}; direct: ERRORED (${e instanceof Error ? e.message : String(e)})`, usage });
    summary.failed++;
    return;
  }
  if (retry.usage) usage.push(retry.usage);
  if (retry.status === "OK") {
    await recordOutcome(cfg.dataDir, { ...common, ...sent, status: "OK", draft: retry.draft, servedBy: retry.model, usage });
    summary.done++;
  } else {
    await recordOutcome(cfg.dataDir, { ...common, ...sent, status: retry.status, error: `${firstText}; direct: ${retry.status}${retry.detail ? ` (${retry.detail})` : ""}`, usage });
    summary.failed++;
    log(`  ${id}: повтор теж невдалий (${retry.status}) — потребує перевірки`);
  }
}

/**
 * Polls unfinished batches and collects ended ones: results are matched by `custom_id`, valid drafts go to
 * `drafts/<id>.json`, failures get one direct retry. A batch is marked `collected` only when every artist is settled,
 * so an interrupted collect resumes without redoing (and paying for) artists already settled.
 */
export async function collectBatches(cfg: SynthConfig, client: ClaudeClient, opts: CollectOptions = {}): Promise<CollectBatchesSummary> {
  const log = opts.log ?? (() => {});
  const summary: CollectBatchesSummary = { batchesCollected: 0, done: 0, failed: 0, retried: 0, pendingBatches: 0 };
  await reconcileSubmitting(cfg.dataDir, client, log);
  const records = await readBatches(cfg.dataDir);
  for (const rec of records) {
    if (rec.status === "collected") continue;
    if (rec.batchId === null) {
      summary.pendingBatches++;
      continue;
    }
    if (rec.status !== "ended") {
      const b = await client.messages.batches.retrieve(rec.batchId);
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
    const withId = rec as BatchRecord & { batchId: string };
    // read every result first: retries take minutes and must not hold the results stream open
    const expected = new Set(rec.artistIds);
    const results = new Map<string, MessageBatchIndividualResponse["result"]>();
    for await (const r of await client.messages.batches.results(withId.batchId)) {
      if (expected.has(r.custom_id) && !results.has(r.custom_id)) results.set(r.custom_id, r.result);
    }
    log(`Batch ${rec.batchId}: збираю результати (${results.size} з ${rec.artistIds.length}).`);
    for (const id of rec.artistIds) {
      const s = (await readState(id, cfg.dataDir))?.synthesize;
      if (s?.batchId === rec.batchId && s.status !== "PENDING") continue; // settled by an earlier, interrupted collect
      await settleArtist(cfg, client, withId, id, results.get(id), summary, log);
    }
    rec.status = "collected";
    await writeBatches(cfg.dataDir, records);
    summary.batchesCollected++;
  }
  return summary;
}
