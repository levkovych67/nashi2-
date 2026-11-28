import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { writeJsonAtomic } from "../store/files.ts";
import { emptyState, readState, writeState } from "../store/state.ts";
import type { CallUsage, Mode } from "./cost.ts";
import { PROMPT_VERSION } from "./prompt.ts";
import type { ProfileDraft } from "./schema.ts";

/** `drafts/<id>.json`: Claude's validated draft and what it was made from. */
export interface DraftFile {
  artistId: string;
  createdAt: string;
  /** The model that answered (for `aiModel`); may differ from `CLAUDE_MODEL` after a fallback. */
  model: string;
  promptVersion: string;
  bundleHash: string;
  mode: Mode;
  draft: ProfileDraft;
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
  draft?: ProfileDraft;
  /** The model that answered the successful call. */
  servedBy?: string;
  /** What went wrong on the way, e.g. `batch: ERRORED (…); direct: REFUSED (…)`. */
  error?: string;
  bundleHash: string;
  /** `CLAUDE_MODEL` at request time: the selection rule compares against it. */
  requestedModel: string;
  mode: Mode;
  batchId?: string;
  usage: CallUsage[];
  at: string;
}

/**
 * Writes the draft (only on success) and the artist's `synthesize` state. A failure keeps no draft and asks for review;
 * an older draft file, if any, is left as it was.
 */
export async function recordOutcome(dataDir: string, o: Outcome): Promise<void> {
  const ok = o.status === "OK" && o.draft;
  if (ok) {
    const file: DraftFile = { artistId: o.artist.id, createdAt: o.at, model: o.servedBy ?? o.requestedModel, promptVersion: PROMPT_VERSION, bundleHash: o.bundleHash, mode: o.mode, draft: o.draft! };
    await writeJsonAtomic(draftPath(dataDir, o.artist.id), file);
  }
  const state = (await readState(o.artist.id, dataDir)) ?? emptyState(o.artist.id, o.artist.slug);
  state.synthesize = {
    at: o.at,
    bundleHash: o.bundleHash,
    promptVersion: PROMPT_VERSION,
    model: o.requestedModel,
    ...(o.batchId ? { batchId: o.batchId } : {}),
    status: ok ? "done" : o.status,
    usage: o.usage,
    ...(ok ? { servedBy: o.servedBy ?? o.requestedModel, needsReview: o.draft!.needsReview } : { needsReview: o.status !== "CANCELED" }),
    ...(o.error ? { error: o.error } : {}),
  };
  await writeState(state, dataDir);
}
