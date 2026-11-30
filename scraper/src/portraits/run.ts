import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { readOut } from "../assemble/assemble.ts";
import { validateEnrichmentInput } from "../assemble/schema.ts";
import { AdminApiError } from "../backend/client.ts";
import type { EnrichmentTarget } from "../backend/types.ts";
import { loadBundle } from "../claude/batch.ts";
import { classifyError, type ClaudeClient } from "../claude/client.ts";
import { tokensUsd, usageCost } from "../claude/cost.ts";
import { readDraft } from "../claude/drafts.ts";
import { budgetStatus, CAP_SAFETY, capMessage, recordSpend } from "../claude/spend.ts";
import type { Config } from "../config.ts";
import { defaultBudget, primaryDiscipline, type Discipline } from "../disciplines.ts";
import { selectTargets } from "../estimate.ts";
import { removedOnServer, updateTargets, type AdminClient } from "../export/export.ts";
import type { SourceOptions } from "../sources/fetch.ts";
import type { WorkCandidate } from "../sources/types.ts";
import { emptyState, readState, writeState } from "../store/state.ts";
import { hiddenTargetsPath } from "../sync.ts";
import { writeJsonAtomic } from "../store/files.ts";
import { readFile } from "node:fs/promises";
import { findPortraitAndWorks } from "./find.ts";
import { exportInput, hasContent, OVERLAY_MAX_AGE_DAYS, readOverlay, toImage, writeOverlay, type PortraitOverlay } from "./overlay.ts";
import { pickPortrait, PICK_TOKENS } from "./pick.ts";

const DAY_MS = 86_400_000;

export interface PortraitOptions {
  /** The artists (ids or slugs), e.g. the musicians without an avatar exported from the database (D-143). */
  ids: string[];
  disciplines?: Discipline[] | null;
  limit?: number | null;
  /** Look again even when a result younger than 30 days exists. */
  force?: boolean;
  /** Decide and report only: no Claude call, nothing sent to the site. */
  dryRun?: boolean;
  /** Ask Claude about undecided Commons files when no deterministic source gave a portrait (paid, off by default). */
  claudePick?: boolean;
  yes?: boolean;
  maxUsd?: number | null;
  budget?: string | null;
  /** Send what was found to the site (only images and works are added). */
  export?: boolean;
  includeFlagged?: boolean;
  log?: (message: string) => void;
}

export interface PortraitDeps {
  admin?: AdminClient;
  claude?: () => ClaudeClient | Promise<ClaudeClient>;
  source?: Omit<SourceOptions, "dataDir">;
}

export interface PortraitSummary {
  selected: number;
  notFound: string[];
  /** Looked up now / reused from an earlier run. */
  looked: number;
  reused: number;
  withPortrait: number;
  bySource: Record<string, number>;
  withWorks: number;
  nothing: number;
  /** `--claude-pick`: calls made, portraits it picked, cost. */
  picks: number;
  picked: number;
  pickUsd: number;
  /** Artists that would need a pick (`--dry-run`, or held by the cost guard). */
  pickWaiting: number;
  capReached: boolean;
  export: PortraitExportSummary | null;
}

export interface PortraitExportSummary {
  exported: number;
  wouldExport: number;
  unchanged: number;
  failed: number;
  /** The server holds a profile this data dir does not know: sending would replace it. */
  unknownOnServer: number;
  removed: number;
  /** Hidden artists that now have a portrait or works on the site: candidates for PUBLISHED again (D-143). */
  unhide: { id: string; slug: string; added: string }[];
  unauthorized: boolean;
}

async function bundleWorksOf(dataDir: string, id: string): Promise<WorkCandidate[]> {
  let bundle;
  try {
    bundle = await loadBundle(dataDir, id);
  } catch {
    return [];
  }
  // a source the draft judged not about this artist (a namesake in MusicBrainz) gives no works
  const draft = await readDraft(dataDir, id);
  const notSame = new Set((draft?.draft.sourceChecks ?? []).filter((c) => c.verdict !== "SAME").map((c) => c.documentId));
  return bundle.candidates.works.filter((w) => !notSame.has(w.sourceId));
}

/**
 * The portrait-and-works mode (D-143): for the given artists (published and hidden), find a portrait and works without
 * Claude (`findPortraitAndWorks`), keep them in `portraits/<id>.json`, optionally let Claude pick among undecided
 * Commons files (`--claude-pick`, paid, under the cost guard and the cap), and with `export` add them to the site.
 */
export async function runPortraits(cfg: Pick<Config, "dataDir" | "model" | "confirmUsd" | "youtubeApiKey">, deps: PortraitDeps, opts: PortraitOptions): Promise<PortraitSummary> {
  const log = opts.log ?? (() => {});
  const now = deps.source?.now ?? Date.now;
  if (opts.ids.length === 0) throw new Error("Вкажіть митців: portraits --ids-file файл (наприклад, список музикантів без аватарки з бази) або --ids a,b");
  const { targets, notFound } = await selectTargets(cfg.dataDir, { disciplines: opts.disciplines, ids: opts.ids, hidden: true });
  const chosen = opts.limit ? targets.slice(0, opts.limit) : targets;
  const s: PortraitSummary = { selected: chosen.length, notFound, looked: 0, reused: 0, withPortrait: 0, bySource: {}, withWorks: 0, nothing: 0, picks: 0, picked: 0, pickUsd: 0, pickWaiting: 0, capReached: false, export: null };
  if (notFound.length > 0) log(`Не знайдено в targets.json і targets-hidden.json: ${notFound.join(", ")} (виконайте sync)`);
  const budget = opts.budget ?? defaultBudget(opts.disciplines ?? ["MUSIC"]);
  const pickUsd = tokensUsd(PICK_TOKENS, cfg.model, "direct");
  let client: ClaudeClient | null = null;
  let spentRun = 0;
  let pickStopped = false;

  let n = 0;
  for (const t of chosen) {
    n++;
    let overlay = await readOverlay(cfg.dataDir, t.id);
    const fresh = overlay && now() - Date.parse(overlay.at) < OVERLAY_MAX_AGE_DAYS * DAY_MS;
    if (overlay && fresh && !opts.force) s.reused++;
    else {
      overlay = await findPortraitAndWorks(t, { ...deps.source, dataDir: cfg.dataDir, bundleWorks: await bundleWorksOf(cfg.dataDir, t.id), youtubeApiKey: cfg.youtubeApiKey });
      s.looked++;
      await writeOverlay(cfg.dataDir, overlay);
    }

    if (!overlay.portrait && overlay.undecided.length > 0 && opts.claudePick && !overlay.claude) {
      if (opts.dryRun || pickStopped) s.pickWaiting++;
      else if (spentRun + pickUsd > cfg.confirmUsd && !opts.yes) {
        s.pickWaiting++;
        pickStopped = true;
        log(`--claude-pick: наступний запит ≈ $${pickUsd.toFixed(3)} перевищив би SCRAPER_CONFIRM_USD ($${cfg.confirmUsd.toFixed(2)}): далі без Claude (додайте --yes).`);
      } else {
        const b = opts.maxUsd != null ? await budgetStatus(cfg.dataDir, budget, opts.maxUsd) : null;
        if (b && b.remainingUsd! < pickUsd * CAP_SAFETY) {
          s.pickWaiting++;
          s.capReached = pickStopped = true;
          log(capMessage(b, pickUsd * CAP_SAFETY));
        } else {
          overlay = await claudePick(cfg, t, overlay, (client ??= await deps.claude!()), budget, s, log);
          spentRun += usageCost(overlay.claude?.usage ?? []);
          await writeOverlay(cfg.dataDir, overlay);
        }
      }
    }

    if (overlay.portrait) {
      s.withPortrait++;
      s.bySource[overlay.portrait.source] = (s.bySource[overlay.portrait.source] ?? 0) + 1;
    }
    if (overlay.works.length > 0) s.withWorks++;
    if (!hasContent(overlay)) s.nothing++;
    log(`[${n}/${chosen.length}] ${t.name}${t.status === "HIDDEN" ? " (прихований)" : ""} — ${overlay.portrait ? `портрет: ${overlay.portrait.source}` : "портрета немає"}; робіт: ${overlay.works.length}`);
  }

  if (opts.export) s.export = await exportPortraits(cfg, deps.admin!, chosen, { dryRun: opts.dryRun, includeFlagged: opts.includeFlagged, log });
  await writePortraitReport(cfg.dataDir, s, new Date(now()));
  return s;
}

async function claudePick(
  cfg: Pick<Config, "dataDir" | "model">,
  t: EnrichmentTarget,
  overlay: PortraitOverlay,
  client: ClaudeClient,
  budget: string,
  s: PortraitSummary,
  log: (m: string) => void,
): Promise<PortraitOverlay> {
  let r: Awaited<ReturnType<typeof pickPortrait>>;
  try {
    r = await pickPortrait(t, overlay.undecided, cfg, client);
  } catch (e) {
    if (classifyError(e) !== "rejected") throw e;
    r = { photo: null, usage: [], reason: e instanceof Error ? e.message : String(e) };
  }
  s.picks++;
  const usd = usageCost(r.usage);
  s.pickUsd += usd;
  await recordSpend(cfg.dataDir, [{ at: new Date().toISOString(), budget, artistId: t.id, discipline: primaryDiscipline(t), kind: "portrait", usd }]);
  const next: PortraitOverlay = { ...overlay, claude: { usage: r.usage, choice: r.photo?.id ?? null, reason: r.reason } };
  const image = r.photo ? toImage(r.photo, t.name) : null;
  if (image) {
    s.picked++;
    next.portrait = { source: "CLAUDE", url: image.url };
    next.images = [image, ...overlay.images.filter((i) => i.url !== image.url)];
    next.steps = [...overlay.steps, { step: "Claude (--claude-pick)", result: image.url }];
  } else next.steps = [...overlay.steps, { step: "Claude (--claude-pick)", result: `немає: ${r.reason}` }];
  log(`  Claude: ${image ? `обрав ${r.photo!.id}` : `не обрав (${r.reason})`}`);
  return next;
}

/**
 * Sends the found portraits and works: each artist's profile with the overlay merged in (only images and works added),
 * or the overlay alone when there is no profile to show. Never replaces a server profile this data dir does not know
 * (its hash is neither ours nor the last one we sent), nor a profile taken off the site (`remove`).
 */
export async function exportPortraits(
  cfg: Pick<Config, "dataDir">,
  client: AdminClient,
  targets: EnrichmentTarget[],
  opts: { dryRun?: boolean; includeFlagged?: boolean; log?: (m: string) => void } = {},
): Promise<PortraitExportSummary> {
  const log = opts.log ?? (() => {});
  const s: PortraitExportSummary = { exported: 0, wouldExport: 0, unchanged: 0, failed: 0, unknownOnServer: 0, removed: 0, unhide: [], unauthorized: false };
  const stamps = new Map<string, { contentHash: string; updatedAt: string }>();
  try {
    for (const t of targets) {
      const overlay = await readOverlay(cfg.dataDir, t.id);
      if (!hasContent(overlay)) continue;
      const state = await readState(t.id, cfg.dataDir);
      // taken off the site by `remove`, or by someone outside the scraper: the portrait mode does not bring it back
      if (state?.export?.status === "removed" || removedOnServer(t, state)) {
        s.removed++;
        continue;
      }
      const server = t.enrichment?.contentHash ?? null;
      const sentByUs = !!state?.export && state.export.contentHash === server;
      // a flagged profile the owner already put on the site (export --include-flagged) stays a full one
      const publicFull = sentByUs && state!.export!.kind !== "portrait" && state!.export!.status === "done";
      const decided = await exportInput(cfg.dataDir, t.id, state, { includeFlagged: opts.includeFlagged || publicFull, allowPortraitOnly: true });
      if (!decided) continue;
      const outHash = decided.kind === "full" ? (await readOutHash(cfg.dataDir, t.id)) : null;
      if (server !== null && !sentByUs && server !== outHash) {
        s.unknownOnServer++;
        log(`${t.name}: на сайті профіль, якого ця тека даних не знає — не замінюю (запустіть portraits з тією самою SCRAPER_DATA_DIR, що й основний скрейп).`);
        continue;
      }
      if (decided.kind === "portrait" && server !== null && state?.export?.kind !== "portrait") {
        s.unknownOnServer++;
        log(`${t.name}: на сайті повний профіль, а локальної копії немає — портрет додасть лише повний скрейп.`);
        continue;
      }
      const { input, kind } = decided;
      const added = [overlay!.images.length ? "портрет/фото" : "", overlay!.works.length ? "роботи" : ""].filter(Boolean).join(", ");
      if (input.contentHash === server) {
        s.unchanged++;
        if (t.status === "HIDDEN") s.unhide.push({ id: t.id, slug: t.slug, added });
        continue;
      }
      const problems = validateEnrichmentInput(input);
      if (problems) {
        s.failed++;
        log(`${t.name}: не пройшов перевірку (${problems.map((p) => `${p.field}: ${p.message}`).join("; ")})`);
        continue;
      }
      if (opts.dryRun) {
        s.wouldExport++;
        log(`${t.name}: було б надіслано (${kind === "full" ? "профіль + " : ""}${added})`);
        continue;
      }
      try {
        const r = await client.putEnrichment(t.id, input);
        s.exported++;
        stamps.set(t.id, { contentHash: input.contentHash, updatedAt: r.updatedAt });
        const st = state ?? emptyState(t.id, t.slug);
        st.export = { at: new Date().toISOString(), contentHash: input.contentHash, status: "done", kind, errors: [], result: { storedImages: r.storedImages, linkedImages: r.linkedImages, skippedImages: r.skippedImages } };
        await writeState(st, cfg.dataDir);
        if (t.status === "HIDDEN") s.unhide.push({ id: t.id, slug: t.slug, added });
        log(`${t.name}: надіслано (${added})`);
      } catch (e) {
        if (!(e instanceof AdminApiError)) throw e;
        if (e.status === 401) {
          s.unauthorized = true;
          log(e.message);
          break;
        }
        s.failed++;
        log(`${t.name}: ${e.message}`);
      }
    }
  } finally {
    await updateTargets(cfg.dataDir, stamps).catch(() => {});
    await updateHiddenTargets(cfg.dataDir, stamps).catch(() => {});
  }
  return s;
}

async function readOutHash(dataDir: string, id: string): Promise<string | null> {
  return (await readOut(dataDir, id))?.contentHash ?? null;
}

/** Like `updateTargets`, for `targets-hidden.json`. */
async function updateHiddenTargets(dataDir: string, stamps: Map<string, { contentHash: string; updatedAt: string }>): Promise<void> {
  if (stamps.size === 0) return;
  let hidden: EnrichmentTarget[];
  try {
    hidden = JSON.parse(await readFile(hiddenTargetsPath(dataDir), "utf8")) as EnrichmentTarget[];
  } catch {
    return;
  }
  await writeJsonAtomic(hiddenTargetsPath(dataDir), hidden.map((t) => (stamps.has(t.id) ? { ...t, enrichment: stamps.get(t.id)! } : t)));
}

/** `out/portraits.md` (what was found, by source) and `out/portraits-unhide.txt` (hidden artists to publish again). */
async function writePortraitReport(dataDir: string, s: PortraitSummary, at: Date): Promise<void> {
  await mkdir(join(dataDir, "out"), { recursive: true });
  const lines = [
    `# Портрети й роботи (D-143)`,
    ``,
    `Складено: ${at.toISOString()}`,
    ``,
    `- Митців: ${s.selected}; знайдено портрет: ${s.withPortrait}; з роботами: ${s.withWorks}; нічого: ${s.nothing}`,
    `- За джерелом: ${Object.entries(s.bySource).map(([k, v]) => `${k} ${v}`).join(", ") || "—"}`,
    `- Claude (--claude-pick): запитів ${s.picks}, обрано ${s.picked}, $${s.pickUsd.toFixed(2)}`,
    ...(s.export ? [`- Експорт: надіслано ${s.export.exported}, без змін ${s.export.unchanged}, помилок ${s.export.failed}, невідомий профіль на сайті ${s.export.unknownOnServer}`] : []),
    ``,
    `## Приховані митці з портретом або роботами на сайті (${s.export?.unhide.length ?? 0})`,
    ``,
    ...(s.export?.unhide.length ? s.export.unhide.map((u) => `- ${u.slug} (${u.id}): ${u.added}`) : ["Немає (або експорт ще не запускали: portraits --export)."]),
    ``,
  ];
  await writeFile(join(dataDir, "out", "portraits.md"), lines.join("\n"), "utf8");
  if (s.export) await writeFile(join(dataDir, "out", "portraits-unhide.txt"), s.export.unhide.map((u) => u.id).join("\n") + (s.export.unhide.length ? "\n" : ""), "utf8");
}
