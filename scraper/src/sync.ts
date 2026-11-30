import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { NashiAdminClient } from "./backend/client.ts";
import type { Discipline, EnrichmentTarget } from "./backend/types.ts";
import { countByDiscipline } from "./disciplines.ts";
import { writeJsonAtomic } from "./store/files.ts";

const DAY_MS = 86_400_000;
export const STALE_DAYS = 90;

export interface SyncSummary {
  total: number;
  withoutEnrichment: number;
  stale: number;
  /** Hidden artists, kept apart in `targets-hidden.json` (only the portrait mode, D-143, works on them). */
  hidden: number;
  /** Published artists by primary discipline (an artist without `disciplines` is a musician). */
  byDiscipline: Record<Discipline, number>;
}

export function targetsPath(dataDir: string): string {
  return join(dataDir, "targets.json");
}

/** Hidden artists from the last `sync`. The stages work on `targets.json` only; the portrait mode reads both. */
export function hiddenTargetsPath(dataDir: string): string {
  return join(dataDir, "targets-hidden.json");
}

export function summarize(targets: EnrichmentTarget[], now: number, hidden = 0): SyncSummary {
  let withoutEnrichment = 0;
  let stale = 0;
  for (const t of targets) {
    if (!t.enrichment) withoutEnrichment++;
    else if (now - Date.parse(t.enrichment.updatedAt) > STALE_DAYS * DAY_MS) stale++;
  }
  return { total: targets.length, withoutEnrichment, stale, hidden, byDiscipline: countByDiscipline(targets) };
}

/** Fetches all targets and stores the published ones in targets.json, the hidden ones in targets-hidden.json. */
export async function runSync(client: Pick<NashiAdminClient, "listTargets">, dataDir: string, now: number = Date.now()): Promise<SyncSummary> {
  const all = await client.listTargets();
  const targets = all.filter((t) => t.status !== "HIDDEN");
  const hidden = all.filter((t) => t.status === "HIDDEN");
  await writeJsonAtomic(targetsPath(dataDir), targets);
  await writeJsonAtomic(hiddenTargetsPath(dataDir), hidden);
  return summarize(targets, now, hidden.length);
}

/** The hidden artists of the last `sync`; none when it has not written the file yet (a sync older than this field). */
export async function readHiddenTargets(dataDir: string): Promise<EnrichmentTarget[]> {
  try {
    return JSON.parse(await readFile(hiddenTargetsPath(dataDir), "utf8")) as EnrichmentTarget[];
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw e;
  }
}
