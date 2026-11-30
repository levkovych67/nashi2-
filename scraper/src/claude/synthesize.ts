import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { bundleHash } from "../collect/collect.ts";
import type { Config } from "../config.ts";
import { readState, type ArtistState } from "../store/state.ts";
import { collectBatches, isOpen, loadBundle, MAX_BATCH_REQUESTS, readBatches, submitBatch, type CollectBatchesSummary } from "./batch.ts";
import { classifyError, type ClaudeClient } from "./client.ts";
import { estimateCost, type CostEstimate, type Mode } from "./cost.ts";
import { synthesizeDirect, type DraftResult } from "./direct.ts";
import { recordOutcome } from "./drafts.ts";
import { inDisciplines, type Discipline } from "../disciplines.ts";
import { promptVersionFor, stateDisciplines, stateProfile } from "./profiles.ts";
import { bundleProfile } from "./prompt.ts";

/** How often `--wait` polls unfinished batches. */
export const POLL_MS = 60_000;

export type SynthesizeConfig = Pick<Config, "model" | "effort" | "dataDir" | "confirmUsd">;

export interface SelectOptions {
  /** Artist ids or slugs. */
  ids?: string[] | null;
  /** Only artists whose primary discipline (as collected) is one of these. */
  disciplines?: Discipline[] | null;
  limit?: number | null;
  /** Select even when nothing changed (artists in an unfinished batch are still skipped). */
  force?: boolean;
}

export interface SynthesizeOptions extends SelectOptions {
  mode: Mode;
  dryRun?: boolean;
  /** Go on even when the estimate is above `confirmUsd`. */
  yes?: boolean;
  /** Poll unfinished batches until all of them are collected. */
  wait?: boolean;
  log?: (message: string) => void;
}

export interface SynthesizeDeps {
  /** Called only when the API is really needed (never on `--dry-run` or with nothing to do). */
  client: () => ClaudeClient | Promise<ClaudeClient>;
  sleep?: (ms: number) => Promise<void>;
}

export interface SynthesizeSummary {
  dryRun: boolean;
  selected: number;
  estimate: CostEstimate;
  submitted: string[];
  done: number;
  failed: number;
  retried: number;
  /** Direct retries waiting for `--yes`. */
  retriesHeld: number;
  /** Batches still not collected at the end. */
  pendingBatches: number;
  notFound: string[];
}

/**
 * An artist needs Claude when it has no synthesis yet, or its bundle, the prompt version of its profile or the model
 * changed. The musicians' prompt version is unchanged by the arts profile, so musicians are not selected again.
 */
export function needsSynthesis(state: ArtistState | null, cfg: Pick<Config, "model">): boolean {
  const s = state?.synthesize;
  if (!s) return true;
  // PENDING here: its batch is no longer open in batches.json; LOST: the API forgot the batch; CANCELED: on purpose
  if (s.status === "PENDING" || s.status === "CANCELED" || s.status === "LOST") return true;
  return s.bundleHash !== state?.collect?.bundleHash || s.promptVersion !== promptVersionFor(stateProfile(state)) || s.model !== cfg.model;
}

/** Ids (sorted) of artists with a bundle that need synthesis; artists in an unfinished batch never are. */
export async function selectForSynthesis(cfg: Pick<Config, "model" | "dataDir">, opts: SelectOptions): Promise<{ ids: string[]; notFound: string[] }> {
  let files: string[];
  try {
    files = await readdir(join(cfg.dataDir, "bundles"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    files = [];
  }
  const all = files.filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -".json".length)).sort();
  const pending = new Set((await readBatches(cfg.dataDir)).filter(isOpen).flatMap((r) => r.artistIds));
  const wanted = opts.ids ? new Set(opts.ids) : null;
  const matched = new Set<string>();
  const ids: string[] = [];
  for (const id of all) {
    const state = await readState(id, cfg.dataDir);
    if (wanted) {
      const hit = wanted.has(id) ? id : state?.slug && wanted.has(state.slug) ? state.slug : null;
      if (!hit) continue;
      matched.add(hit);
    }
    if (pending.has(id)) continue;
    if (!inDisciplines({ disciplines: stateDisciplines(state) }, opts.disciplines)) continue;
    if (!opts.force && !needsSynthesis(state, cfg)) continue;
    ids.push(id);
  }
  return { ids: opts.limit ? ids.slice(0, opts.limit) : ids, notFound: opts.ids ? opts.ids.filter((x) => !matched.has(x)) : [] };
}

async function estimateFor(dataDir: string, ids: string[], cfg: Pick<Config, "model">, mode: Mode): Promise<CostEstimate> {
  const total: CostEstimate = { artists: 0, inputTokens: 0, outputTokens: 0, usd: 0 };
  for (const id of ids) {
    // one bundle at a time: thousands of bundles do not fit in memory together
    const e = estimateCost([await loadBundle(dataDir, id)], cfg, mode);
    total.artists += e.artists;
    total.inputTokens += e.inputTokens;
    total.outputTokens += e.outputTokens;
    total.usd += e.usd;
  }
  return total;
}

const usd = (n: number) => `$${n.toFixed(2)}`;
const thousands = (n: number) => `${Math.round(n / 1000)} тис.`;

function addCollected(summary: SynthesizeSummary, c: CollectBatchesSummary): void {
  summary.done += c.done;
  summary.failed += c.failed;
  summary.retried += c.retried;
  summary.retriesHeld = c.retriesHeld; // the latest collect knows what is still held
}

/** Open batches (not collected, not lost). */
async function openBatches(dataDir: string): Promise<number> {
  return (await readBatches(dataDir)).filter(isOpen).length;
}

/** Batches the API is still processing: the only ones worth waiting for (not unconfirmed creates, not held retries). */
async function processingBatches(dataDir: string): Promise<number> {
  return (await readBatches(dataDir)).filter((r) => r.batchId !== null && (r.status === "in_progress" || r.status === "canceling")).length;
}

/**
 * The `synthesize` stage. Batch mode: collect finished batches, then submit the selected artists; with `wait`, poll every
 * 60 s until everything is collected. Direct mode: one request per artist. The estimate is printed first; above
 * `confirmUsd` nothing is sent without `yes`. `dryRun` reads local files only.
 */
export async function runSynthesize(cfg: SynthesizeConfig, opts: SynthesizeOptions, deps: SynthesizeDeps): Promise<SynthesizeSummary> {
  const log = opts.log ?? (() => {});
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let client: ClaudeClient | null = null;
  const api = async () => (client ??= await deps.client());
  const summary: SynthesizeSummary = { dryRun: !!opts.dryRun, selected: 0, estimate: estimateCost([], cfg, opts.mode), submitted: [], done: 0, failed: 0, retried: 0, retriesHeld: 0, pendingBatches: 0, notFound: [] };
  const collect = async () => addCollected(summary, await collectBatches(cfg, await api(), { log, yes: opts.yes }));

  if (opts.mode === "batch" && !opts.dryRun && (await openBatches(cfg.dataDir)) > 0) await collect();

  const sel = await selectForSynthesis(cfg, opts);
  summary.notFound = sel.notFound;
  summary.selected = sel.ids.length;
  if (sel.notFound.length > 0) log(`Не знайдено за --ids: ${sel.notFound.join(", ")}`);
  summary.estimate = await estimateFor(cfg.dataDir, sel.ids, cfg, opts.mode);
  const e = summary.estimate;
  log(`Митців для Claude: ${e.artists} (${opts.mode === "batch" ? "batch, −50%" : "прямі запити"}, ${cfg.model}, effort ${cfg.effort}).`);
  if (e.artists > 0) log(`Оцінка: ≈ ${usd(e.usd)} (вхід ≈ ${thousands(e.inputTokens)} токенів, вихід ≈ ${thousands(e.outputTokens)} токенів).`);
  else log(`Оцінка: $0.00 — нових митців для Claude немає.`);

  if (opts.dryRun) {
    const open = await openBatches(cfg.dataDir);
    summary.pendingBatches = open;
    if (open > 0) log(`Незібраних batch: ${open}.`);
    if (e.usd > cfg.confirmUsd) log(`Оцінка більша за SCRAPER_CONFIRM_USD (${usd(cfg.confirmUsd)}): для запуску знадобиться --yes.`);
    log("Пробний запуск: до Claude API нічого не надіслано.");
    return summary;
  }

  if (sel.ids.length > 0) {
    if (e.usd > cfg.confirmUsd && !opts.yes) {
      throw new Error(`Оцінка ≈ ${usd(e.usd)} більша за SCRAPER_CONFIRM_USD (${usd(cfg.confirmUsd)}). Щоб продовжити, додайте --yes або зменште вибір (--limit, --ids).`);
    }
    const c = await api();
    if (opts.mode === "batch") {
      for (let i = 0; i < sel.ids.length; i += MAX_BATCH_REQUESTS) {
        const bundles = [];
        for (const id of sel.ids.slice(i, i + MAX_BATCH_REQUESTS)) bundles.push(await loadBundle(cfg.dataDir, id));
        summary.submitted.push(...(await submitBatch(bundles, cfg, c, { log })));
      }
    } else {
      let n = 0;
      for (const id of sel.ids) {
        n++;
        const bundle = await loadBundle(cfg.dataDir, id);
        let r: Omit<DraftResult, "status"> & { status: DraftResult["status"] | "ERRORED" };
        try {
          r = await synthesizeDirect(bundle, cfg, c);
        } catch (err) {
          if (classifyError(err) !== "rejected") throw err; // stop: the next run continues with the artists left
          r = { status: "ERRORED", usage: [], model: cfg.model, detail: err instanceof Error ? err.message : String(err) };
        }
        const ok = r.status === "OK";
        await recordOutcome(cfg.dataDir, {
          artist: { id, slug: bundle.artist.slug },
          status: r.status,
          draft: r.draft,
          servedBy: r.model,
          ...(ok ? {} : { error: `direct: ${r.status}${r.detail ? ` (${r.detail})` : ""}` }),
          bundleHash: bundleHash(bundle),
          promptVersion: promptVersionFor(bundleProfile(bundle)),
          requestedModel: cfg.model,
          effort: cfg.effort,
          mode: "direct",
          usage: r.usage,
          at: new Date().toISOString(),
        });
        if (ok) summary.done++;
        else summary.failed++;
        log(`[${n}/${sel.ids.length}] ${bundle.artist.name} — ${ok ? "готово" : `${r.status}, потребує перевірки`}`);
      }
    }
  }

  if (opts.mode === "batch" && opts.wait) {
    while ((await processingBatches(cfg.dataDir)) > 0) {
      await sleep(POLL_MS);
      await collect();
    }
  }
  summary.pendingBatches = await openBatches(cfg.dataDir);
  return summary;
}
