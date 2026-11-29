import { runAssemble, type AssembleSummary } from "./assemble/assemble.ts";
import type { EnrichmentTarget } from "./backend/types.ts";
import type { ClaudeClient } from "./claude/client.ts";
import type { Mode } from "./claude/cost.ts";
import { runSynthesize, type SynthesizeConfig, type SynthesizeSummary } from "./claude/synthesize.ts";
import { runCollect, type CollectSummary } from "./collect/collect.ts";
import { exportProfiles, markRemoved, readTargets, removedOnServer, removedOnServerMessage, type AdminClient, type ExportSummary } from "./export/export.ts";
import type { SourceOptions } from "./sources/fetch.ts";
import { readState } from "./store/state.ts";
import { runSync, STALE_DAYS, type SyncSummary } from "./sync.ts";

const DAY_MS = 86_400_000;

export interface RunOptions {
  limit?: number | null;
  /** Only artists without an enrichment. */
  newOnly?: boolean;
  /** Artists whose enrichment is older than this are collected again. */
  staleDays?: number;
  mode: Mode;
  yes?: boolean;
  includeFlagged?: boolean;
  /** Web research by Claude during collect, for artists with little text. */
  research?: boolean;
  log?: (message: string) => void;
}

export interface RunDeps {
  admin: AdminClient;
  claude: () => ClaudeClient | Promise<ClaudeClient>;
  /** Overrides for the source adapters (tests: fake `fetch`, no sleeping). */
  source?: Omit<SourceOptions, "dataDir">;
  sleep?: (ms: number) => Promise<void>;
}

export interface RunSummary {
  sync: SyncSummary;
  collect: CollectSummary;
  synthesize: SynthesizeSummary;
  assemble: AssembleSummary;
  export: ExportSummary;
}

/**
 * `run`: sync, collect for new and stale artists, synthesize whatever changed (batch mode submits and collects what is
 * ready; the rest is picked up by a later run), assemble, export what differs from the server. Each stage skips work whose
 * input did not change, so a second run right after the first does nothing. The caller holds the data-dir lock.
 */
export async function runPipeline(cfg: SynthesizeConfig, deps: RunDeps, opts: RunOptions): Promise<RunSummary> {
  const log = opts.log ?? (() => {});
  const now = deps.source?.now ?? Date.now;
  const staleDays = opts.staleDays ?? STALE_DAYS;

  log("1/5 Список митців…");
  const sync = await runSync(deps.admin, cfg.dataDir, now());
  const targets = await readTargets(cfg.dataDir);
  // a profile off the site (by `remove`, or removed outside the scraper) is not new: not collected, synthesized or sent again
  const removed = new Set<string>();
  for (const t of targets) {
    if (t.enrichment) continue;
    const state = await readState(t.id, cfg.dataDir);
    if (state?.export?.status === "removed") removed.add(t.id);
    else if (removedOnServer(t, state)) {
      removed.add(t.id);
      log(removedOnServerMessage(t));
      await markRemoved(cfg.dataDir, t, "server");
    }
  }
  const isNew = (t: EnrichmentTarget) => !t.enrichment && !removed.has(t.id);
  const isStale = (t: EnrichmentTarget) => !!t.enrichment && now() - Date.parse(t.enrichment.updatedAt) > staleDays * DAY_MS;
  const wanted = targets.filter((t) => isNew(t) || (!opts.newOnly && isStale(t))).map((t) => t.id);
  log(`Митців: ${sync.total}; до обробки: ${wanted.length}${opts.newOnly ? " (лише нові)" : ""}${removed.size ? `; прибраних із сайту (пропущено): ${removed.size}` : ""}.`);

  log("2/5 Збір матеріалів…");
  const research = opts.research ? { cfg, client: deps.claude, yes: opts.yes } : null;
  const collect = await runCollect(targets, { ...deps.source, dataDir: cfg.dataDir, targets, limit: opts.limit, ids: wanted, research, log });

  log("3/5 Складання біографій Claude…");
  const newIds = targets.filter(isNew).map((t) => t.id);
  const synthesize = await runSynthesize(cfg, { mode: opts.mode, limit: opts.limit, ids: opts.newOnly ? newIds : null, yes: opts.yes, log }, { client: deps.claude, sleep: deps.sleep });

  log("4/5 Складання профілів…");
  const assemble = await runAssemble(cfg);

  log("5/5 Експорт на сервер…");
  const exported = await exportProfiles(cfg, deps.admin, { includeFlagged: opts.includeFlagged, log });
  return { sync, collect, synthesize, assemble, export: exported };
}
