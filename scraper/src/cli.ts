import { readFile } from "node:fs/promises";
import { NashiAdminClient } from "./backend/client.ts";
import { getConfig } from "./config.ts";
import { fail, info } from "./log.ts";
import type { EnrichmentTarget } from "./backend/types.ts";
import { runCollect } from "./collect/collect.ts";
import { createClaudeClient, describeClaudeError } from "./claude/client.ts";
import { runSynthesize } from "./claude/synthesize.ts";
import { runSync, targetsPath } from "./sync.ts";
import { countStates } from "./store/state.ts";

const COMMANDS = ["sync", "collect", "synthesize", "assemble", "export", "run", "status", "report", "remove"] as const;
type Command = (typeof COMMANDS)[number];

export interface CliOptions {
  limit: number | null;
  ids: string[] | null;
  force: boolean;
  dryRun: boolean;
  yes: boolean;
  mode: "batch" | "direct";
  wait: boolean;
}

const USAGE = `Використання: node src/cli.ts <команда> [--limit N] [--ids a,b] [--force] [--dry-run] [--yes] [--mode batch|direct] [--wait]
Команди: ${COMMANDS.join(", ")}`;

export function parseArgs(argv: string[]): { command: string | undefined; options: CliOptions } {
  const options: CliOptions = { limit: null, ids: null, force: false, dryRun: false, yes: false, mode: "batch", wait: false };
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

async function status(): Promise<void> {
  const config = getConfig();
  const c = await countStates(config.dataDir);
  info(`Дані: ${config.dataDir}`);
  info(`Митців зі станом: ${c.total}`);
  info(`Зібрано матеріали (collect): ${c.collected}`);
  info(`Біографії складено (synthesize): ${c.synthesized}`);
  info(`Експортовано (export): ${c.exported}`);
  info(`З помилкою експорту: ${c.failed}`);
}

async function sync(): Promise<void> {
  const config = getConfig();
  if (!config.adminToken) {
    throw new Error("Не задано NASHI_ADMIN_API_TOKEN: додайте його в scraper/.env (той самий токен, що в infra/.env на сервері)");
  }
  const client = new NashiAdminClient(config.apiBase, config.adminToken);
  info(`Завантажую список митців з ${config.apiBase}…`);
  const s = await runSync(client, config.dataDir);
  info(`Митців усього: ${s.total}`);
  info(`Без збагачення: ${s.withoutEnrichment}`);
  info(`Зі збагаченням старшим за 90 днів: ${s.stale}`);
  info(`Збережено: ${targetsPath(config.dataDir)}`);
}

async function collectCommand(options: CliOptions): Promise<void> {
  const config = getConfig();
  let targets: EnrichmentTarget[];
  try {
    targets = JSON.parse(await readFile(targetsPath(config.dataDir), "utf8")) as EnrichmentTarget[];
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") throw new Error("Немає targets.json: спочатку виконайте `sync`");
    throw e;
  }
  const s = await runCollect(targets, { dataDir: config.dataDir, targets, limit: options.limit, ids: options.ids, force: options.force, log: info });
  info(`Зібрано: ${s.processed}`);
  info(`Пропущено: пакет ще свіжий: ${s.skipped}`);
  if (s.notFound.length > 0) info(`Не знайдено за --ids: ${s.notFound.join(", ")}`);
  info(`Митців із помилками джерел: ${s.withErrors} (помилок: ${s.errors})`);
}

async function synthesizeCommand(options: CliOptions): Promise<void> {
  const config = getConfig();
  try {
    const s = await runSynthesize(
      config,
      { mode: options.mode, limit: options.limit, ids: options.ids, force: options.force, dryRun: options.dryRun, yes: options.yes, wait: options.wait, log: info },
      { client: () => createClaudeClient(config) },
    );
    if (s.dryRun) return;
    if (s.submitted.length > 0) info(`Подано batch: ${s.submitted.join(", ")}`);
    info(`Чернеток складено: ${s.done}`);
    info(`Невдалих (потребують перевірки): ${s.failed}${s.retried > 0 ? `; повторів прямим запитом: ${s.retried}` : ""}`);
    if (s.pendingBatches > 0) info(`Незібраних batch: ${s.pendingBatches} — запустіть \`synthesize\` пізніше або з --wait`);
  } catch (e) {
    throw new Error(describeClaudeError(e));
  }
}

async function main(): Promise<void> {
  const { command, options } = parseArgs(process.argv.slice(2));
  if (!command || !(COMMANDS as readonly string[]).includes(command)) {
    info(USAGE);
    if (command) process.exitCode = 1;
    return;
  }
  if ((command as Command) === "status") return status();
  if ((command as Command) === "sync") return sync();
  if ((command as Command) === "collect") return collectCommand(options);
  if ((command as Command) === "synthesize") return synthesizeCommand(options);
  info(`Команда «${command}» ще не реалізовано.`);
}

main().catch((e: unknown) => {
  fail(e instanceof Error ? e.message : String(e));
  process.exitCode = 1;
});
