import { appendFile, mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { Discipline } from "../backend/types.ts";
import { isOpen, readBatches } from "./batchRecords.ts";

/**
 * The spend ledger (D-149): every paid Claude call is appended to `spend.jsonl` in the data dir under a budget name
 * (`--budget`, by default the selection's disciplines, e.g. `painting`, or `all`). A hard cap (`--max-usd`) is checked
 * against what the budget has spent plus the estimates of its batches still in work, so an interrupted or repeated run
 * never goes past the approved sum.
 */

export interface SpendEntry {
  at: string;
  budget: string;
  artistId: string;
  discipline: Discipline;
  kind: "synthesize" | "research" | "portrait";
  usd: number;
}

/** Estimates gate the cap with this margin: a batch whose estimate is under the cap by less is not submitted. */
export const CAP_SAFETY = 1.2;

export function spendPath(dataDir: string): string {
  return join(dataDir, "spend.jsonl");
}

/** Appends entries with a non-zero cost. One line per entry, so a crash loses at most the line being written. */
export async function recordSpend(dataDir: string, entries: SpendEntry[]): Promise<void> {
  const lines = entries.filter((e) => e.usd > 0).map((e) => JSON.stringify(e));
  if (lines.length === 0) return;
  await mkdir(dirname(spendPath(dataDir)), { recursive: true });
  await appendFile(spendPath(dataDir), `${lines.join("\n")}\n`, "utf8");
}

export async function readSpend(dataDir: string): Promise<SpendEntry[]> {
  let text: string;
  try {
    text = await readFile(spendPath(dataDir), "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw e;
  }
  const out: SpendEntry[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      out.push(JSON.parse(line) as SpendEntry);
    } catch {
      // a line cut by a crash: skip it
    }
  }
  return out;
}

export interface BudgetStatus {
  budget: string;
  /** Recorded spend of the budget. */
  spentUsd: number;
  /** Estimates of the budget's batches not collected yet. */
  pendingUsd: number;
  capUsd: number | null;
  /** `cap − spent − pending`, `null` without a cap. */
  remainingUsd: number | null;
}

/** The budget's spend and its batches in work, against the cap. `exceptBatch` leaves one batch out of `pending` (it is being collected). */
export async function budgetStatus(dataDir: string, budget: string, capUsd: number | null | undefined, exceptBatch?: string | null): Promise<BudgetStatus> {
  const spentUsd = (await readSpend(dataDir)).filter((e) => e.budget === budget).reduce((n, e) => n + e.usd, 0);
  const pendingUsd = (await readBatches(dataDir))
    .filter((r) => isOpen(r) && (r.budget ?? "all") === budget && (exceptBatch === undefined || r.batchId !== exceptBatch))
    .reduce((n, r) => n + (r.estimateUsd ?? 0), 0);
  const cap = capUsd ?? null;
  return { budget, spentUsd, pendingUsd, capUsd: cap, remainingUsd: cap === null ? null : cap - spentUsd - pendingUsd };
}

const usd = (n: number) => `$${n.toFixed(2)}`;

/** `Бюджет «painting»: витрачено $12.30, у роботі ≈ $4.10, ліміт $300.00, лишилось ≈ $283.60`. */
export function describeBudget(s: BudgetStatus): string {
  const parts = [`витрачено ${usd(s.spentUsd)}`];
  if (s.pendingUsd > 0) parts.push(`у роботі (batch) ≈ ${usd(s.pendingUsd)}`);
  if (s.capUsd !== null) parts.push(`ліміт ${usd(s.capUsd)}`, `лишилось ≈ ${usd(Math.max(0, s.remainingUsd!))}`);
  return `Бюджет «${s.budget}»: ${parts.join(", ")}`;
}

/** Totals by budget and by discipline, for `report`. */
export function summarizeSpend(entries: SpendEntry[]): { byBudget: Record<string, number>; byDiscipline: Record<string, number>; byKind: Record<string, number> } {
  const byBudget: Record<string, number> = {};
  const byDiscipline: Record<string, number> = {};
  const byKind: Record<string, number> = {};
  for (const e of entries) {
    byBudget[e.budget] = (byBudget[e.budget] ?? 0) + e.usd;
    byDiscipline[e.discipline] = (byDiscipline[e.discipline] ?? 0) + e.usd;
    byKind[e.kind] = (byKind[e.kind] ?? 0) + e.usd;
  }
  return { byBudget, byDiscipline, byKind };
}

/** Thrown when a step would go past the cap: the caller stops cleanly (what is done stays done). */
export function capMessage(s: BudgetStatus, nextUsd: number): string {
  return `${describeBudget(s)}. Наступний крок ≈ ${usd(nextUsd)} (з запасом ×${CAP_SAFETY}) перевищив би ліміт --max-usd: зупиняюсь. Щоб продовжити, збільште ліміт після погодження бюджету.`;
}
