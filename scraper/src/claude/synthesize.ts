import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { bundleHash } from "../collect/collect.ts";
import type { Config } from "../config.ts";
import { readState, type ArtistState } from "../store/state.ts";
import { collectBatches, isOpen, loadBundle, MAX_BATCH_REQUESTS, readBatches, submitBatch, type CollectBatchesSummary } from "./batch.ts";
import { describeCalibration, observedCalibration } from "./calibration.ts";
import { classifyError, type ClaudeClient } from "./client.ts";
import { addTokens, bundleTokens, emptyEstimate, tokensUsd, type Calibrations, type CostEstimate, type Mode, type TokenEstimate } from "./cost.ts";
import { synthesizeDirect, type DraftResult } from "./direct.ts";
import { recordOutcome } from "./drafts.ts";
import { budgetStatus, CAP_SAFETY, capMessage, describeBudget, type BudgetStatus } from "./spend.ts";
import { defaultBudget, inDisciplines, type Discipline } from "../disciplines.ts";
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
  /** Hard spend cap of the budget (`--max-usd`, D-149): nothing is sent past it. */
  maxUsd?: number | null;
  /** The spend budget (`--budget`); by default the selection's disciplines (`painting`) or `all`. */
  budget?: string | null;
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
  /** Artists left unsent because the budget's cap (`--max-usd`) would be passed. */
  heldByCap: number;
  capReached: boolean;
  /** The budget after the stage. */
  budget: BudgetStatus | null;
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

/** Calibrated expected tokens of each artist's request, read one bundle at a time (thousands do not fit in memory). */
async function tokensFor(dataDir: string, ids: string[], calibration: Calibrations): Promise<Map<string, TokenEstimate>> {
  const out = new Map<string, TokenEstimate>();
  for (const id of ids) out.set(id, bundleTokens(await loadBundle(dataDir, id), calibration));
  return out;
}

function sumOf(ids: string[], tokens: Map<string, TokenEstimate>, model: string, mode: Mode): CostEstimate {
  const total = emptyEstimate();
  for (const id of ids) addTokens(total, tokens.get(id)!, model, mode);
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
 * `confirmUsd` nothing is sent without `yes`. With `maxUsd` (D-149) only what fits in the budget's remaining sum
 * (estimates × CAP_SAFETY) is sent, and direct requests stop at the cap. `dryRun` reads local files only.
 */
export async function runSynthesize(cfg: SynthesizeConfig, opts: SynthesizeOptions, deps: SynthesizeDeps): Promise<SynthesizeSummary> {
  const log = opts.log ?? (() => {});
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let client: ClaudeClient | null = null;
  const api = async () => (client ??= await deps.client());
  const budget = opts.budget ?? defaultBudget(opts.disciplines);
  const cap = opts.maxUsd ?? null;
  const summary: SynthesizeSummary = { dryRun: !!opts.dryRun, selected: 0, estimate: emptyEstimate(), submitted: [], done: 0, failed: 0, retried: 0, retriesHeld: 0, pendingBatches: 0, notFound: [], heldByCap: 0, capReached: false, budget: null };
  const collect = async () => {
    const c = await collectBatches(cfg, await api(), { log, yes: opts.yes, maxUsd: cap });
    addCollected(summary, c);
    if (c.capReached) summary.capReached = true;
  };

  if (opts.mode === "batch" && !opts.dryRun && (await openBatches(cfg.dataDir)) > 0) await collect();

  const sel = await selectForSynthesis(cfg, opts);
  summary.notFound = sel.notFound;
  summary.selected = sel.ids.length;
  if (sel.notFound.length > 0) log(`Не знайдено за --ids: ${sel.notFound.join(", ")}`);
  const calibration = await observedCalibration(cfg.dataDir);
  const tokens = await tokensFor(cfg.dataDir, sel.ids, calibration);
  summary.estimate = sumOf(sel.ids, tokens, cfg.model, opts.mode);
  const e = summary.estimate;
  log(`Митців для Claude: ${e.artists} (${opts.mode === "batch" ? "batch, −50%" : "прямі запити"}, ${cfg.model}, effort ${cfg.effort}).`);
  if (e.artists > 0) {
    log(`Оцінка: ≈ ${usd(e.usd)} (вхід ≈ ${thousands(e.inputTokens)} токенів, з кешу ≈ ${thousands(e.cacheReadTokens)}, вихід ≈ ${thousands(e.outputTokens)}).`);
    for (const p of ["music", "arts"] as const) if (calibration[p]?.samples) log(`Калібрування ${p === "arts" ? "мистецького" : "музичного"} профілю: ${describeCalibration(calibration[p])}.`);
  } else log(`Оцінка: $0.00 — нових митців для Claude немає.`);

  // the hard cap: a batch is sent only for what fits in what is left of the budget
  let ids = sel.ids;
  if (cap !== null) {
    const b = await budgetStatus(cfg.dataDir, budget, cap);
    log(`${describeBudget(b)}.`);
    if (opts.mode === "batch") {
      let acc = 0;
      const fit: string[] = [];
      for (const id of ids) {
        const next = tokensUsd(tokens.get(id)!, cfg.model, opts.mode) * CAP_SAFETY;
        if (acc + next > b.remainingUsd!) break;
        acc += next;
        fit.push(id);
      }
      if (fit.length < ids.length) {
        summary.capReached = true;
        summary.heldByCap = ids.length - fit.length;
        log(`Ліміт --max-usd: у межах залишку бюджету ${fit.length} з ${ids.length} митців; решту (${summary.heldByCap}) не подаю.`);
      }
      ids = fit;
    }
  }
  const toSend = sumOf(ids, tokens, cfg.model, opts.mode);

  if (opts.dryRun) {
    const open = await openBatches(cfg.dataDir);
    summary.pendingBatches = open;
    if (open > 0) log(`Незібраних batch: ${open}.`);
    if (toSend.usd > cfg.confirmUsd) log(`Оцінка більша за SCRAPER_CONFIRM_USD (${usd(cfg.confirmUsd)}): для запуску знадобиться --yes.`);
    log("Пробний запуск: до Claude API нічого не надіслано.");
    return summary;
  }

  if (ids.length > 0) {
    if (toSend.usd > cfg.confirmUsd && !opts.yes) {
      throw new Error(`Оцінка ≈ ${usd(toSend.usd)} більша за SCRAPER_CONFIRM_USD (${usd(cfg.confirmUsd)}). Щоб продовжити, додайте --yes або зменште вибір (--limit, --ids, --discipline, --max-usd).`);
    }
    const c = await api();
    if (opts.mode === "batch") {
      for (let i = 0; i < ids.length; i += MAX_BATCH_REQUESTS) {
        const bundles = [];
        for (const id of ids.slice(i, i + MAX_BATCH_REQUESTS)) bundles.push(await loadBundle(cfg.dataDir, id));
        summary.submitted.push(...(await submitBatch(bundles, cfg, c, { log, budget, calibration })));
      }
    } else {
      let n = 0;
      for (const id of ids) {
        n++;
        if (cap !== null) {
          const b = await budgetStatus(cfg.dataDir, budget, cap);
          const next = tokensUsd(tokens.get(id)!, cfg.model, "direct") * CAP_SAFETY;
          if (b.remainingUsd! < next) {
            summary.capReached = true;
            summary.heldByCap = ids.length - n + 1;
            log(capMessage(b, next));
            break;
          }
        }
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
          budget,
          estimate: bundleTokens(bundle),
        });
        if (ok) summary.done++;
        else summary.failed++;
        log(`[${n}/${ids.length}] ${bundle.artist.name} — ${ok ? "готово" : `${r.status}, потребує перевірки`}`);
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
  summary.budget = await budgetStatus(cfg.dataDir, budget, cap);
  log(`${describeBudget(summary.budget)}.`);
  return summary;
}
