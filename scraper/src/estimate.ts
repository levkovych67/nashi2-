import { stat } from "node:fs/promises";
import type { EnrichmentTarget } from "./backend/types.ts";
import { loadBundle } from "./claude/batch.ts";
import { isOpen, readBatches } from "./claude/batchRecords.ts";
import { describeCalibration, observedCalibration } from "./claude/calibration.ts";
import { bundleTokens, ESTIMATE_MODELS, priorTokens, tokensUsd, type Calibrations, type Mode, type TokenEstimate } from "./claude/cost.ts";
import { bundleProfile } from "./claude/prompt.ts";
import { needsSynthesis } from "./claude/synthesize.ts";
import { budgetStatus, CAP_SAFETY, describeBudget, type BudgetStatus } from "./claude/spend.ts";
import { bundlePath } from "./collect/collect.ts";
import type { Config } from "./config.ts";
import { countByDiscipline, defaultBudget, disciplinesOf, DISCIPLINE_LABELS, inDisciplines, profileOf, type Discipline, type Profile } from "./disciplines.ts";
import { readTargets } from "./export/export.ts";
import { readState } from "./store/state.ts";
import { readHiddenTargets } from "./sync.ts";
import { readOverlay } from "./portraits/overlay.ts";
import { PICK_TOKENS } from "./portraits/pick.ts";

/**
 * `report --estimate` (D-149): what a selection would cost before anything paid runs. Artists with a bundle are
 * estimated from it (calibrated on the musicians' run and on this data dir's finished syntheses); artists without one
 * from the per-profile averages (`collect` is free and gives the exact figure). Nothing is sent anywhere.
 */

export interface EstimateOptions {
  disciplines?: Discipline[] | null;
  ids?: string[] | null;
  mode: Mode;
  /** Everyone in the selection, as if nothing were synthesized yet (a full re-scrape). */
  all?: boolean;
  maxUsd?: number | null;
  budget?: string | null;
  /** Models to price; the configured one is always first. */
  models?: string[];
}

export interface ProfileEstimate {
  profile: Profile;
  artists: number;
  withBundle: number;
  tokens: TokenEstimate;
  calibration: string;
}

export interface SelectionEstimate {
  mode: Mode;
  model: string;
  /** Artists in the selection (by discipline and ids). */
  selected: number;
  notFound: string[];
  /** Synthesized and unchanged: no Claude call. */
  upToDate: number;
  /** Waiting in a batch not collected yet. */
  inBatch: number;
  /** To be sent to Claude, by primary discipline. */
  toSynthesize: number;
  byDiscipline: Record<Discipline, number>;
  withBundle: number;
  withoutBundle: number;
  tokens: TokenEstimate;
  profiles: ProfileEstimate[];
  perModel: { model: string; batchUsd: number; directUsd: number }[];
  /** The configured model in the chosen mode. */
  usd: number;
  budget: BudgetStatus;
  /** With a cap: how many of the selection fit in what is left of it (estimates × CAP_SAFETY). */
  fitInCap: number | null;
}

async function exists(path: string): Promise<boolean> {
  return stat(path).then(() => true, () => false);
}

function add(a: TokenEstimate, b: TokenEstimate): void {
  a.input += b.input;
  a.cacheRead += b.cacheRead;
  a.output += b.output;
}

/** The targets of a selection (published from `targets.json`; with `hidden`, the hidden ones too). */
export async function selectTargets(dataDir: string, opts: { disciplines?: Discipline[] | null; ids?: string[] | null; hidden?: boolean }): Promise<{ targets: EnrichmentTarget[]; notFound: string[] }> {
  const all = [...(await readTargets(dataDir)), ...(opts.hidden ? await readHiddenTargets(dataDir) : [])];
  const wanted = opts.ids ? new Set(opts.ids) : null;
  const notFound = opts.ids ? opts.ids.filter((x) => !all.some((t) => t.id === x || t.slug === x)) : [];
  const targets = all.filter((t) => inDisciplines(t, opts.disciplines) && (!wanted || wanted.has(t.id) || wanted.has(t.slug)));
  return { targets, notFound };
}

export async function estimateSelection(cfg: Pick<Config, "dataDir" | "model">, opts: EstimateOptions): Promise<SelectionEstimate> {
  const { targets, notFound } = await selectTargets(cfg.dataDir, opts);
  const calibration: Calibrations = await observedCalibration(cfg.dataDir);
  const pending = new Set((await readBatches(cfg.dataDir)).filter(isOpen).flatMap((r) => r.artistIds));
  const profiles = new Map<Profile, ProfileEstimate>();
  const perArtistUsd: number[] = [];
  const tokens: TokenEstimate = { input: 0, cacheRead: 0, output: 0 };
  const chosen: EnrichmentTarget[] = [];
  let upToDate = 0;
  let inBatch = 0;
  let withBundle = 0;
  for (const t of targets) {
    if (pending.has(t.id)) {
      inBatch++;
      continue;
    }
    const state = await readState(t.id, cfg.dataDir);
    let profile: Profile;
    let tk: TokenEstimate;
    let bundled = false;
    if (await exists(bundlePath(cfg.dataDir, t.id))) {
      if (!opts.all && !needsSynthesis(state, cfg)) {
        upToDate++;
        continue;
      }
      const bundle = await loadBundle(cfg.dataDir, t.id);
      profile = bundleProfile(bundle);
      tk = bundleTokens(bundle, calibration);
      bundled = true;
    } else {
      if (!opts.all && state?.synthesize?.status === "done") {
        upToDate++;
        continue;
      }
      profile = profileOf(disciplinesOf(t));
      tk = priorTokens(profile, calibration);
    }
    chosen.push(t);
    if (bundled) withBundle++;
    add(tokens, tk);
    perArtistUsd.push(tokensUsd(tk, cfg.model, opts.mode));
    const p = profiles.get(profile) ?? { profile, artists: 0, withBundle: 0, tokens: { input: 0, cacheRead: 0, output: 0 }, calibration: describeCalibration(calibration[profile]) };
    p.artists++;
    if (bundled) p.withBundle++;
    add(p.tokens, tk);
    profiles.set(profile, p);
  }
  const models = [...new Set([cfg.model, ...(opts.models ?? ESTIMATE_MODELS)])];
  const perModel = models.map((model) => ({ model, batchUsd: tokensUsd(tokens, model, "batch"), directUsd: tokensUsd(tokens, model, "direct") }));
  const budget = await budgetStatus(cfg.dataDir, opts.budget ?? defaultBudget(opts.disciplines), opts.maxUsd);
  let fitInCap: number | null = null;
  if (budget.remainingUsd !== null) {
    let acc = 0;
    fitInCap = 0;
    for (const u of perArtistUsd) {
      if (acc + u * CAP_SAFETY > budget.remainingUsd) break;
      acc += u * CAP_SAFETY;
      fitInCap++;
    }
  }
  return {
    mode: opts.mode,
    model: cfg.model,
    selected: targets.length,
    notFound,
    upToDate,
    inBatch,
    toSynthesize: chosen.length,
    byDiscipline: countByDiscipline(chosen),
    withBundle,
    withoutBundle: chosen.length - withBundle,
    tokens,
    profiles: [...profiles.values()],
    perModel,
    usd: tokensUsd(tokens, cfg.model, opts.mode),
    budget,
    fitInCap,
  };
}

export interface PortraitEstimate {
  selected: number;
  hidden: number;
  notFound: string[];
  /** Already looked up (an overlay exists): with a portrait, needing a pick (undecided Commons files only). */
  looked: number;
  withPortrait: number;
  needPick: number;
  /** Not looked up yet: each might need a pick (an upper bound). */
  notLooked: number;
  /** Claude cost with `--claude-pick`: for the known picks, and at most for all the rest too. Without it: $0. */
  pickUsd: number;
  pickUsdMax: number;
  budget: BudgetStatus;
}

/** `report --estimate --portraits`: the portrait mode costs nothing in Claude unless `--claude-pick` is given. */
export async function estimatePortraits(cfg: Pick<Config, "dataDir" | "model">, opts: { disciplines?: Discipline[] | null; ids?: string[] | null; claudePick?: boolean; maxUsd?: number | null; budget?: string | null }): Promise<PortraitEstimate> {
  const { targets, notFound } = await selectTargets(cfg.dataDir, { disciplines: opts.disciplines, ids: opts.ids, hidden: true });
  let looked = 0;
  let withPortrait = 0;
  let needPick = 0;
  for (const t of targets) {
    const o = await readOverlay(cfg.dataDir, t.id);
    if (!o) continue;
    looked++;
    if (o.portrait) withPortrait++;
    else if (o.undecided.length > 0 && !o.claude) needPick++;
  }
  const one = tokensUsd(PICK_TOKENS, cfg.model, "direct");
  const notLooked = targets.length - looked;
  return {
    selected: targets.length,
    hidden: targets.filter((t) => t.status === "HIDDEN").length,
    notFound,
    looked,
    withPortrait,
    needPick,
    notLooked,
    pickUsd: opts.claudePick ? needPick * one : 0,
    pickUsdMax: opts.claudePick ? (needPick + notLooked) * one : 0,
    budget: await budgetStatus(cfg.dataDir, opts.budget ?? defaultBudget(opts.disciplines ?? ["MUSIC"]), opts.maxUsd),
  };
}

export function renderPortraitEstimate(e: PortraitEstimate, claudePick: boolean): string[] {
  return [
    `Оцінка режиму portraits (D-143). Нічого не надсилається.`,
    `Митців у виборі: ${e.selected} (прихованих: ${e.hidden})${e.notFound.length ? `; не знайдено: ${e.notFound.length} (виконайте sync)` : ""}`,
    `  уже переглянуто: ${e.looked} (з портретом: ${e.withPortrait}; лише непевні файли Commons, для --claude-pick: ${e.needPick}); ще не переглянуто: ${e.notLooked}`,
    `Пошук портретів і робіт: Вікідані, Commons, Вікіпедія, сайт, Deezer, Spotify, YouTube — безкоштовно, Claude не потрібен.`,
    claudePick
      ? `--claude-pick: ≈ ${usd(e.pickUsd)} за відомі випадки, не більше ≈ ${usd(e.pickUsdMax)}, якщо кожен ще не переглянутий потребуватиме вибору (≈ $${(e.pickUsdMax / Math.max(1, e.needPick + e.notLooked)).toFixed(3)} за запит).`
      : `Claude: $0.00 (без --claude-pick).`,
    `${describeBudget(e.budget)}.`,
  ];
}

const usd = (n: number) => `$${n.toFixed(2)}`;
const mln = (n: number) => `${(n / 1e6).toFixed(1)} млн`;
const per = (n: number, k: number) => (k > 0 ? Math.round(n / k).toLocaleString("uk-UA") : "0");

export function renderEstimate(e: SelectionEstimate, label: string): string[] {
  const lines = [
    `Оцінка вартості synthesize (${label}), ${e.mode === "batch" ? "batch, −50%" : "прямі запити"}, модель ${e.model}. Нічого не надсилається.`,
    `Митців у виборі: ${e.selected}${e.notFound.length ? `; не знайдено за --ids: ${e.notFound.join(", ")}` : ""}`,
    `  уже складено й не змінилося: ${e.upToDate}; чекають у незібраних batch: ${e.inBatch}`,
    `  до Claude: ${e.toSynthesize} (з пакетом — точна оцінка: ${e.withBundle}; без пакета — за середнім, спершу collect: ${e.withoutBundle})`,
  ];
  const by = Object.entries(e.byDiscipline).filter(([, n]) => n > 0);
  if (by.length) lines.push(`  за основною дисципліною: ${by.map(([d, n]) => `${DISCIPLINE_LABELS[d as Discipline]} (${d}) ${n}`).join(", ")}`);
  const k = e.toSynthesize;
  lines.push(`Токени: вхід ≈ ${mln(e.tokens.input)}, з кешу ≈ ${mln(e.tokens.cacheRead)}, вихід ≈ ${mln(e.tokens.output)} (на профіль ${per(e.tokens.input, k)} / ${per(e.tokens.cacheRead, k)} / ${per(e.tokens.output, k)})`);
  for (const p of e.profiles) {
    lines.push(`  ${p.profile === "arts" ? "мистецький профіль" : "музичний профіль"}: ${p.artists} митців, вихід на профіль ≈ ${per(p.tokens.output, p.artists)}; калібрування ${p.calibration}${p.profile === "arts" && !/цієї теки/.test(p.calibration) ? "; довжина біографії — припущення ×1.5 до першого batch" : ""}`);
  }
  lines.push("Вартість за моделями (ті самі токени за цінами claude/cost.ts):");
  for (const m of e.perModel) lines.push(`  ${m.model.padEnd(18)} batch ${usd(m.batchUsd).padStart(9)} (${k > 0 ? `$${(m.batchUsd / k).toFixed(4)}` : "$0"} на профіль)   прямі запити ${usd(m.directUsd).padStart(9)}`);
  lines.push(`${describeBudget(e.budget)}${e.fitInCap !== null ? `; у межах ліміту (з запасом ×${CAP_SAFETY}) ≈ ${e.fitInCap} з ${k} митців` : ""}.`);
  return lines;
}
