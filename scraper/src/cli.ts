import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { NashiAdminClient } from "./backend/client.ts";
import { getConfig } from "./config.ts";
import { fail, info } from "./log.ts";
import type { EnrichmentTarget } from "./backend/types.ts";
import { runCollect, type CollectSummary, type ResearchSummary } from "./collect/collect.ts";
import { createClaudeClient, describeClaudeError } from "./claude/client.ts";
import { runSynthesize } from "./claude/synthesize.ts";
import { checkManual, ingestManual, manualDir, MIN_WORKS, prepareManual } from "./claude/manual.ts";
import { runSync, targetsPath } from "./sync.ts";
import { COMMANDS, parseArgs, parseIdsFile, USAGE, type CliOptions, type Command } from "./args.ts";
import { withLock } from "./store/lock.ts";
import { countStates } from "./store/state.ts";
import { runAssemble } from "./assemble/assemble.ts";
import { exportProfiles, removeProfiles, type AdminClient, type ExportSummary } from "./export/export.ts";
import { writeReport } from "./report.ts";
import { runPipeline } from "./run.ts";
import { defaultBudget } from "./disciplines.ts";
import { estimatePortraits, estimateSelection, renderEstimate, renderPortraitEstimate } from "./estimate.ts";
import { runPortraits, type PortraitSummary } from "./portraits/run.ts";

/** `--ids` and `--ids-file` together: the CLI reads the file once and the stages see one list. */
async function resolveIds(options: CliOptions): Promise<CliOptions> {
  if (!options.idsFile) return options;
  let text: string;
  try {
    text = await readFile(options.idsFile, "utf8");
  } catch (e) {
    throw new Error(`--ids-file: не вдалося прочитати ${options.idsFile} (${e instanceof Error ? e.message : String(e)})`);
  }
  const fromFile = parseIdsFile(text);
  return { ...options, ids: [...new Set([...(options.ids ?? []), ...fromFile])] };
}

function selectionLabel(options: CliOptions): string {
  const parts = [options.disciplines?.length ? `дисципліни ${options.disciplines.join(", ")}` : "усі дисципліни"];
  if (options.ids) parts.push(`--ids: ${options.ids.length}`);
  if (options.all) parts.push("усі, ніби з нуля (--all)");
  return parts.join("; ");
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
  info(`За основною дисципліною: ${Object.entries(s.byDiscipline).filter(([, n]) => n > 0).map(([d, n]) => `${d} ${n}`).join(", ") || "немає"}`);
  info(`Прихованих (лише для режиму portraits): ${s.hidden}`);
  info(`Збережено: ${targetsPath(config.dataDir)}`);
}

async function collectCommand(options: CliOptions): Promise<void> {
  const config = getConfig();
  await withLock(config.dataDir, "collect", async () => {
    let targets: EnrichmentTarget[];
    try {
      targets = JSON.parse(await readFile(targetsPath(config.dataDir), "utf8")) as EnrichmentTarget[];
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") throw new Error("Немає targets.json: спочатку виконайте `sync`");
      throw e;
    }
    const budget = options.budget ?? defaultBudget(options.disciplines);
    const research = options.research ? { cfg: config, client: () => createClaudeClient(config), yes: options.yes, budget, maxUsd: options.maxUsd } : null;
    let s: CollectSummary;
    try {
      s = await runCollect(targets, { dataDir: config.dataDir, targets, limit: options.limit, ids: options.ids, disciplines: options.disciplines, force: options.force, research, log: info });
    } catch (e) {
      throw new Error(describeClaudeError(e));
    }
    info(`Зібрано: ${s.processed}`);
    info(`Пропущено: пакет ще свіжий: ${s.skipped}`);
    if (s.notFound.length > 0) info(`Не знайдено за --ids: ${s.notFound.join(", ")}`);
    info(`Митців із помилками джерел: ${s.withErrors} (помилок: ${s.errors})`);
    printResearch(s.research);
  });
}

function printResearch(r: ResearchSummary | null): void {
  if (!r || r.eligible === 0) return;
  info(`Веб-дослідження: з фактами ${r.done}, без фактів ${r.empty}, помилок ${r.failed}; витрачено ≈ $${r.usd.toFixed(2)}`);
  if (r.capReached) info("Веб-дослідження зупинено на ліміті --max-usd.");
}

async function synthesizeCommand(options: CliOptions): Promise<void> {
  const config = getConfig();
  const run = async () => {
    const s = await runSynthesize(
      config,
      {
        mode: options.mode, limit: options.limit, ids: options.ids, disciplines: options.disciplines, force: options.force, dryRun: options.dryRun, yes: options.yes, wait: options.wait,
        maxUsd: options.maxUsd, budget: options.budget, log: info,
      },
      { client: () => createClaudeClient(config) },
    );
    if (s.capReached) {
      info(`Ліміт --max-usd досягнуто: не подано ${s.heldByCap} митців${s.retriesHeld > 0 ? `, відкладено повторів: ${s.retriesHeld}` : ""}. Після погодження збільште ліміт і запустіть знову.`);
      process.exitCode = 3;
    }
    if (s.dryRun) return;
    if (s.submitted.length > 0) info(`Подано batch: ${s.submitted.join(", ")}`);
    info(`Чернеток складено: ${s.done}`);
    info(`Невдалих (потребують перевірки): ${s.failed}${s.retried > 0 ? `; повторів прямим запитом: ${s.retried}` : ""}`);
    if (s.retriesHeld > 0) info(`Відкладено повторів (потрібен --yes): ${s.retriesHeld}`);
    if (s.pendingBatches > 0) info(`Незібраних batch: ${s.pendingBatches} — запустіть \`synthesize\` пізніше або з --wait`);
  };
  try {
    // a dry run only reads, so it may run next to a real one
    await (options.dryRun ? run() : withLock(config.dataDir, "synthesize", run));
  } catch (e) {
    throw new Error(describeClaudeError(e));
  }
}

function adminClient(): NashiAdminClient {
  const config = getConfig();
  if (!config.adminToken) {
    throw new Error("Не задано NASHI_ADMIN_API_TOKEN: додайте його в scraper/.env (той самий токен, що в infra/.env на сервері)");
  }
  return new NashiAdminClient(config.apiBase, config.adminToken);
}

function printExport(s: ExportSummary, dryRun: boolean): void {
  if (dryRun) info(`Пробний запуск: було б надіслано ${s.wouldExport}; на сервер нічого не надіслано.`);
  else info(`Експортовано: ${s.exported}`);
  info(`Без змін (хеш збігається з сервером): ${s.unchanged}`);
  info(`На перевірці (needsReview, потрібен --include-flagged): ${s.flagged}`);
  info(`Помилок: ${s.failed}`);
  if (s.rejected > 0) info(`Відхилено раніше й не змінено (не надсилаю повторно): ${s.rejected}`);
  if (s.removed > 0) info(`Прибрано з сайту (remove або не скрейпером; надіслати знову — --ids): ${s.removed}`);
  if (s.notInTargets > 0) info(`Немає в targets.json (виконайте sync): ${s.notInTargets}`);
  if (s.notFound.length > 0) info(`Не знайдено за --ids: ${s.notFound.join(", ")}`);
  info(`Фото: збережено ${s.storedImages}, за посиланням ${s.linkedImages}, пропущено ${s.skippedImages}`);
  if (s.unauthorized) {
    info("Експорт зупинено: сервер не прийняв токен NASHI_ADMIN_API_TOKEN.");
    process.exitCode = 1;
  }
  if (s.serverDown) process.exitCode = 1;
}

async function assembleCommand(options: CliOptions): Promise<void> {
  const config = getConfig();
  const s = await withLock(config.dataDir, "assemble", () => runAssemble(config, { ids: options.ids, limit: options.limit }));
  info(`Профілів складено: ${s.assembled}`);
  info(`Без змін: ${s.unchanged}`);
  info(`Без придатної чернетки: ${s.withoutDraft}`);
  info(`Відкинуто елементів: ${s.dropped}`);
}

async function exportCommand(options: CliOptions): Promise<void> {
  const config = getConfig();
  // a dry run sends nothing, so it needs no token
  const client: AdminClient = options.dryRun ? { putEnrichment: () => Promise.reject(new Error("dry-run")), deleteEnrichment: async () => {}, listTargets: async () => [] } : adminClient();
  const run = async () =>
    printExport(await exportProfiles(config, client, { includeFlagged: options.includeFlagged, dryRun: options.dryRun, limit: options.limit, ids: options.ids, disciplines: options.disciplines, log: info }), options.dryRun);
  await (options.dryRun ? run() : withLock(config.dataDir, "export", run));
}

async function runCommand(options: CliOptions): Promise<void> {
  const config = getConfig();
  const admin = adminClient();
  await withLock(config.dataDir, "run", async () => {
    try {
      const s = await runPipeline(config, { admin, claude: () => createClaudeClient(config) }, { ...options, log: info });
      info("— Підсумок —");
      info(`Зібрано: ${s.collect.processed}; чернеток складено: ${s.synthesize.done}; невдалих: ${s.synthesize.failed}; незібраних batch: ${s.synthesize.pendingBatches}`);
      printResearch(s.collect.research);
      printExport(s.export, false);
      if (s.synthesize.capReached) {
        info(`Ліміт --max-usd досягнуто: не подано ${s.synthesize.heldByCap} митців.`);
        process.exitCode = 3;
      }
    } catch (e) {
      throw new Error(describeClaudeError(e));
    }
  });
}

async function reportCommand(options: CliOptions): Promise<void> {
  const config = getConfig();
  if (options.estimate && options.portraits) {
    const e = await estimatePortraits(config, { disciplines: options.disciplines, ids: options.ids, claudePick: options.claudePick, maxUsd: options.maxUsd, budget: options.budget });
    for (const line of renderPortraitEstimate(e, options.claudePick)) info(line);
    return;
  }
  if (options.estimate) {
    const e = await estimateSelection(config, { disciplines: options.disciplines, ids: options.ids, mode: options.mode, all: options.all, maxUsd: options.maxUsd, budget: options.budget });
    for (const line of renderEstimate(e, selectionLabel(options))) info(line);
    return;
  }
  const { path, data } = await writeReport(config.dataDir);
  info(`Митців зі станом: ${data.artists}`);
  info(`Біографії складено: ${data.synthesized}; експортовано: ${data.exported}; з помилкою експорту: ${data.exportFailed}`);
  info(`Витрати на Claude: $${data.usd.toFixed(2)} (запитів: ${data.calls})`);
  const budgets = Object.entries(data.spend.byBudget);
  if (budgets.length > 0) info(`Журнал витрат за бюджетами: ${budgets.map(([b, v]) => `${b} $${v.toFixed(2)}`).join(", ")}`);
  info(`Потребують перевірки: ${data.needsReview.length}`);
  info(`Звіт: ${path}`);
}

async function portraitsCommand(options: CliOptions): Promise<void> {
  const config = getConfig();
  // a dry run sends nothing, so it needs no token
  const admin: AdminClient | undefined = options.export ? (options.dryRun ? { putEnrichment: () => Promise.reject(new Error("dry-run")), deleteEnrichment: async () => {}, listTargets: async () => [] } : adminClient()) : undefined;
  await withLock(config.dataDir, "portraits", async () => {
    let s: PortraitSummary;
    try {
      s = await runPortraits(config, { admin, claude: () => createClaudeClient(config) }, {
        ids: options.ids ?? [], disciplines: options.disciplines, limit: options.limit, force: options.force, dryRun: options.dryRun, claudePick: options.claudePick, yes: options.yes,
        maxUsd: options.maxUsd, budget: options.budget, export: options.export, includeFlagged: options.includeFlagged, log: info,
      });
    } catch (e) {
      throw new Error(describeClaudeError(e));
    }
    info("— Підсумок —");
    info(`Митців: ${s.selected}; переглянуто зараз: ${s.looked}, з попереднього запуску: ${s.reused}`);
    info(`Портрет знайдено: ${s.withPortrait} (${Object.entries(s.bySource).map(([k, v]) => `${k} ${v}`).join(", ") || "—"}); з роботами: ${s.withWorks}; нічого: ${s.nothing}`);
    if (options.claudePick) info(`Claude (--claude-pick): запитів ${s.picks}, обрано ${s.picked}, ≈ $${s.pickUsd.toFixed(2)}${s.pickWaiting ? `; чекають на вибір: ${s.pickWaiting}` : ""}`);
    else if (s.withPortrait < s.selected) info("Без --claude-pick Claude не викликався ($0).");
    if (s.export) {
      const x = s.export;
      info(options.dryRun ? `Пробний запуск: було б надіслано ${x.wouldExport}.` : `Надіслано на сайт: ${x.exported}; без змін: ${x.unchanged}; помилок: ${x.failed}`);
      if (x.unknownOnServer) info(`Не надіслано, бо на сайті профіль, невідомий цій теці даних: ${x.unknownOnServer}`);
      info(`Прихованих митців з портретом або роботами на сайті: ${x.unhide.length} — список: ${config.dataDir}/out/portraits-unhide.txt`);
      if (x.unauthorized) process.exitCode = 1;
    } else info("На сайт нічого не надіслано (додайте --export).");
    if (s.capReached) process.exitCode = 3;
    info(`Звіт: ${config.dataDir}/out/portraits.md`);
  });
}

async function removeCommand(options: CliOptions): Promise<void> {
  const config = getConfig();
  const ids = options.ids ?? [];
  if (ids.length === 0) throw new Error("Вкажіть митців: remove --ids id1,id2");
  const client = adminClient();
  const s = await withLock(config.dataDir, "remove", () => removeProfiles(config, client, ids, info));
  info(`Прибрано: ${s.removed.length}`);
  if (s.notOnServer.length > 0) info(`Не було на сервері: ${s.notOnServer.join(", ")}`);
  if (s.unknown.length > 0) info(`Не знайдено в targets.json: ${s.unknown.join(", ")}`);
  if (s.unauthorized) process.exitCode = 1;
}

async function manualPrepareCommand(options: CliOptions): Promise<void> {
  const config = getConfig();
  const s = await prepareManual(config, { ids: options.ids, disciplines: options.disciplines, limit: options.limit, force: options.force });
  await mkdir(manualDir(config.dataDir), { recursive: true });
  await writeFile(join(manualDir(config.dataDir), "queue.txt"), s.prepared.join("\n") + (s.prepared.length ? "\n" : ""), "utf8");
  info(`Підготовано завдань: ${s.prepared.length} (черга: ${join(manualDir(config.dataDir), "queue.txt")})`);
  info(`Уже підготовані для того самого пакета: ${s.unchanged}`);
  info(`Без портрета або без матеріалу на ${MIN_WORKS} роботи: ${s.notPromising}`);
  info(`Відкладено як можливо проросійських (manual/pro-russian.json): ${s.flagged}`);
}

async function manualCheckCommand(options: CliOptions): Promise<void> {
  const config = getConfig();
  if (!options.ids?.length) throw new Error("manual-check потребує --ids");
  let bad = 0;
  for (const id of options.ids) {
    const r = await checkManual(config, id);
    if (!r.ok) bad++;
    if (r.skip) info(`${r.ok ? "OK" : "ПОМИЛКА"} ${id}: пропуск ${r.skip.reason}`);
    else if (r.ok) info(`OK ${id}: робіт ${r.works}, портрет ${r.portrait ? "так" : "ні"}${(r.works ?? 0) < MIN_WORKS || !r.portrait ? " — на сайт не піде (потрібні портрет і щонайменше " + MIN_WORKS + " роботи)" : ""}`);
    else info(`ПОМИЛКА ${id}:\n  - ${r.issues.join("\n  - ")}`);
  }
  if (bad > 0) process.exitCode = 1;
}

async function manualIngestCommand(options: CliOptions): Promise<void> {
  const config = getConfig();
  const s = await withLock(config.dataDir, "manual-ingest", () => ingestManual(config, { ids: options.ids, budget: options.budget }));
  info(`Чернеток записано: ${s.done.length}`);
  info(`Без портрета чи з меншою кількістю робіт (на сайт не підуть): ${s.criteria.length}`);
  info(`Пропущено пілотом: ${s.skipped.length}${s.skipped.length ? ` (${s.skipped.map((x) => `${x.id} ${x.reason}`).join(", ")})` : ""}`);
  info(`Невалідних відповідей: ${s.invalid.length}${s.invalid.length ? ` (${s.invalid.map((x) => `${x.id}: ${x.issues[0]}`).join("; ")})` : ""}`);
  info(`Пакет змінився після завдання: ${s.stale.length}`);
  info(`Ще без відповіді: ${s.waiting}`);
}

async function main(): Promise<void> {
  const parsed = parseArgs(process.argv.slice(2));
  const command = parsed.command;
  if (!command || !(COMMANDS as readonly string[]).includes(command)) {
    info(USAGE);
    if (command) process.exitCode = 1;
    return;
  }
  const options = await resolveIds(parsed.options);
  if ((command as Command) === "status") return status();
  if ((command as Command) === "sync") return sync();
  if ((command as Command) === "collect") return collectCommand(options);
  if ((command as Command) === "synthesize") return synthesizeCommand(options);
  if ((command as Command) === "assemble") return assembleCommand(options);
  if ((command as Command) === "export") return exportCommand(options);
  if ((command as Command) === "run") return runCommand(options);
  if ((command as Command) === "report") return reportCommand(options);
  if ((command as Command) === "remove") return removeCommand(options);
  if ((command as Command) === "portraits") return portraitsCommand(options);
  if ((command as Command) === "manual-prepare") return manualPrepareCommand(options);
  if ((command as Command) === "manual-check") return manualCheckCommand(options);
  if ((command as Command) === "manual-ingest") return manualIngestCommand(options);
}

main().catch((e: unknown) => {
  fail(e instanceof Error ? e.message : String(e));
  process.exitCode = 1;
});
