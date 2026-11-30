import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { exportInput } from "../portraits/overlay.ts";
import { validateEnrichmentInput } from "../assemble/schema.ts";
import { AdminApiError, type NashiAdminClient } from "../backend/client.ts";
import type { EnrichmentInput, EnrichmentTarget } from "../backend/types.ts";
import { inDisciplines, type Discipline } from "../disciplines.ts";
import { targetsPath } from "../sync.ts";
import { writeJsonAtomic } from "../store/files.ts";
import { emptyState, readState, writeState, type ArtistState } from "../store/state.ts";

export type AdminClient = Pick<NashiAdminClient, "putEnrichment" | "deleteEnrichment" | "listTargets">;

export interface ExportOptions {
  /** Also export profiles Claude marked `needsReview`. */
  includeFlagged?: boolean;
  /** Decide and report, send nothing, change nothing. */
  dryRun?: boolean;
  /** At most this many PUTs. */
  limit?: number | null;
  /** Artist ids or slugs. A profile taken off the site (by `remove` or outside the scraper) is exported again only when named here. */
  ids?: string[] | null;
  /** Only artists whose primary discipline is one of these. */
  disciplines?: Discipline[] | null;
  log?: (message: string) => void;
}

export interface ExportSummary {
  exported: number;
  /** Hash equals the server's. */
  unchanged: number;
  /** Held back: `needsReview` without `--include-flagged`. */
  flagged: number;
  /** Not sent (invalid or rejected) or failed. */
  failed: number;
  /** Rejected before with this very content: not sent again until it changes or is named with `--ids`. */
  rejected: number;
  /** Taken off the site by `remove`, or outside the scraper (sent before, server stamp now null). */
  removed: number;
  /** Has an out file but is not in `targets.json` (hidden or gone). */
  notInTargets: number;
  /** With `--dry-run`: how many would be sent. */
  wouldExport: number;
  storedImages: number;
  linkedImages: number;
  skippedImages: number;
  /** The token was rejected: the export stopped. */
  unauthorized: boolean;
  /** The server kept failing: the export stopped. */
  serverDown: boolean;
  notFound: string[];
}

/** After this many failures in a row that are not the artist's fault (network, 5xx) the export stops. */
export const MAX_CONSECUTIVE_INFRA_FAILURES = 3;

export async function readTargets(dataDir: string): Promise<EnrichmentTarget[]> {
  try {
    return JSON.parse(await readFile(targetsPath(dataDir), "utf8")) as EnrichmentTarget[];
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") throw new Error("Немає targets.json: спочатку виконайте `sync`");
    throw e;
  }
}

/** Ids that have an `out/<id>.json`, sorted. */
export async function outIds(dataDir: string): Promise<string[]> {
  try {
    return (await readdir(join(dataDir, "out"))).filter((f) => f.endsWith(".json") && f !== "report.json").map((f) => f.slice(0, -5)).sort();
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw e;
  }
}

/**
 * True when the scraper put this artist's profile on the site (last export `done`, or a photo result kept from an
 * earlier successful PUT) but the server stamp in `targets.json` is now null: someone removed it outside the scraper
 * (`DELETE` from infra/DEPLOY.md §5a). Such a profile is treated like one taken off by `remove`.
 */
export function removedOnServer(target: EnrichmentTarget, state: ArtistState | null): boolean {
  const e = state?.export;
  return !target.enrichment && !!e && e.status !== "removed" && (e.status === "done" || !!e.result);
}

/** Notes in the state that the profile is off the site, so no later run sends it again unless named with `--ids`. */
export async function markRemoved(dataDir: string, target: EnrichmentTarget, reason: "remove" | "server"): Promise<void> {
  const state = (await readState(target.id, dataDir)) ?? emptyState(target.id, target.slug);
  state.export = { at: new Date().toISOString(), contentHash: "", status: "removed", reason, errors: [] };
  await writeState(state, dataDir);
}

export const removedOnServerMessage = (t: EnrichmentTarget) =>
  `${t.name}: збагачення прибрано з сайту не скрейпером — більше не надсилаю (повернути: export --ids ${t.slug}).`;

/** True when the server dropped photos it was asked to store because the download failed: worth sending again. */
function hasFailedDownloads(state: ArtistState | null): boolean {
  return !!state?.export?.result?.skippedImages.some((s) => s.reason === "DOWNLOAD_FAILED");
}

/**
 * The `export` stage: PUTs `out/<id>.json` for every artist whose profile differs from the server's (`targets.json`),
 * one after another (a PUT downloads photos and can take minutes). Validated against the contract first: an invalid
 * profile is never sent. 400 and 404 are recorded in the state and the export goes on; 401 stops it.
 */
export async function exportProfiles(cfg: { dataDir: string }, client: AdminClient, opts: ExportOptions = {}): Promise<ExportSummary> {
  const log = opts.log ?? (() => {});
  const dataDir = cfg.dataDir;
  const s: ExportSummary = { exported: 0, unchanged: 0, flagged: 0, failed: 0, rejected: 0, removed: 0, notInTargets: 0, wouldExport: 0, storedImages: 0, linkedImages: 0, skippedImages: 0, unauthorized: false, serverDown: false, notFound: [] };
  const targets = await readTargets(dataDir);
  const byId = new Map(targets.map((t) => [t.id, t]));
  const wanted = opts.ids ? new Set(opts.ids) : null;
  const all = await outIds(dataDir);
  if (wanted) s.notFound = opts.ids!.filter((x) => !all.some((id) => id === x || byId.get(id)?.slug === x));
  const stamps = new Map<string, { contentHash: string; updatedAt: string } | null>();
  let infraFailures = 0;
  let sent = 0;

  try {
    for (const id of all) {
      const target = byId.get(id);
      const state = await readState(id, dataDir);
      const slug = target?.slug ?? state?.slug ?? "";
      const named = !!wanted && (wanted.has(id) || (slug !== "" && wanted.has(slug)));
      if (wanted && !named) continue;
      if (!target) {
        s.notInTargets++;
        continue;
      }
      if (!inDisciplines(target, opts.disciplines)) continue;
      if (state?.export?.status === "removed" && !named) {
        s.removed++;
        continue;
      }
      if (removedOnServer(target, state) && !named) {
        s.removed++;
        log(removedOnServerMessage(target));
        if (!opts.dryRun) await markRemoved(dataDir, target, "server");
        continue;
      }
      if (state?.synthesize?.needsReview && !opts.includeFlagged) {
        s.flagged++;
        continue;
      }
      // the profile with the portrait overlay (D-143) merged in: a later export never drops what the portrait mode added
      const input = (await exportInput(dataDir, id, state, { includeFlagged: true }))?.input;
      if (!input) continue;
      if (state?.export?.status === "failed" && state.export.rejectedHash === input.contentHash && !named) {
        s.rejected++;
        continue;
      }
      if (target.enrichment?.contentHash === input.contentHash && !hasFailedDownloads(state)) {
        s.unchanged++;
        continue;
      }
      if (opts.limit && sent >= opts.limit) continue;
      sent++;
      const problems = validateEnrichmentInput(input);
      if (problems) {
        s.failed++;
        log(`${target.name}: профіль не пройшов перевірку, не надіслано (${problems.map((p) => `${p.field}: ${p.message}`).join("; ")})`);
        if (!opts.dryRun) await record(dataDir, id, slug, input, "failed", { errors: problems.map((p) => `${p.field}: ${p.message}`), fieldErrors: problems, rejected: true });
        continue;
      }
      if (opts.dryRun) {
        s.wouldExport++;
        log(`${target.name}: було б надіслано`);
        continue;
      }
      log(`[${sent}] ${target.name}: надсилаю…`);
      try {
        const r = await client.putEnrichment(id, input);
        infraFailures = 0;
        s.exported++;
        s.storedImages += r.storedImages;
        s.linkedImages += r.linkedImages;
        s.skippedImages += r.skippedImages.length;
        await record(dataDir, id, slug, input, "done", { errors: [], result: { storedImages: r.storedImages, linkedImages: r.linkedImages, skippedImages: r.skippedImages } });
        stamps.set(id, { contentHash: input.contentHash, updatedAt: r.updatedAt });
        if (r.skippedImages.length > 0) log(`  фото пропущено: ${r.skippedImages.map((x) => x.reason).join(", ")}`);
      } catch (e) {
        if (!(e instanceof AdminApiError)) throw e;
        if (e.status === 401) {
          s.unauthorized = true;
          log(e.message);
          break;
        }
        s.failed++;
        log(`${target.name}: ${e.message}`);
        // too large is decided here, before any request: the profile's fault, not the server's, and it fails the same way until it changes
        const tooLarge = e.code === "BODY_TOO_LARGE";
        await record(dataDir, id, slug, input, "failed", { errors: [e.message], ...(e.status === 400 || tooLarge ? { fieldErrors: e.fieldErrors, rejected: true } : {}) });
        if (tooLarge) continue;
        if (e.status === 400 || e.status === 404) infraFailures = 0;
        else if (++infraFailures >= MAX_CONSECUTIVE_INFRA_FAILURES) {
          s.serverDown = true;
          log("Сервер не відповідає: зупиняю експорт. Решта буде надіслана наступним запуском.");
          break;
        }
      }
    }
  } finally {
    // must not mask the error that got us here
    await updateTargets(dataDir, stamps).catch((e: unknown) => log(`Не вдалося оновити targets.json: ${e instanceof Error ? e.message : String(e)}`));
  }
  return s;
}

async function record(
  dataDir: string,
  id: string,
  slug: string,
  input: EnrichmentInput,
  status: "done" | "failed",
  extra: { rejected?: boolean; errors: string[]; fieldErrors?: { field: string; message: string }[]; result?: NonNullable<ArtistState["export"]>["result"] },
): Promise<void> {
  const state = (await readState(id, dataDir)) ?? emptyState(id, slug);
  const result = extra.result ?? state.export?.result;
  state.export = { at: new Date().toISOString(), contentHash: input.contentHash, status, errors: extra.errors, ...(extra.fieldErrors?.length ? { fieldErrors: extra.fieldErrors } : {}), ...(extra.rejected ? { rejectedHash: input.contentHash } : {}), ...(result ? { result } : {}) };
  await writeState(state, dataDir);
}

/** Keeps `targets.json` in step with what was just sent or removed, so the next run does not send it again before a new `sync`. */
export async function updateTargets(dataDir: string, stamps: Map<string, { contentHash: string; updatedAt: string } | null>): Promise<void> {
  if (stamps.size === 0) return;
  const targets = await readTargets(dataDir);
  await writeJsonAtomic(
    targetsPath(dataDir),
    targets.map((t) => (stamps.has(t.id) ? { ...t, enrichment: stamps.get(t.id) } : t)),
  );
}

export interface RemoveSummary {
  removed: string[];
  /** Not on the server (404) — state is cleaned all the same. */
  notOnServer: string[];
  unknown: string[];
  unauthorized: boolean;
}

/** `remove`: deletes the enrichment on the server and marks the artist so no later run sends it again. */
export async function removeProfiles(cfg: { dataDir: string }, client: AdminClient, ids: string[], log: (m: string) => void = () => {}): Promise<RemoveSummary> {
  const dataDir = cfg.dataDir;
  const targets = await readTargets(dataDir);
  const out: RemoveSummary = { removed: [], notOnServer: [], unknown: [], unauthorized: false };
  const stamps = new Map<string, null>();
  try {
    for (const wanted of ids) {
      const t = targets.find((x) => x.id === wanted || x.slug === wanted);
      if (!t) {
        out.unknown.push(wanted);
        continue;
      }
      try {
        await client.deleteEnrichment(t.id);
        out.removed.push(t.id);
      } catch (e) {
        if (e instanceof AdminApiError && e.status === 404) out.notOnServer.push(t.id);
        else if (e instanceof AdminApiError && e.status === 401) {
          out.unauthorized = true;
          log(e.message);
          break;
        } else throw e;
      }
      await markRemoved(dataDir, t, "remove");
      stamps.set(t.id, null);
      log(`${t.name}: збагачення прибрано`);
    }
  } finally {
    await updateTargets(dataDir, stamps).catch((e: unknown) => log(`Не вдалося оновити targets.json: ${e instanceof Error ? e.message : String(e)}`));
  }
  return out;
}
