import { join } from "node:path";
import type { NashiAdminClient } from "./backend/client.ts";
import type { EnrichmentTarget } from "./backend/types.ts";
import { writeJsonAtomic } from "./store/files.ts";

const DAY_MS = 86_400_000;
export const STALE_DAYS = 90;

export interface SyncSummary {
  total: number;
  withoutEnrichment: number;
  stale: number;
}

export function targetsPath(dataDir: string): string {
  return join(dataDir, "targets.json");
}

export function summarize(targets: EnrichmentTarget[], now: number): SyncSummary {
  let withoutEnrichment = 0;
  let stale = 0;
  for (const t of targets) {
    if (!t.enrichment) withoutEnrichment++;
    else if (now - Date.parse(t.enrichment.updatedAt) > STALE_DAYS * DAY_MS) stale++;
  }
  return { total: targets.length, withoutEnrichment, stale };
}

/** Fetches all targets, drops HIDDEN ones and stores the rest in targets.json. */
export async function runSync(client: Pick<NashiAdminClient, "listTargets">, dataDir: string, now: number = Date.now()): Promise<SyncSummary> {
  const targets = (await client.listTargets()).filter((t) => t.status !== "HIDDEN");
  await writeJsonAtomic(targetsPath(dataDir), targets);
  return summarize(targets, now);
}
