/**
 * The manual mode: drafts written outside the API (by Claude in a Claude Code session) from the very same prompt. Three
 * steps: `manual-prepare` writes a task file per artist (the user message of `userMessage`) next to the system prompt and
 * the JSON schema; the pilot writes `responses/<id>.json` (or `skips/<id>.json` with evidence) and checks it with
 * `manual-check`; `manual-ingest` records the drafts like the API's (mode `manual`, no usage, $0 in the spend ledger).
 * Only artists with a portrait and at least three works go on: the rest are recorded as `CRITERIA` without a draft.
 */
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { assemble } from "../assemble/assemble.ts";
import { bundleHash } from "../collect/collect.ts";
import type { Config } from "../config.ts";
import { inDisciplines, type Discipline } from "../disciplines.ts";
import type { ArtistBundle, PhotoCandidate } from "../sources/types.ts";
import { writeJsonAtomic } from "../store/files.ts";
import { readState } from "../store/state.ts";
import { loadBundle } from "./batch.ts";
import { readDraft, recordOutcome } from "./drafts.ts";
import { promptVersionFor } from "./profiles.ts";
import { bundleProfile, systemPrompt, userMessage } from "./prompt.ts";
import { draftSchema, profileDraftFormat, type AnyDraft, type ArtsProfileDraft } from "./schema.ts";
import { needsSynthesis } from "./synthesize.ts";

/** What a profile must have to go to the site from the manual mode (the owner's rule of 2026-12-01). */
export const MIN_WORKS = 3;
/** A task is prepared only when the documents may name works, if the candidate table has fewer than MIN_WORKS. */
export const MIN_WIKIPEDIA_CHARS = 3000;
/** The works cap of the first arts prompt (2026-12-01.1): a draft with fewer works was not cut by it (D-151). */
export const OLD_WORKS_CAP = 20;
/** Outcomes recorded for a bundle that a newer prompt does not change: a skip, a profile without the portrait or
 * works the rule asks for, an artist held for the owner. */
const KEPT_STATUSES = new Set(["SKIPPED", "CRITERIA", "HELD_OWNER"]);
/** A paragraph longer than this breaks the prompt's rule. */
const MAX_PARAGRAPH_CHARS = 2000;

export const SKIP_REASONS = ["PRO_RUSSIAN", "OTHER_PERSON"] as const;
export type SkipReason = (typeof SKIP_REASONS)[number];

export interface ManualSkip {
  reason: SkipReason;
  /** A short quote or paraphrase with where it is from. */
  evidence: string;
  documentIds: string[];
}

export interface ManualTaskMeta {
  artistId: string;
  slug: string;
  name: string;
  bundleHash: string;
  promptVersion: string;
  preparedAt: string;
}

export const manualDir = (dataDir: string) => join(dataDir, "manual");
const requestsDir = (dataDir: string) => join(manualDir(dataDir), "requests");
export const responsePath = (dataDir: string, id: string) => join(manualDir(dataDir), "responses", `${id}.json`);
export const skipPath = (dataDir: string, id: string) => join(manualDir(dataDir), "skips", `${id}.json`);
/** The answer made for an older prompt or bundle: the base of the next one (its biography is not written again). */
export const previousPath = (dataDir: string, id: string) => join(manualDir(dataDir), "previous", `${id}.json`);
const metaPath = (dataDir: string, id: string) => join(requestsDir(dataDir), `${id}.meta.json`);
export const taskPath = (dataDir: string, id: string) => join(requestsDir(dataDir), `${id}.md`);

/** The portrait candidates of D-142 (a ranked photo that is not an image of a work), best first. */
export function portraitCandidates(bundle: ArtistBundle): PhotoCandidate[] {
  return bundle.candidates.photos.filter((p) => p.rank !== undefined && p.role !== "WORK").sort((a, b) => a.rank! - b.rank!);
}

// Signs that an artist sides with Russia (D-144 pre-scan). A hit only holds the artist back for the owner's review, so
// the signs are narrow: a label the encyclopedia itself gives («проросійський колаборант»), support of the annexation or
// the invasion in a verb, the Myrotvorets database, an entry ban to Ukraine, the state's list of threats to national
// security. Russian state titles and prizes (post-1991) count only in the lead of a Wikipedia article, where the
// article lists the person's own titles (further down they are often a teacher's or a friend's). Soviet titles
// (РРФСР, «Орден Дружби народів»), an artistic «колаборація», «миротворча діяльність» and a mere mention of «ДНР»
// (victims, prisoners and art about the war name it too) are not signs.
const sign = (words: string[]) => new RegExp(words.map((w) => `(?<!\\p{L})(?:${w})`).join("|"), "giu");

const ANYWHERE = sign([
  "проросійськ\\p{L}*\\s+(?:\\p{L}+\\s+)?(?:колабор|пропагандист|публіцист|політи|діяч|активіст|блогер|ідеолог)\\p{L}*",
  "(?:pro-Russian)\\s+(?:collaborator|propagandist|activist|politician|publicist)",
  "колаборант\\p{L}*\\s+(?:окупац|рос|«?(?:ДНР|ЛНР))\\p{L}*",
  "(?:підтримав|підтримала|підтримали|підтримує|виправдовував|виправдовувала|схвалив|схвалила|вітав|вітала)\\s+(?:\\p{L}+\\s+){0,3}(?:анексі|окупаці|вторгнен|агресі|спецоперац|«?СВО|Путін|війн\\p{L}*\\s+Росії)\\p{L}*",
  "(?:supported|supports|endorsed|justified|welcomed)\\s+(?:\\p{L}+\\s+){0,3}(?:annexation|invasion|Putin|special\\s+military\\s+operation)",
  "(?:баз\\p{L}*|сайт\\p{L}*|перелік\\p{L}*|списк\\p{L}*)\\s+«?Миротвор\\p{L}*",
  "Myrotvorets\\s+(?:website|database|list)",
  "заборон\\p{L}*\\s+(?:\\p{L}+\\s+){0,2}в['’ʼ]?їзд\\p{L}*\\s+(?:в|до|на\\s+територію)\\s+Україн\\p{L}*",
  "(?:banned|barred)\\s+from\\s+entering\\s+Ukraine",
  "створюють\\s+загрозу\\s+національн\\p{L}*\\s+безпец\\p{L}*",
  "Крим\\s*наш", "Крымнаш", "Krymnash",
  "антимайдан\\p{L}*", "Anti-?Maidan",
]);

const LEAD_CHARS = 800;
const IN_LEAD = sign([
  "(?:народн|заслужен)\\p{L}*\\s+(?:артист|художни|діяч|архітектор|працівни|майст)\\p{L}*(?:\\s+мистецтв)?(?:\\s+культури)?\\s+(?:Росії|Російської\\s+Федерації|РФ)(?!\\p{L})",
  "(?:People['’]s|Honou?red|Merited)\\s+(?:Artist|Painter|Architect|Art\\s+Worker|Worker\\s+of\\s+Culture)s?\\s+of\\s+(?:the\\s+)?(?:Russia|Russian\\s+Federation)",
  "Державн\\p{L}*\\s+премі\\p{L}*\\s+(?:Росії|Російської\\s+Федерації|РФ)(?!\\p{L})",
  "State\\s+Prize\\s+of\\s+(?:the\\s+)?(?:Russia|Russian\\s+Federation)",
  "орден\\p{L}*\\s+«?Дружби»?(?!\\s+народів)",
  "Order\\s+of\\s+Friendship(?!\\s+of\\s+Peoples)",
  "«?За\\s+заслуги\\s+перед\\s+Вітчизною»?",
]);

export interface ProRussianHit {
  documentId: string;
  snippet: string;
}

/** Hits of the pro-Russian signs in the documents, each with a little of the text around it. */
export function proRussianHits(bundle: ArtistBundle): ProRussianHit[] {
  const hits: ProRussianHit[] = [];
  const add = (d: { id: string; text: string }, m: RegExpMatchArray) => {
    const from = Math.max(0, m.index! - 120);
    hits.push({ documentId: d.id, snippet: d.text.slice(from, m.index! + m[0].length + 120).replace(/\s+/g, " ").trim() });
  };
  for (const d of bundle.documents) {
    for (const m of d.text.matchAll(ANYWHERE)) add(d, m);
    if (d.kind === "WIKIPEDIA") for (const m of d.text.slice(0, LEAD_CHARS).matchAll(IN_LEAD)) add(d, m);
  }
  return hits.slice(0, 5);
}

/** Whether a task is worth preparing: a portrait to start from and works in the table or a long enough article. */
export function manualPromising(bundle: ArtistBundle): boolean {
  if (portraitCandidates(bundle).length === 0) return false;
  if (bundle.candidates.works.length >= MIN_WORKS) return true;
  const wiki = bundle.documents.filter((d) => d.kind === "WIKIPEDIA").reduce((n, d) => n + d.text.length, 0);
  return wiki >= MIN_WIKIPEDIA_CHARS;
}

/** An artist held back by the pre-scan, for the owner's review (`manual/pro-russian.json`, by id). */
export interface FlaggedArtist {
  name: string;
  slug: string;
  hits: ProRussianHit[];
}

export interface PrepareOptions {
  ids?: string[] | null;
  disciplines?: Discipline[] | null;
  limit?: number | null;
  force?: boolean;
}

export interface PrepareSummary {
  prepared: string[];
  /** Already prepared, or answered, for the same bundle. */
  unchanged: number;
  notPromising: number;
  /** Held back by the pre-scan (`manual/pro-russian.json`). */
  flagged: number;
}

async function listBundleIds(dataDir: string): Promise<string[]> {
  try {
    return (await readdir(join(dataDir, "bundles"))).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)).sort();
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw e;
  }
}

async function readJson<T>(path: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(path, "utf8")) as T;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}

function taskText(bundle: ArtistBundle, meta: ManualTaskMeta, dataDir: string, previous: boolean): string {
  const profile = bundleProfile(bundle);
  return [
    `# Завдання: ${meta.name} (${meta.artistId})`,
    "",
    `- Системні інструкції: ${join(manualDir(dataDir), `system-${profile}.md`)}`,
    `- JSON-схема відповіді: ${join(manualDir(dataDir), `schema-${profile}.json`)}`,
    `- Відповідь: ${responsePath(dataDir, meta.artistId)}`,
    `- Пропуск (проросійськість, чужа особа): ${skipPath(dataDir, meta.artistId)}`,
    `- Версія промпту: ${meta.promptVersion}; пакет: ${meta.bundleHash.slice(0, 12)}`,
    ...(previous
      ? [
          `- Попередня відповідь (за старшим промптом, до 20 робіт): ${previousPath(dataDir, meta.artistId)} — візьми її за основу: біографію, фото й решту не переписуй, якщо пакет їм не суперечить; доповни works за чинними інструкціями (якнайбільше, до 100) і перевір, що перше фото — справжній портрет.`,
        ]
      : []),
    "",
    "---",
    "",
    userMessage(bundle),
    "",
  ].join("\n");
}

/**
 * Writes the tasks: artists that still need a draft (as for the API), are promising, and show no pro-Russian sign.
 * Reads bundles and states only, so it runs next to `collect`. Hits of the pre-scan go to `manual/pro-russian.json`.
 */
export async function prepareManual(cfg: Pick<Config, "model" | "dataDir">, opts: PrepareOptions = {}): Promise<PrepareSummary> {
  const summary: PrepareSummary = { prepared: [], unchanged: 0, notPromising: 0, flagged: 0 };
  const dir = manualDir(cfg.dataDir);
  await mkdir(requestsDir(cfg.dataDir), { recursive: true });
  await mkdir(join(dir, "responses"), { recursive: true });
  await mkdir(join(dir, "skips"), { recursive: true });
  for (const profile of ["arts", "music"] as const) {
    await writeFile(join(dir, `system-${profile}.md`), systemPrompt(profile) + "\n", "utf8");
    await writeFile(join(dir, `schema-${profile}.json`), JSON.stringify(profileDraftFormat(profile).schema, null, 2) + "\n", "utf8");
  }
  const flaggedPath = join(dir, "pro-russian.json");
  const flagged = (await readJson<Record<string, FlaggedArtist>>(flaggedPath)) ?? {};
  const wanted = opts.ids ? new Set(opts.ids) : null;
  const queue: { id: string; score: number }[] = [];
  for (const id of await listBundleIds(cfg.dataDir)) {
    const state = await readState(id, cfg.dataDir);
    if (!state?.collect) continue;
    if (wanted && !wanted.has(id) && !wanted.has(state.slug)) continue;
    if (!inDisciplines({ disciplines: state.collect.disciplines }, opts.disciplines)) continue;
    if (!opts.force && !needsSynthesis(state, cfg)) continue;
    const bundle = await loadBundle(cfg.dataDir, id);
    const hash = bundleHash(bundle);
    const meta = await readJson<ManualTaskMeta>(metaPath(cfg.dataDir, id));
    const promptVersion = promptVersionFor(bundleProfile(bundle));
    if (!opts.force && meta?.bundleHash === hash && meta.promptVersion === promptVersion) {
      summary.unchanged++;
      continue;
    }
    // what a newer prompt does not change: kept outcomes, and drafts the old works cap did not cut
    const synth = state.synthesize;
    if (!opts.force && synth?.bundleHash === hash && (KEPT_STATUSES.has(synth.status) || (synth.status === "done" && ((await readDraft(cfg.dataDir, id))?.draft.works.length ?? 0) < OLD_WORKS_CAP))) {
      summary.unchanged++;
      continue;
    }
    if (!manualPromising(bundle)) {
      summary.notPromising++;
      continue;
    }
    const hits = proRussianHits(bundle);
    if (hits.length > 0) {
      flagged[id] = { name: bundle.artist.name, slug: state.slug, hits };
      summary.flagged++;
      continue;
    }
    const wiki = bundle.documents.filter((d) => d.kind === "WIKIPEDIA").reduce((n, d) => n + d.text.length, 0);
    queue.push({ id, score: (bundle.candidates.works.length >= MIN_WORKS ? 1e9 : 0) + wiki });
    const next: ManualTaskMeta = { artistId: id, slug: state.slug, name: bundle.artist.name, bundleHash: hash, promptVersion, preparedAt: new Date().toISOString() };
    // an answer to an older bundle or prompt is not an answer to this one, but it is the base of the next
    const old = (await readJson<unknown>(responsePath(cfg.dataDir, id)).catch(() => null)) ?? (synth?.status === "done" ? (await readDraft(cfg.dataDir, id))?.draft ?? null : null);
    if (old) {
      await mkdir(join(dir, "previous"), { recursive: true });
      await writeJsonAtomic(previousPath(cfg.dataDir, id), old);
    }
    await writeFile(taskPath(cfg.dataDir, id), taskText(bundle, next, cfg.dataDir, !!old || (await readJson<unknown>(previousPath(cfg.dataDir, id))) !== null), "utf8");
    await writeJsonAtomic(metaPath(cfg.dataDir, id), next);
    await rm(responsePath(cfg.dataDir, id), { force: true });
    await rm(skipPath(cfg.dataDir, id), { force: true });
    delete flagged[id];
    summary.prepared.push(id);
    if (opts.limit && summary.prepared.length >= opts.limit) break;
  }
  await writeJsonAtomic(flaggedPath, flagged);
  // the most promising first: works in the table, then the longest articles
  const order = new Map(queue.map((q) => [q.id, q.score]));
  summary.prepared.sort((a, b) => order.get(b)! - order.get(a)!);
  return summary;
}

export interface CheckResult {
  ok: boolean;
  issues: string[];
  draft?: AnyDraft;
  skip?: ManualSkip;
  /** Works and whether the first image is the portrait, after `assemble` (what the site would get). */
  works?: number;
  portrait?: boolean;
}

/** Whether the assembled profile meets the rule: a portrait first and at least MIN_WORKS works. */
export function meetsCriteria(bundle: ArtistBundle, draft: AnyDraft, model: string): { works: number; portrait: boolean } {
  const r = assemble(bundle, draft, model);
  const first = draft.photos[0] ? bundle.candidates.photos.find((p) => p.id === draft.photos[0]!.candidateId) : undefined;
  const portrait = !!first && portraitCandidates(bundle).includes(first) && r.input.images[0]?.credit.sourceUrl === first.credit.sourceUrl;
  return { works: r.input.works.length, portrait };
}

/**
 * Checks an answer against the bundle: the schema of the profile, every candidate and document id known, paragraph
 * lengths; then what the site would get. A skip needs a known reason and evidence.
 */
export function checkAnswer(bundle: ArtistBundle, answer: unknown, model: string): CheckResult {
  const issues: string[] = [];
  const profile = bundleProfile(bundle);
  const parsed = draftSchema(profile).safeParse(answer);
  if (!parsed.success) return { ok: false, issues: parsed.error.issues.slice(0, 10).map((i) => `схема: ${i.path.join(".")}: ${i.message}`) };
  const draft = parsed.data;
  const docs = new Set(bundle.documents.map((d) => d.id));
  const c = bundle.candidates;
  const known = (list: { id: string }[], kind: string, ids: (string | null)[]) => {
    const set = new Set(list.map((x) => x.id));
    for (const id of ids) if (id !== null && !set.has(id)) issues.push(`${kind}: немає кандидата «${id}»`);
  };
  known(c.photos, "photos", draft.photos.map((p) => p.candidateId));
  known(c.works, "works", draft.works.map((w) => w.candidateId));
  known(c.music, "music", draft.music.map((m) => m.candidateId));
  known(c.videos, "videos", draft.videos.map((v) => v.candidateId));
  known(c.projects, "projects", draft.projects.map((p) => p.candidateId));
  known(c.links, "links", draft.links.map((l) => l.candidateId));
  const verdicts = new Map(draft.sourceChecks.map((s) => [s.documentId, s.verdict]));
  for (const d of docs) if (!verdicts.has(d)) issues.push(`sourceChecks: немає вердикту для «${d}»`);
  for (const id of verdicts.keys()) if (!docs.has(id)) issues.push(`sourceChecks: немає документа «${id}»`);
  const cited = [
    ...(draft.biography?.paragraphs.flatMap((p) => p.documentIds) ?? []),
    ...draft.projects.flatMap((p) => p.documentIds),
    ...draft.products.flatMap((p) => p.documentIds),
    ...(profile === "arts" ? (draft as ArtsProfileDraft).works.flatMap((w) => w.documentIds) : []),
  ];
  for (const id of new Set(cited)) {
    if (!docs.has(id)) issues.push(`documentIds: немає документа «${id}»`);
    else if (verdicts.get(id) !== "SAME") issues.push(`documentIds: «${id}» цитовано, хоча вердикт ${verdicts.get(id)}`);
  }
  for (const [i, p] of (draft.biography?.paragraphs ?? []).entries()) {
    if (p.documentIds.length === 0) issues.push(`biography.paragraphs.${i}: без documentIds`);
    if (p.text.length > MAX_PARAGRAPH_CHARS) issues.push(`biography.paragraphs.${i}: ${p.text.length} символів (більше ${MAX_PARAGRAPH_CHARS})`);
  }
  const { works, portrait } = meetsCriteria(bundle, draft, model);
  return { ok: issues.length === 0, issues, draft, works, portrait };
}

export function checkSkip(answer: unknown): CheckResult {
  const s = answer as Partial<ManualSkip> | null;
  const issues: string[] = [];
  if (!s || !SKIP_REASONS.includes(s.reason as SkipReason)) issues.push(`reason має бути одним із ${SKIP_REASONS.join(", ")}`);
  if (!s?.evidence || typeof s.evidence !== "string" || s.evidence.trim().length < 10) issues.push("evidence: цитата чи переказ з документа");
  if (!Array.isArray(s?.documentIds)) issues.push("documentIds: масив id документів");
  return issues.length ? { ok: false, issues } : { ok: true, issues, skip: s as ManualSkip };
}

/** `manual-check`: the answer (or skip) of one prepared artist, read from its file. */
export async function checkManual(cfg: Pick<Config, "model" | "dataDir">, id: string): Promise<CheckResult> {
  const meta = await readJson<ManualTaskMeta>(metaPath(cfg.dataDir, id));
  if (!meta) return { ok: false, issues: ["немає завдання (manual-prepare)"] };
  const bundle = await loadBundle(cfg.dataDir, id);
  if (bundleHash(bundle) !== meta.bundleHash) return { ok: false, issues: ["пакет змінився після manual-prepare: підготуйте завдання знову"] };
  const skip = await readJson<unknown>(skipPath(cfg.dataDir, id));
  if (skip !== null) return checkSkip(skip);
  let answer: unknown;
  try {
    answer = await readJson<unknown>(responsePath(cfg.dataDir, id));
  } catch (e) {
    return { ok: false, issues: [`не JSON: ${e instanceof Error ? e.message : String(e)}`] };
  }
  if (answer === null) return { ok: false, issues: ["немає відповіді"] };
  return checkAnswer(bundle, answer, cfg.model);
}

export interface IngestSummary {
  done: string[];
  /** Answered, but the profile would have no portrait or fewer than MIN_WORKS works. */
  criteria: { id: string; works: number; portrait: boolean }[];
  skipped: { id: string; reason: SkipReason }[];
  invalid: { id: string; issues: string[] }[];
  /** The bundle changed after the task was written. */
  stale: string[];
  /** Prepared, not answered yet. */
  waiting: number;
}

/**
 * Records the answers: a valid one that meets the rule becomes a draft (mode `manual`, the configured model, no usage);
 * one that does not, and every skip, are recorded without a draft, so neither the API nor the manual mode takes them
 * again for the same bundle. Invalid answers stay for the pilot to fix. Takes the data-dir lock (via the CLI).
 */
export async function ingestManual(cfg: Pick<Config, "model" | "dataDir">, opts: { ids?: string[] | null; budget?: string | null } = {}): Promise<IngestSummary> {
  const summary: IngestSummary = { done: [], criteria: [], skipped: [], invalid: [], stale: [], waiting: 0 };
  let metas: string[] = [];
  try {
    metas = (await readdir(requestsDir(cfg.dataDir))).filter((f) => f.endsWith(".meta.json")).map((f) => f.slice(0, -".meta.json".length)).sort();
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
  const wanted = opts.ids ? new Set(opts.ids) : null;
  for (const id of metas) {
    const meta = (await readJson<ManualTaskMeta>(metaPath(cfg.dataDir, id)))!;
    if (wanted && !wanted.has(id) && !wanted.has(meta.slug)) continue;
    const state = await readState(id, cfg.dataDir);
    // already recorded for this task (its bundle and prompt), whatever the outcome — also after a newer prompt
    const synth = state?.synthesize;
    if (synth && synth.status !== "PENDING" && synth.bundleHash === meta.bundleHash && synth.promptVersion === meta.promptVersion && synth.model === cfg.model) continue;
    const hasAnswer = (await readJson<unknown>(responsePath(cfg.dataDir, id)).catch(() => "bad")) !== null || (await readJson<unknown>(skipPath(cfg.dataDir, id)).catch(() => "bad")) !== null;
    if (!hasAnswer) {
      summary.waiting++;
      continue;
    }
    const bundle = await loadBundle(cfg.dataDir, id);
    if (bundleHash(bundle) !== meta.bundleHash || state?.collect?.bundleHash !== meta.bundleHash) {
      summary.stale.push(id);
      continue;
    }
    const r = await checkManual(cfg, id);
    if (!r.ok) {
      summary.invalid.push({ id, issues: r.issues });
      continue;
    }
    const at = new Date().toISOString();
    const base = { artist: { id, slug: meta.slug }, bundleHash: meta.bundleHash, promptVersion: meta.promptVersion, requestedModel: cfg.model, effort: null, mode: "manual" as const, usage: [], at, budget: opts.budget ?? undefined };
    if (r.skip) {
      await recordOutcome(cfg.dataDir, { ...base, status: "SKIPPED", error: `${r.skip.reason}: ${r.skip.evidence}`.slice(0, 1000) });
      summary.skipped.push({ id, reason: r.skip.reason });
      continue;
    }
    if (!r.portrait || (r.works ?? 0) < MIN_WORKS) {
      await recordOutcome(cfg.dataDir, { ...base, status: "CRITERIA", error: `робіт ${r.works}, портрет ${r.portrait ? "так" : "ні"}` });
      summary.criteria.push({ id, works: r.works ?? 0, portrait: !!r.portrait });
      continue;
    }
    await recordOutcome(cfg.dataDir, { ...base, status: "OK", draft: r.draft, servedBy: cfg.model });
    summary.done.push(id);
  }
  return summary;
}
