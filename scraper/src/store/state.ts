import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Discipline } from "../backend/types.ts";
import type { CallUsage, TokenEstimate } from "../claude/cost.ts";
import { getConfig } from "../config.ts";
import { writeJsonAtomic } from "./files.ts";

export interface ArtistState {
  id: string;
  slug: string;
  /** `disciplines`: the artist's disciplines when collected (absent in older states: a musician). */
  collect?: { at: string; bundleHash: string; errors: string[]; disciplines?: Discipline[] };
  /** The last web research (`collect --research`); its document is in `research/<id>.json`. */
  research?: { at: string; status: string; facts: number; usage: CallUsage[]; error?: string };
  synthesize?: {
    at: string;
    /** Hash of the bundle Claude was given. */
    bundleHash: string;
    promptVersion: string;
    /** The requested model (`SCRAPER_CLAUDE_MODEL`); `servedBy` is the one that answered. */
    model: string;
    batchId?: string;
    /** `PENDING` (in a batch), `done` (draft written), or the failure: REFUSED, TRUNCATED, INVALID, ERRORED, EXPIRED, CANCELED, MISSING. */
    status: string;
    usage?: CallUsage[];
    servedBy?: string;
    needsReview?: boolean;
    error?: string;
    /** What the request was expected to use (set while it waits in a batch). */
    estimate?: TokenEstimate;
    /** A successful single call: its estimate and real tokens, to calibrate later estimates (`observedCalibration`). */
    measured?: { estimate: TokenEstimate; used: TokenEstimate };
  };
  /** The profile `assemble` last wrote to `out/<id>.json`, and what it was made from. */
  assemble?: { at: string; bundleHash: string; promptVersion: string; contentHash: string; dropped: { kind: string; reason: string }[] };
  export?: {
    at: string;
    contentHash: string;
    /** `done`, `failed`, or `removed` (taken off the site: not exported again unless named with `--ids`). */
    status: string;
    /** With `removed`: `remove` (the command) or `server` (removed outside the scraper, e.g. `DELETE` from infra/DEPLOY.md §5a). */
    reason?: "remove" | "server";
    /** What was sent: the profile (with any portrait overlay merged in) or, from the portrait mode, the overlay alone. Absent: `full`. */
    kind?: "full" | "portrait";
    errors: string[];
    /** The server's per-field complaints of a 400. */
    fieldErrors?: { field: string; message: string }[];
    /** Set when the profile with this hash was rejected (400 or our own validation): it is not sent again until it changes. */
    rejectedHash?: string;
    /** What the server said about the photos; kept across a later failure so a DOWNLOAD_FAILED still triggers a re-send. */
    result?: { storedImages: number; linkedImages: number; skippedImages: { url: string; reason: string }[] };
  };
}

export function emptyState(id: string, slug: string): ArtistState {
  return { id, slug };
}

function stateDir(dataDir: string): string {
  return join(dataDir, "state");
}

export async function readState(id: string, dataDir: string = getConfig().dataDir): Promise<ArtistState | null> {
  try {
    return JSON.parse(await readFile(join(stateDir(dataDir), `${id}.json`), "utf8")) as ArtistState;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}

export async function writeState(state: ArtistState, dataDir: string = getConfig().dataDir): Promise<void> {
  await writeJsonAtomic(join(stateDir(dataDir), `${state.id}.json`), state);
}

/** Every artist's state, by id. */
export async function readAllStates(dataDir: string): Promise<ArtistState[]> {
  let files: string[];
  try {
    files = await readdir(stateDir(dataDir));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw e;
  }
  const states: ArtistState[] = [];
  for (const f of files.filter((n) => n.endsWith(".json")).sort()) {
    const s = await readState(f.slice(0, -5), dataDir);
    if (s) states.push(s);
  }
  return states;
}

export interface StateCounts {
  total: number;
  collected: number;
  synthesized: number;
  exported: number;
  failed: number;
}

export async function countStates(dataDir: string = getConfig().dataDir): Promise<StateCounts> {
  const counts: StateCounts = { total: 0, collected: 0, synthesized: 0, exported: 0, failed: 0 };
  let files: string[];
  try {
    files = await readdir(stateDir(dataDir));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return counts;
    throw e;
  }
  for (const f of files.filter((n) => n.endsWith(".json"))) {
    const state = JSON.parse(await readFile(join(stateDir(dataDir), f), "utf8")) as ArtistState;
    counts.total++;
    if (state.collect) counts.collected++;
    if (state.synthesize?.status === "done") counts.synthesized++;
    if (state.export?.status === "done") counts.exported++;
    if (state.export?.status === "failed") counts.failed++;
  }
  return counts;
}
