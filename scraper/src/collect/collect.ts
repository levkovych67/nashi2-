import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import type { EnrichmentTarget } from "../backend/types.ts";
import { classifyError, type ClaudeClient } from "../claude/client.ts";
import { usageCost } from "../claude/cost.ts";
import { estimateResearch, needsResearch, readResearch, RESEARCH_MAX_AGE_DAYS, runResearch, writeResearch, type ResearchConfig, type ResearchOutcome } from "../claude/research.ts";
import type { Config } from "../config.ts";
import { disciplinesOf, inDisciplines, primaryDiscipline, profileOf, type Discipline } from "../disciplines.ts";
import { budgetStatus, CAP_SAFETY, capMessage, recordSpend } from "../claude/spend.ts";
import { artistPhotos } from "../sources/artistPhotos.ts";
import { deezerData } from "../sources/deezer.ts";
import { commonsFiles, commonsPhotos } from "../sources/commons.ts";
import { errorMessage, type SourceOptions } from "../sources/fetch.ts";
import { idsFromLinks } from "../sources/ids.ts";
import { itunesData } from "../sources/itunes.ts";
import { musicbrainzData } from "../sources/musicbrainz.ts";
import { soundcloudData } from "../sources/soundcloud.ts";
import { spotifyData } from "../sources/spotify.ts";
import { PORTRAIT_RANK, type ArtistBundle, type ExternalIds, type MusicCandidate, type PhotoCandidate, type SourceError } from "../sources/types.ts";
import { websiteData } from "../sources/website.ts";
import { wikidataIds, wikidataProjects, type WikidataResult } from "../sources/wikidata.ts";
import { chooseWorks, MAX_WORK_CANDIDATES, wikidataWorks, workCandidate, workVideos } from "../sources/wikidataWorks.ts";
import { sourcePlan } from "./plan.ts";
import { wikipediaDocuments } from "../sources/wikipedia.ts";
import { youtubeData } from "../sources/youtube.ts";
import { writeJsonAtomic } from "../store/files.ts";
import { emptyState, readState, writeState, type ArtistState } from "../store/state.ts";

const DAY_MS = 86_400_000;
/** A bundle older than this is collected again. */
export const BUNDLE_MAX_AGE_DAYS = 30;
/** Images of works looked up on Commons per artist (the profile keeps at most 20 photos in all). */
export const MAX_WORK_IMAGES = 15;

export interface CollectOptions extends SourceOptions {
  /** All artists of `targets.json`, to link projects to artists already on the site. */
  targets?: EnrichmentTarget[];
}

const ID_KEYS: (keyof ExternalIds)[] = ["wikidata", "musicbrainz", "deezer", "apple", "spotify", "youtubeChannel", "soundcloud", "bandcamp", "discogs", "commonsCategory", "website"];

/** Stable JSON: object keys sorted at every level. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => [k, canonical(v)]));
  }
  return value;
}

/**
 * SHA-256 of the bundle's canonical JSON without what changes while the sources stay the same: `collectedAt`, the
 * server stamp `artist.enrichment` (new after every export), `artist.status` and the wording of `errors[].message`.
 * A re-collect with the same sources gives the same hash, so no paid synthesis runs again. `runAssemble` checks
 * drafts with this same function. `artist.disciplines` of a musician (`["MUSIC"]`, or none from today's backend) is left
 * out too: the contract change of D-136 alone must not make the 4483 musicians' profiles be paid for again.
 */
export function bundleHash(bundle: ArtistBundle): string {
  const { collectedAt: _c, artist, errors, ...rest } = bundle;
  const { enrichment: _e, status: _s, disciplines: _d, ...identity } = artist;
  const ds = disciplinesOf(artist);
  const stable = { ...rest, artist: profileOf(ds) === "music" ? identity : { ...identity, disciplines: ds }, errors: (errors ?? []).map((e) => ({ source: e.source })) };
  return createHash("sha256").update(JSON.stringify(canonical(stable))).digest("hex");
}

function unique<T>(items: T[], keys: (item: T) => (string | null | undefined)[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const ks = keys(item).filter((k): k is string => !!k);
    if (ks.some((k) => seen.has(k))) return false;
    ks.forEach((k) => seen.add(k));
    return true;
  });
}

function musicKey(m: MusicCandidate): string {
  return `${m.provider}:${m.kind}:${m.externalId}`;
}

/** Photo order for the arts profile: portraits by D-142 priority, then other photos, then images of works. */
function photoOrder(p: PhotoCandidate): number {
  return p.role === "WORK" ? 1000 : (p.rank ?? 100);
}

/**
 * Collects the sources of the artist's disciplines (`sourcePlan`, D-141) into a bundle. Identity comes only from
 * Wikidata, MusicBrainz and the artist's own links. A musician gets exactly the musicians' sources. Never throws.
 */
export async function collect(target: EnrichmentTarget, opts: CollectOptions = {}): Promise<ArtistBundle> {
  const { targets = [], ...sourceOpts } = opts;
  const disciplines = disciplinesOf(target);
  const plan = sourcePlan(disciplines);
  const errors: SourceError[] = [];
  const bundle: ArtistBundle = {
    artist: target,
    collectedAt: new Date((opts.now ?? Date.now)()).toISOString(),
    documents: [],
    candidates: { photos: [], works: [], music: [], videos: [], projects: [], links: [] },
    externalIds: {},
    errors,
  };
  const c = bundle.candidates;

  /** Runs one source; whatever it throws becomes an error entry. */
  const step = async (source: string, fn: () => Promise<void> | void): Promise<void> => {
    try {
      await fn();
    } catch (e) {
      errors.push({ source, message: errorMessage(e) });
    }
  };

  // identity: own links first, Wikidata overrides, MusicBrainz fills the rest
  const links = [...target.links, ...(target.youtubeChannelUrl ? [{ platform: "YOUTUBE", url: target.youtubeChannelUrl }] : [])];
  const ids: ExternalIds = { ...idsFromLinks(links) };
  let wd: WikidataResult | null = null;
  await step("wikidata", async () => {
    if (!target.wikidataId) return;
    wd = await wikidataIds(target.wikidataId, sourceOpts);
    errors.push(...wd.errors);
    ids.wikidata = target.wikidataId;
    for (const key of ID_KEYS) {
      const value = wd[key];
      if (typeof value === "string" && value) ids[key] = value;
    }
    c.projects.push(...wikidataProjects(wd));
  });

  const titles = { uk: (wd as WikidataResult | null)?.sitelinks.uk ?? target.wikiTitle, en: (wd as WikidataResult | null)?.sitelinks.en };
  await step("wikipedia", async () => {
    if (!titles.uk && !titles.en) return;
    const r = await wikipediaDocuments(titles, sourceOpts, { both: plan.wikipediaBoth });
    bundle.documents.push(...r.documents);
    errors.push(...r.errors);
  });

  if (plan.sources.has("musicbrainz")) await step("musicbrainz", async () => {
    if (!ids.musicbrainz) return;
    const r = await musicbrainzData(ids.musicbrainz, sourceOpts);
    for (const [key, value] of Object.entries(r.externalIds) as [keyof ExternalIds, string][]) ids[key] ??= value;
    bundle.documents.push(...r.documents);
    c.links.push(...r.links);
    c.projects.push(...r.projects);
    c.works.push(...r.works);
    errors.push(...r.errors);
  });

  if (plan.profile === "music") {
    await step("commons", async () => {
      const image = (wd as WikidataResult | null)?.image;
      if (!ids.commonsCategory && !image) return;
      const r = await commonsPhotos(ids.commonsCategory, image, sourceOpts);
      c.photos.push(...r.photos);
      errors.push(...r.errors);
    });
  } else {
    await step("commons", async () => {
      const r = await artistPhotos(target.wikidataId, (wd as WikidataResult | null)?.image ?? null, ids.commonsCategory ?? null, plan.sources.has("infobox") ? titles : {}, sourceOpts);
      c.photos.push(...r.photos);
      errors.push(...r.errors);
    });
    await step("works", async () => {
      if (!target.wikidataId) return;
      const r = await wikidataWorks(target.wikidataId, plan.workRelations, disciplines[0]!, sourceOpts);
      errors.push(...r.errors);
      const chosen = chooseWorks(r.works, MAX_WORK_CANDIDATES);
      c.works.push(...chosen.map(workCandidate));
      c.videos.push(...workVideos(chosen));
      const withImage = chosen.filter((w) => w.image).slice(0, MAX_WORK_IMAGES);
      if (withImage.length === 0) return;
      const f = await commonsFiles(withImage.map((w) => w.image), sourceOpts);
      errors.push(...f.errors);
      const workByFile = new Map(withImage.map((w) => [`File:${w.image!}`, w]));
      for (const file of f.files) {
        const w = workByFile.get(file.title);
        if (w) c.photos.push({ ...file.photo, role: "WORK", workId: `work-wd-${w.qid}` });
      }
    });
  }

  if (plan.sources.has("deezer")) await step("deezer", async () => {
    if (!ids.deezer) return;
    const r = await deezerData(ids.deezer, sourceOpts);
    c.music.push(...r.music);
    c.works.push(...r.works);
    c.photos.push(...r.photos);
    errors.push(...r.errors);
  });

  if (plan.sources.has("itunes")) await step("itunes", async () => {
    if (!ids.apple) return;
    const r = await itunesData(ids.apple, sourceOpts);
    c.music.push(...r.music);
    c.works.push(...r.works);
    errors.push(...r.errors);
  });

  await step("youtube", async () => {
    if (!ids.youtubeChannel) return;
    const r = await youtubeData(ids.youtubeChannel, sourceOpts);
    c.videos.push(...r.videos);
    errors.push(...r.errors);
  });

  if (plan.sources.has("soundcloud")) await step("soundcloud", async () => {
    if (!ids.soundcloud) return;
    const r = await soundcloudData(ids.soundcloud, sourceOpts);
    c.music.push(...r.music);
    errors.push(...r.errors);
  });

  if (plan.sources.has("spotify")) await step("spotify", () => {
    if (!ids.spotify) return;
    const r = spotifyData(ids.spotify);
    c.music.push(...r.music);
    errors.push(...r.errors);
  });

  await step("website", async () => {
    if (!ids.website) return;
    const r = await websiteData(ids.website, sourceOpts);
    bundle.documents.push(...r.documents);
    c.photos.push(...(plan.profile === "music" ? r.photos : r.photos.map((p) => ({ ...p, rank: PORTRAIT_RANK.WEBSITE }))));
    errors.push(...r.errors);
  });
  if (plan.profile === "arts") {
    // a music catalogue's picture is the last portrait choice (D-142)
    for (const p of c.photos) if (p.origin === "DEEZER") p.rank = PORTRAIT_RANK.DEEZER;
    c.photos.sort((a, b) => photoOrder(a) - photoOrder(b));
  }

  // projects that are artists on the site get their slug
  const slugByWikidata = new Map(targets.filter((t) => t.wikidataId && t.id !== target.id).map((t) => [t.wikidataId!, t.slug]));
  c.projects = c.projects.map((p) => ({ ...p, musicianSlug: (p.wikidataId && slugByWikidata.get(p.wikidataId)) || null }));

  bundle.externalIds = ids;
  bundle.documents = unique(bundle.documents, (d) => [d.id]);
  c.photos = unique(c.photos, (p) => [p.id, p.url]);
  c.works = unique(c.works, (w) => [w.id, w.url]);
  c.music = unique(c.music, (m) => [m.id, musicKey(m)]);
  c.videos = unique(c.videos, (v) => [v.id, v.youtubeId]);
  c.projects = unique(c.projects, (p) => [p.id, p.wikidataId, p.url]);
  c.links = unique(c.links, (l) => [l.id, l.url]);
  return bundle;
}

export function bundlePath(dataDir: string, id: string): string {
  return join(dataDir, "bundles", `${id}.json`);
}

/** `--research`: web research by Claude for artists with little document text. */
export interface CollectResearchOptions {
  cfg: ResearchConfig & Pick<Config, "confirmUsd">;
  /** Called only when there is someone to research and the estimate passed the guard. */
  client: () => ClaudeClient | Promise<ClaudeClient>;
  /** Go on even when the estimate is above `confirmUsd`. */
  yes?: boolean;
  /** The spend budget research is charged to (D-149); `all` by default. */
  budget?: string;
  /** Hard cap of that budget (`--max-usd`): research stops before a call that could pass it. */
  maxUsd?: number | null;
}

export interface RunCollectOptions extends CollectOptions {
  limit?: number | null;
  /** Artist ids or slugs. */
  ids?: string[] | null;
  /** Only artists whose primary discipline is one of these (`--discipline`). */
  disciplines?: Discipline[] | null;
  /** Collect again even fresh bundles (and, with `research`, research again). */
  force?: boolean;
  research?: CollectResearchOptions | null;
  log?: (message: string) => void;
}

export interface ResearchSummary {
  /** Artists selected for research (little text, no research younger than 90 days). */
  eligible: number;
  estimateUsd: number;
  done: number;
  /** Researched, but nothing verifiable found (or refused, cut off). */
  empty: number;
  /** The API rejected the request (400). */
  failed: number;
  usd: number;
  /** Stopped before the budget's cap (`--max-usd`). */
  capReached?: boolean;
}

export interface CollectSummary {
  processed: number;
  skipped: number;
  withErrors: number;
  errors: number;
  /** `--ids` entries that matched no artist. */
  notFound: string[];
  /** Null without `--research`. */
  research: ResearchSummary | null;
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

async function readBundle(dataDir: string, id: string): Promise<ArtistBundle> {
  return JSON.parse(await readFile(bundlePath(dataDir, id), "utf8")) as ArtistBundle;
}

/** Writes the bundle and points the state's `collect.bundleHash` at it, so synthesis sees the change. */
async function saveBundle(dataDir: string, t: EnrichmentTarget, bundle: ArtistBundle, edit: (state: ArtistState) => void): Promise<void> {
  await writeJsonAtomic(bundlePath(dataDir, t.id), bundle);
  const state = (await readState(t.id, dataDir)) ?? emptyState(t.id, t.slug);
  state.slug = t.slug;
  state.collect = { at: state.collect?.at ?? bundle.collectedAt, bundleHash: bundleHash(bundle), errors: state.collect?.errors ?? bundle.errors.map((e) => `${e.source}: ${e.message}`), disciplines: disciplinesOf(bundle.artist) };
  edit(state);
  await writeState(state, dataDir);
}

const usd = (n: number) => `$${n.toFixed(2)}`;

/**
 * `--research`: researches the selected artists that have a bundle with too little text and no research younger than
 * 90 days (any age with `force`). The estimate goes through the cost guard first; above `confirmUsd` nothing is sent
 * without `yes`. A rejected request (400) is noted in the artist's state and tried again next time; any other API
 * error stops the stage (the next run continues).
 */
async function researchStage(
  selected: EnrichmentTarget[],
  opts: CollectResearchOptions,
  ctx: { dataDir: string; now: () => number; limit?: number | null; force?: boolean; log: (m: string) => void },
): Promise<ResearchSummary> {
  const { dataDir, now, log } = ctx;
  const due: EnrichmentTarget[] = [];
  for (const t of selected) {
    if (!(await exists(bundlePath(dataDir, t.id)))) continue;
    if (!needsResearch(await readBundle(dataDir, t.id))) continue;
    const at = Date.parse((await readResearch(dataDir, t.id))?.at ?? "");
    if (!ctx.force && Number.isFinite(at) && now() - at < RESEARCH_MAX_AGE_DAYS * DAY_MS) continue;
    due.push(t);
  }
  const chosen = ctx.limit ? due.slice(0, ctx.limit) : due;
  const estimate = estimateResearch(chosen.length, opts.cfg);
  const summary: ResearchSummary = { eligible: chosen.length, estimateUsd: estimate.usd, done: 0, empty: 0, failed: 0, usd: 0 };
  if (chosen.length === 0) {
    log("Веб-дослідження: немає митців з малою кількістю тексту, яких ще не досліджено.");
    return summary;
  }
  log(`Веб-дослідження: митців ${chosen.length} (${opts.cfg.model}, effort ${opts.cfg.effort}, web_search і web_fetch до 5 разів). Оцінка: ≈ ${usd(estimate.usd)}.`);
  if (estimate.usd > opts.cfg.confirmUsd && !opts.yes) {
    throw new Error(`Оцінка веб-дослідження ≈ ${usd(estimate.usd)} більша за SCRAPER_CONFIRM_USD (${usd(opts.cfg.confirmUsd)}). Щоб продовжити, додайте --yes або зменште вибір (--limit, --ids).`);
  }
  const client = await opts.client();
  const budget = opts.budget ?? "all";
  const perArtist = estimateResearch(1, opts.cfg).usd * CAP_SAFETY;
  let n = 0;
  for (const t of chosen) {
    n++;
    if (opts.maxUsd != null) {
      const b = await budgetStatus(dataDir, budget, opts.maxUsd);
      if (b.remainingUsd! < perArtist) {
        summary.capReached = true;
        log(capMessage(b, perArtist));
        break;
      }
    }
    const bundle = await readBundle(dataDir, t.id);
    const previous = bundle.documents.find((d) => d.kind === "RESEARCH") ?? null;
    bundle.documents = bundle.documents.filter((d) => d.kind !== "RESEARCH");
    let outcome: Omit<ResearchOutcome, "status"> & { status: ResearchOutcome["status"] | "ERRORED" };
    try {
      outcome = await runResearch(bundle, opts.cfg, client);
    } catch (e) {
      if (classifyError(e) !== "rejected") throw e; // stop: the next run continues with the artists left
      outcome = { status: "ERRORED", document: null, usage: [], facts: 0, dropped: 0, detail: e instanceof Error ? e.message : String(e) };
    }
    // a failed or empty new attempt does not throw away an earlier result
    const document = outcome.document ?? previous;
    if (document) bundle.documents.push(document);
    const at = new Date(now()).toISOString();
    const detail = outcome.detail ? { detail: outcome.detail } : {};
    // a rejected request (400) is not billed and may be our own fault, fixed later: no record, so it is tried again
    if (outcome.status !== "ERRORED") await writeResearch(dataDir, t.id, { at, status: outcome.status, document, facts: outcome.facts, usage: outcome.usage, ...detail });
    await saveBundle(dataDir, t, bundle, (state) => {
      state.research = { at, status: outcome.status, facts: outcome.facts, usage: outcome.usage, ...(outcome.detail ? { error: outcome.detail } : {}) };
    });
    summary.usd += usageCost(outcome.usage);
    await recordSpend(dataDir, [{ at, budget, artistId: t.id, discipline: primaryDiscipline(t), kind: "research", usd: usageCost(outcome.usage) }]);
    if (outcome.status === "OK") summary.done++;
    else if (outcome.status === "ERRORED") summary.failed++;
    else summary.empty++;
    const what = outcome.status === "OK" ? `фактів: ${outcome.facts}` : outcome.status === "EMPTY" ? "перевірюваних фактів не знайдено" : `${outcome.status}${outcome.detail ? ` (${outcome.detail})` : ""}`;
    log(`[дослідження ${n}/${chosen.length}] ${t.name} — ${what}`);
  }
  return summary;
}

/**
 * Collects artists that have no bundle or one older than 30 days (all selected ones with `force`) and writes
 * `bundles/<id>.json` plus the state. A stored research document goes back into a re-collected bundle while the
 * artist still has little text (research is paid for once, not lost on the next collect). With `research`, the
 * research stage follows.
 */
export async function runCollect(targets: EnrichmentTarget[], opts: RunCollectOptions): Promise<CollectSummary> {
  const { limit, ids, disciplines, force, research, log = () => {}, ...sourceOpts } = opts; // only source options go on to the adapters
  const dataDir = sourceOpts.dataDir!;
  const now = sourceOpts.now ?? Date.now;
  const summary: CollectSummary = { processed: 0, skipped: 0, withErrors: 0, errors: 0, notFound: [], research: null };
  const wanted = ids ? new Set(ids) : null;
  if (ids) summary.notFound = ids.filter((id) => !targets.some((t) => t.id === id || t.slug === id));
  const inSelection = targets.filter((t) => inDisciplines(t, disciplines));
  const selected = wanted ? inSelection.filter((t) => wanted.has(t.id) || wanted.has(t.slug)) : inSelection;

  const due: EnrichmentTarget[] = [];
  for (const t of selected) {
    const state = await readState(t.id, dataDir);
    const at = state?.collect ? Date.parse(state.collect.at) : NaN;
    const fresh = Number.isFinite(at) && now() - at < BUNDLE_MAX_AGE_DAYS * DAY_MS && (await exists(bundlePath(dataDir, t.id)));
    if (fresh && !force) summary.skipped++;
    else due.push(t);
  }
  const batch = limit ? due.slice(0, limit) : due;

  let n = 0;
  for (const t of batch) {
    n++;
    log(`[${n}/${batch.length}] ${t.name}`);
    const bundle = await collect(t, { ...sourceOpts, targets });
    const stored = (await readResearch(dataDir, t.id))?.document;
    if (stored && needsResearch(bundle)) bundle.documents.push(stored);
    await writeJsonAtomic(bundlePath(dataDir, t.id), bundle);
    const state = (await readState(t.id, dataDir)) ?? emptyState(t.id, t.slug);
    state.slug = t.slug;
    state.collect = { at: bundle.collectedAt, bundleHash: bundleHash(bundle), errors: bundle.errors.map((e) => `${e.source}: ${e.message}`), disciplines: disciplinesOf(t) };
    await writeState(state, dataDir);
    summary.processed++;
    if (bundle.errors.length > 0) {
      summary.withErrors++;
      summary.errors += bundle.errors.length;
      log(`  помилок джерел: ${bundle.errors.length}`);
    }
  }
  if (research) summary.research = await researchStage(selected, research, { dataDir, now, limit, force, log });
  return summary;
}
