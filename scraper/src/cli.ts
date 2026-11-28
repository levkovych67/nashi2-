import { loadConfig } from "./config.ts";
import { fail, info } from "./log.ts";
import { countStates } from "./store/state.ts";

const COMMANDS = ["sync", "collect", "synthesize", "assemble", "export", "run", "status", "report", "remove"] as const;
type Command = (typeof COMMANDS)[number];

export interface CliOptions {
  limit: number | null;
  ids: string[] | null;
  force: boolean;
  dryRun: boolean;
  yes: boolean;
}

const USAGE = `Використання: node src/cli.ts <команда> [--limit N] [--ids a,b] [--force] [--dry-run] [--yes]
Команди: ${COMMANDS.join(", ")}`;

export function parseArgs(argv: string[]): { command: string | undefined; options: CliOptions } {
  const options: CliOptions = { limit: null, ids: null, force: false, dryRun: false, yes: false };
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
    else if (arg.startsWith("--")) throw new Error(`Невідомий параметр ${arg}`);
    else if (!command) command = arg;
    else throw new Error(`Зайвий аргумент ${arg}`);
  }
  return { command, options };
}

async function status(): Promise<void> {
  const config = loadConfig();
  const c = await countStates(config.dataDir);
  info(`Дані: ${config.dataDir}`);
  info(`Митців зі станом: ${c.total}`);
  info(`Зібрано матеріали (collect): ${c.collected}`);
  info(`Біографії складено (synthesize): ${c.synthesized}`);
  info(`Експортовано (export): ${c.exported}`);
  info(`З помилкою експорту: ${c.failed}`);
}

async function main(): Promise<void> {
  const { command } = parseArgs(process.argv.slice(2));
  if (!command || !(COMMANDS as readonly string[]).includes(command)) {
    info(USAGE);
    if (command) process.exitCode = 1;
    return;
  }
  if ((command as Command) === "status") return status();
  info(`Команда «${command}» ще не реалізовано.`);
}

main().catch((e: unknown) => {
  fail(e instanceof Error ? e.message : String(e));
  process.exitCode = 1;
});
