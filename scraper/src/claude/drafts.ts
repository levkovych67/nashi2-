import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { writeJsonAtomic } from "../store/files.ts";
import type { Effort } from "../config.ts";
import { emptyState, readState, writeState } from "../store/state.ts";
import { usageCost, type CallUsage, type Mode, type TokenEstimate } from "./cost.ts";
import { stateDisciplines } from "./profiles.ts";
import type { AnyDraft } from "./schema.ts";
import { recordSpend } from "./spend.ts";

/** `drafts/<id>.json`: Claude's validated draft and what it was made from. */
export interface DraftFile {
  artistId: string;
  createdAt: string;
  /** The model that answered (for `aiModel`); may differ from `SCRAPER_CLAUDE_MODEL` after a fallback. */
  model: string;
  /** The prompt version the draft was made with. */
  promptVersion: string;
  /** Effort of the call that made the draft (`null` when unknown, e.g. a batch from before this field). */
  effort: Effort | null;
  bundleHash: string;
  mode: Mode;
  draft: AnyDraft;
}

export function draftPath(dataDir: string, id: string): string {
  return join(dataDir, "drafts", `${id}.json`);
}

export async function readDraft(dataDir: string, id: string): Promise<DraftFile | null> {
  try {
    return JSON.parse(await readFile(draftPath(dataDir, id), "utf8")) as DraftFile;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}

export interface Outcome {
  artist: { id: string; slug: string };
  /** `OK` or the final failure status. */
  status: string;
  draft?: AnyDraft;
  /** The model that answered the successful call. */
  servedBy?: string;
  /** What went wrong on the way, e.g. `batch: ERRORED (…); direct: REFUSED (…)`. */
  error?: string;
  bundleHash: string;
  /** The prompt version of the request that produced this outcome (a batch's, or the current one for direct calls). */
  promptVersion: string;
  /** The model the request was sent to (`SCRAPER_CLAUDE_MODEL` at that time): the selection rule compares against it. */
  requestedModel: string;
  effort: Effort | null;
  mode: Mode;
  batchId?: string;
  /** Usage of the calls made for this outcome; appended to the artist's history. */
  usage: CallUsage[];
  at: string;
  /** The spend budget the calls are charged to (D-149); `all` when not given. */
  budget?: string;
  /** What the request was expected to use; with the real usage of a single call it calibrates later estimates. */
  estimate?: TokenEstimate;
}

/**
 * Writes the draft (only on success) and the artist's `synthesize` state. A failure keeps no draft and asks for review;
 * an older draft file, if any, is left as it was. Usage is appended to the artist's history, never replaced.
 */
export async function recordOutcome(dataDir: string, o: Outcome): Promise<void> {
  const ok = o.status === "OK" && o.draft;
  if (ok) {
    const file: DraftFile = { artistId: o.artist.id, createdAt: o.at, model: o.servedBy ?? o.requestedModel, promptVersion: o.promptVersion, effort: o.effort, bundleHash: o.bundleHash, mode: o.mode, draft: o.draft! };
    await writeJsonAtomic(draftPath(dataDir, o.artist.id), file);
  }
  const state = (await readState(o.artist.id, dataDir)) ?? emptyState(o.artist.id, o.artist.slug);
  state.synthesize = {
    at: o.at,
    bundleHash: o.bundleHash,
    promptVersion: o.promptVersion,
    model: o.requestedModel,
    ...(o.batchId ? { batchId: o.batchId } : {}),
    status: ok ? "done" : o.status,
    usage: [...(state.synthesize?.usage ?? []), ...o.usage],
    ...(ok ? { servedBy: o.servedBy ?? o.requestedModel, needsReview: o.draft!.needsReview } : { needsReview: o.status !== "CANCELED" }),
    ...(o.error ? { error: o.error } : {}),
    ...(ok && o.estimate && o.usage.length === 1 ? { measured: { estimate: o.estimate, used: usedTokens(o.usage[0]!) } } : {}),
  };
  await writeState(state, dataDir);
  await recordSpend(dataDir, [{ at: o.at, budget: o.budget ?? "all", artistId: o.artist.id, discipline: stateDisciplines(state)[0]!, kind: "synthesize", usd: usageCost(o.usage) }]);
}

/** The tokens of one call in the estimate's terms (a cache write is input that was not read from the cache). */
export function usedTokens(u: CallUsage): TokenEstimate {
  return { input: u.inputTokens + u.cacheCreationInputTokens, cacheRead: u.cacheReadInputTokens, output: u.outputTokens };
}
