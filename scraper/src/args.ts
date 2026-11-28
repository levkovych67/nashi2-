/** Command-line parsing, kept apart from `cli.ts` so it can be tested without running the CLI. */

export const COMMANDS = ["sync", "collect", "synthesize", "assemble", "export", "run", "status", "report", "remove"] as const;
export type Command = (typeof COMMANDS)[number];

export interface CliOptions {
  limit: number | null;
  ids: string[] | null;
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
}

export const USAGE = `Використання: node src/cli.ts <команда> [--limit N] [--ids a,b] [--force] [--dry-run] [--yes] [--mode batch|direct] [--wait] [--new-only] [--stale-days N] [--include-flagged] [--research]
Команди: ${COMMANDS.join(", ")}`;

export function parseArgs(argv: string[]): { command: string | undefined; options: CliOptions } {
  const options: CliOptions = { limit: null, ids: null, force: false, dryRun: false, yes: false, mode: "batch", wait: false, newOnly: false, staleDays: 90, includeFlagged: false, research: false };
  let command: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--limit") {
      const n = Number(argv[++i]);
      if (!Number.isInteger(n) || n < 1) throw new Error("--limit має бути цілим числом, більшим за 0");
      options.limit = n;
    } else if (arg === "--ids") {
      options.ids = (argv[++i] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    } else if (arg === "--force") options.force = true;
    else if (arg === "--dry-run") options.dryRun = true;
    else if (arg === "--yes") options.yes = true;
    else if (arg === "--wait") options.wait = true;
    else if (arg === "--new-only") options.newOnly = true;
    else if (arg === "--include-flagged") options.includeFlagged = true;
    else if (arg === "--research") options.research = true;
    else if (arg === "--stale-days") {
      const n = Number(argv[++i]);
      if (!Number.isInteger(n) || n < 1) throw new Error("--stale-days має бути цілим числом, більшим за 0");
      options.staleDays = n;
    }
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
