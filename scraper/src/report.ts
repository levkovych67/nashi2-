import { join } from "node:path";
import { usageCost, WEB_SEARCH_USD, type CallUsage } from "./claude/cost.ts";
import { readDraft } from "./claude/drafts.ts";
import { stateDisciplines } from "./claude/profiles.ts";
import { readSpend, summarizeSpend } from "./claude/spend.ts";
import { readAllStates } from "./store/state.ts";
import { writeFile, mkdir } from "node:fs/promises";

export interface ReportData {
  artists: number;
  collected: number;
  collectedWithErrors: number;
  synthesized: number;
  synthFailed: Record<string, number>;
  pending: number;
  assembled: number;
  exported: number;
  exportFailed: number;
  removed: number;
  /** Artists whose last web research found facts. */
  researched: number;
  /** Claude calls (synthesis and research), their cost and the web searches among them. */
  calls: number;
  usd: number;
  searches: number;
  tokens: { input: number; output: number; cacheWrite: number; cacheRead: number };
  byModel: Record<string, { calls: number; usd: number }>;
  needsReview: { id: string; slug: string; status: string; notes: string[] }[];
  dropReasons: { reason: string; count: number }[];
  exportErrors: { id: string; slug: string; message: string; rejected: boolean }[];
  /** Artists by primary discipline (as collected), and how many of them have a profile. */
  byDiscipline: Record<string, { artists: number; synthesized: number; exported: number }>;
  /** The spend ledger (D-149): totals by budget, discipline and kind of call. */
  spend: { byBudget: Record<string, number>; byDiscipline: Record<string, number>; byKind: Record<string, number> };
}

export { readAllStates };

const usd = (n: number) => `$${n.toFixed(2)}`;
const num = (n: number) => n.toLocaleString("uk-UA");

export async function collectReport(dataDir: string): Promise<ReportData> {
  const d: ReportData = {
    artists: 0, collected: 0, collectedWithErrors: 0, synthesized: 0, synthFailed: {}, pending: 0, assembled: 0, exported: 0, exportFailed: 0, removed: 0,
    researched: 0, calls: 0, usd: 0, searches: 0, tokens: { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 }, byModel: {}, needsReview: [], dropReasons: [], exportErrors: [], byDiscipline: {}, spend: { byBudget: {}, byDiscipline: {}, byKind: {} },
  };
  const drops = new Map<string, number>();
  const addUsage = (usages: CallUsage[]) => {
    for (const u of usages) {
      const cost = usageCost([u]);
      d.calls++;
      d.usd += cost;
      d.searches += u.webSearches ?? 0;
      d.tokens.input += u.inputTokens;
      d.tokens.output += u.outputTokens;
      d.tokens.cacheWrite += u.cacheCreationInputTokens;
      d.tokens.cacheRead += u.cacheReadInputTokens;
      const m = (d.byModel[u.model] ??= { calls: 0, usd: 0 });
      m.calls++;
      m.usd += cost;
    }
  };
  for (const s of await readAllStates(dataDir)) {
    d.artists++;
    const disc = (d.byDiscipline[stateDisciplines(s)[0]!] ??= { artists: 0, synthesized: 0, exported: 0 });
    disc.artists++;
    if (s.synthesize?.status === "done") disc.synthesized++;
    if (s.export?.status === "done") disc.exported++;
    if (s.collect) {
      d.collected++;
      if (s.collect.errors.length > 0) d.collectedWithErrors++;
    }
    if (s.research) {
      if (s.research.status === "OK") d.researched++;
      addUsage(s.research.usage ?? []);
    }
    const syn = s.synthesize;
    if (syn) {
      if (syn.status === "done") d.synthesized++;
      else if (syn.status === "PENDING") d.pending++;
      else d.synthFailed[syn.status] = (d.synthFailed[syn.status] ?? 0) + 1;
      addUsage((syn.usage ?? []) as CallUsage[]);
      if (syn.needsReview) {
        const draft = syn.status === "done" ? await readDraft(dataDir, s.id) : null;
        d.needsReview.push({ id: s.id, slug: s.slug, status: syn.status, notes: draft?.draft.reviewNotes ?? (syn.error ? [syn.error] : []) });
      }
    }
    if (s.assemble) {
      d.assembled++;
      for (const x of s.assemble.dropped) drops.set(`${x.kind}: ${x.reason}`, (drops.get(`${x.kind}: ${x.reason}`) ?? 0) + 1);
    }
    if (s.export?.status === "done") d.exported++;
    else if (s.export?.status === "removed") d.removed++;
    else if (s.export?.status === "failed") {
      d.exportFailed++;
      d.exportErrors.push({ id: s.id, slug: s.slug, message: s.export.errors[0] ?? "", rejected: !!s.export.rejectedHash });
    }
  }
  d.dropReasons = [...drops.entries()].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count || (a.reason < b.reason ? -1 : 1)).slice(0, 10);
  d.spend = summarizeSpend(await readSpend(dataDir));
  return d;
}

const sortedEntries = (r: Record<string, number>) => Object.entries(r).sort(([a], [b]) => (a < b ? -1 : 1));

export function renderReport(d: ReportData, at: string): string {
  const failed = Object.entries(d.synthFailed).sort(([a], [b]) => (a < b ? -1 : 1));
  const lines: string[] = [
    `# Звіт скрейпера`,
    ``,
    `Складено: ${at}`,
    ``,
    `## Зведення за етапами`,
    ``,
    `- Митців зі станом: ${d.artists}`,
    `- Зібрано матеріали (collect): ${d.collected}${d.collectedWithErrors ? `, з помилками джерел: ${d.collectedWithErrors}` : ""}`,
    `- Веб-дослідження (collect --research): ${d.researched}`,
    `- Біографії складено (synthesize): ${d.synthesized}`,
    `- Очікують на batch: ${d.pending}`,
    `- Невдалих synthesize: ${failed.reduce((n, [, c]) => n + c, 0)}${failed.length ? ` (${failed.map(([k, c]) => `${k}: ${c}`).join(", ")})` : ""}`,
    `- Профілі складено (assemble): ${d.assembled}`,
    `- Експортовано (export): ${d.exported}`,
    `- З помилкою експорту: ${d.exportFailed}`,
    `- Прибрано з сайту (remove або не скрейпером): ${d.removed}`,
    ``,
    `## Витрати на Claude`,
    ``,
    `- Запитів: ${d.calls}`,
    `- Токени: вхід ${num(d.tokens.input)}, вихід ${num(d.tokens.output)}, запис кешу ${num(d.tokens.cacheWrite)}, читання кешу ${num(d.tokens.cacheRead)}`,
    `- Веб-пошуків: ${d.searches} (${usd(d.searches * WEB_SEARCH_USD)})`,
    `- Разом: ${usd(d.usd)}`,
    ...Object.entries(d.byModel).sort(([a], [b]) => (a < b ? -1 : 1)).map(([m, v]) => `  - ${m}: ${v.calls} запитів, ${usd(v.usd)}`),
    ``,
    `## За дисциплінами`,
    ``,
    ...Object.entries(d.byDiscipline).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `- ${k}: митців ${v.artists}, біографій ${v.synthesized}, експортовано ${v.exported}${d.spend.byDiscipline[k] ? `, витрачено за журналом ${usd(d.spend.byDiscipline[k]!)}` : ""}`),
    ``,
    `## Журнал витрат за бюджетами (spend.jsonl, D-149)`,
    ``,
    ...(Object.keys(d.spend.byBudget).length === 0
      ? ["Записів немає (журнал ведеться з появи дисциплін; витрати раніших запусків — у «Витратах на Claude»)."]
      : [...sortedEntries(d.spend.byBudget).map(([b, v]) => `- ${b}: ${usd(v)}`), ...sortedEntries(d.spend.byKind).map(([k, v]) => `  - ${k}: ${usd(v)}`)]),
    ``,
    `## Потребують перевірки (${d.needsReview.length})`,
    ``,
    ...(d.needsReview.length === 0 ? ["Немає."] : d.needsReview.flatMap((r) => [`- ${r.slug || r.id} (${r.id}), стан: ${r.status}`, ...r.notes.map((n) => `  - ${n.replace(/\s+/g, " ")}`)])),
    ``,
    `Експортувати їх після перегляду: \`export --include-flagged --ids …\`.`,
    ``,
    `## Найчастіші причини відкидання`,
    ``,
    ...(d.dropReasons.length === 0 ? ["Нічого не відкинуто."] : d.dropReasons.map((r) => `- ${r.reason}: ${r.count}`)),
    ``,
    `## Помилки експорту (${d.exportErrors.length})`,
    ``,
    ...(d.exportErrors.length === 0 ? ["Немає."] : d.exportErrors.map((e) => `- ${e.slug || e.id}: ${e.message}${e.rejected ? " (не надсилається повторно, доки профіль не зміниться або його не вказано в --ids)" : ""}`)),
    ``,
  ];
  return lines.join("\n");
}

/** Writes `out/report.md` and returns its text and path. */
export async function writeReport(dataDir: string, now: Date = new Date()): Promise<{ markdown: string; path: string; data: ReportData }> {
  const data = await collectReport(dataDir);
  const markdown = renderReport(data, now.toISOString());
  const path = join(dataDir, "out", "report.md");
  await mkdir(join(dataDir, "out"), { recursive: true });
  await writeFile(path, markdown, "utf8");
  return { markdown, path, data };
}
