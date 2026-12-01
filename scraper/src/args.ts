/** Command-line parsing, kept apart from `cli.ts` so it can be tested without running the CLI. */

import { parseDisciplines, type Discipline } from "./disciplines.ts";

export const COMMANDS = ["sync", "collect", "synthesize", "assemble", "export", "run", "status", "report", "remove", "portraits", "manual-prepare", "manual-check", "manual-ingest"] as const;
export type Command = (typeof COMMANDS)[number];

export interface CliOptions {
  limit: number | null;
  ids: string[] | null;
  /** `--ids-file`: a file with one id or slug per line (or a JSON array); merged into `ids` by the CLI. */
  idsFile: string | null;
  force: boolean;
  dryRun: boolean;
  yes: boolean;
  mode: "batch" | "direct";
  wait: boolean;
  /** `run`: only artists without an enrichment. */
  newOnly: boolean;
  /** `run`: re-collect artists whose enrichment is older than this many days. */
  staleDays: number;
  /** `export` and `run`: also send profiles marked `needsReview`. */
  includeFlagged: boolean;
  /** `collect` and `run`: web research by Claude for artists with little text. */
  research: boolean;
  /** Only artists whose primary discipline is one of these (`--discipline painting,literature`). */
  disciplines: Discipline[] | null;
  /** Hard spend cap of the budget in USD (D-149): nothing paid goes past it. */
  maxUsd: number | null;
  /** The spend budget name (by default the selection's disciplines, or `all`). */
  budget: string | null;
  /** `report --estimate`: print the expected cost of a selection instead of writing the report. */
  estimate: boolean;
  /** `report --estimate`: everyone in the selection, as if nothing were synthesized yet. */
  all: boolean;
  /** `report --estimate --portraits`: estimate the portrait mode instead of synthesis. */
  portraits: boolean;
  /** `portraits`: let Claude pick among Commons files that depict nobody known (off by default). */
  claudePick: boolean;
  /** `portraits`: send the found portraits and works to the site. */
  export: boolean;
}

export const USAGE = `Використання: node src/cli.ts <команда> [--limit N] [--ids a,b] [--ids-file файл] [--discipline d1,d2] [--force] [--dry-run] [--yes] [--mode batch|direct] [--wait] [--new-only] [--stale-days N] [--include-flagged] [--research] [--max-usd N] [--budget назва]
  report --estimate [--discipline …] [--ids …] [--mode batch|direct] [--all] [--portraits [--claude-pick]]
  portraits --ids-file файл [--discipline MUSIC] [--claude-pick] [--export] [--dry-run]
  manual-prepare [--discipline …] [--ids …] [--limit N] [--force] — завдання для чернеток без API (Claude Code)
  manual-check --ids a,b — перевірити відповіді manual/responses/<id>.json
  manual-ingest [--ids …] — записати перевірені відповіді як чернетки ($0)
Команди: ${COMMANDS.join(", ")}`;

function positiveNumber(raw: string | undefined, flag: string, integer: boolean): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || (integer ? !Number.isInteger(n) || n < 1 : n < 0)) throw new Error(integer ? `${flag} має бути цілим числом, більшим за 0` : `${flag} має бути невід'ємним числом (долари)`);
  return n;
}

export function parseArgs(argv: string[]): { command: string | undefined; options: CliOptions } {
  const options: CliOptions = {
    limit: null, ids: null, idsFile: null, force: false, dryRun: false, yes: false, mode: "batch", wait: false, newOnly: false, staleDays: 90, includeFlagged: false, research: false,
    disciplines: null, maxUsd: null, budget: null, estimate: false, all: false, portraits: false, claudePick: false, export: false,
  };
  let command: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--limit") options.limit = positiveNumber(argv[++i], "--limit", true);
    else if (arg === "--ids") {
      options.ids = (argv[++i] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    } else if (arg === "--ids-file") {
      const file = argv[++i];
      if (!file || file.startsWith("--")) throw new Error("--ids-file: вкажіть шлях до файлу");
      options.idsFile = file;
    } else if (arg === "--discipline") options.disciplines = parseDisciplines(argv[++i] ?? "");
    else if (arg === "--max-usd") options.maxUsd = positiveNumber(argv[++i], "--max-usd", false);
    else if (arg === "--budget") {
      const name = (argv[++i] ?? "").trim();
      if (!/^[\p{L}\p{N}_+.-]{1,64}$/u.test(name)) throw new Error("--budget: назва з літер, цифр і _+.- до 64 символів");
      options.budget = name;
    } else if (arg === "--force") options.force = true;
    else if (arg === "--dry-run") options.dryRun = true;
    else if (arg === "--yes") options.yes = true;
    else if (arg === "--wait") options.wait = true;
    else if (arg === "--new-only") options.newOnly = true;
    else if (arg === "--include-flagged") options.includeFlagged = true;
    else if (arg === "--research") options.research = true;
    else if (arg === "--estimate") options.estimate = true;
    else if (arg === "--all") options.all = true;
    else if (arg === "--portraits") options.portraits = true;
    else if (arg === "--claude-pick") options.claudePick = true;
    else if (arg === "--export") options.export = true;
    else if (arg === "--stale-days") options.staleDays = positiveNumber(argv[++i], "--stale-days", true);
    else if (arg === "--mode") {
      const mode = argv[++i];
      if (mode !== "batch" && mode !== "direct") throw new Error("--mode має бути batch або direct");
      options.mode = mode;
    }
    else if (arg.startsWith("--")) throw new Error(`Невідомий параметр ${arg}`);
    else if (!command) command = arg;
    else throw new Error(`Зайвий аргумент ${arg}`);
  }
  return { command, options };
}

/** `--ids-file`: one id or slug per line (`#` comments and blanks ignored), or a JSON array of strings. */
export function parseIdsFile(text: string): string[] {
  const trimmed = text.trim();
  if (trimmed.startsWith("[")) {
    const data = JSON.parse(trimmed) as unknown;
    if (!Array.isArray(data) || !data.every((x) => typeof x === "string")) throw new Error("--ids-file: JSON має бути масивом рядків");
    return [...new Set(data.map((s) => s.trim()).filter(Boolean))];
  }
  return [...new Set(trimmed.split(/\r?\n/).map((l) => l.replace(/#.*$/, "").trim()).filter(Boolean))];
}
