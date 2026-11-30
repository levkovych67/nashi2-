import type { MessageBatch } from "@anthropic-ai/sdk/resources/messages/batches";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Effort } from "../config.ts";
import type { Profile } from "../disciplines.ts";
import { writeJsonAtomic } from "../store/files.ts";
import type { TokenEstimate } from "./cost.ts";

/**
 * One line of `batches.json`. `submitting` (with `batchId: null`) is written before `batches.create`, so a reply lost to
 * a crash or the network is found again by `reconcileSubmitting` instead of paying for a second batch. `lost` is a
 * batch the API no longer knows (404); its artists are selected again.
 */
export interface BatchRecord {
  batchId: string | null;
  createdAt: string;
  artistIds: string[];
  /** Hash of each bundle as it was sent. */
  bundleHashes: Record<string, string>;
  model: string;
  /** Effort the requests were sent with (missing in records written before this field). */
  effort?: Effort;
  promptVersion: string;
  /** `arts` for a batch of the arts profile (its own prompt and schema); absent — the musicians' profile. */
  profile?: "arts";
  /** The spend budget the batch is charged to (D-149); absent in older records: `all`. */
  budget?: string;
  /** The estimate of the whole batch when it was submitted: counted against the budget's cap until it is collected. */
  estimateUsd?: number;
  /** Each artist's expected tokens, kept in its state to calibrate later estimates against what was really used. */
  estimates?: Record<string, TokenEstimate>;
  status: "submitting" | MessageBatch["processing_status"] | "collected" | "lost";
}

/** The profile of a batch's requests: each batch holds one profile only. */
export function recordProfile(r: Pick<BatchRecord, "profile">): Profile {
  return r.profile === "arts" ? "arts" : "music";
}

export function batchesPath(dataDir: string): string {
  return join(dataDir, "batches.json");
}

export async function readBatches(dataDir: string): Promise<BatchRecord[]> {
  try {
    return JSON.parse(await readFile(batchesPath(dataDir), "utf8")) as BatchRecord[];
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw e;
  }
}

export async function writeBatches(dataDir: string, records: BatchRecord[]): Promise<void> {
  await writeJsonAtomic(batchesPath(dataDir), records);
}

/** Not collected and not lost: its artists must not be submitted again. */
export function isOpen(r: BatchRecord): boolean {
  return r.status !== "collected" && r.status !== "lost";
}
