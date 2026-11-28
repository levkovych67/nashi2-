import { createHash } from "node:crypto";
import { stat } from "node:fs/promises";
import { join } from "node:path";
import type { EnrichmentTarget } from "../backend/types.ts";
import { deezerData } from "../sources/deezer.ts";
import { commonsPhotos } from "../sources/commons.ts";
import { errorMessage, type SourceOptions } from "../sources/fetch.ts";
import { idsFromLinks } from "../sources/ids.ts";
import { itunesData } from "../sources/itunes.ts";
import { musicbrainzData } from "../sources/musicbrainz.ts";
import { soundcloudData } from "../sources/soundcloud.ts";
import { spotifyData } from "../sources/spotify.ts";
import type { ArtistBundle, ExternalIds, MusicCandidate, SourceError } from "../sources/types.ts";
import { websiteData } from "../sources/website.ts";
import { wikidataIds, wikidataProjects, type WikidataResult } from "../sources/wikidata.ts";
import { wikipediaDocuments } from "../sources/wikipedia.ts";
import { youtubeData } from "../sources/youtube.ts";
import { writeJsonAtomic } from "../store/files.ts";
import { emptyState, readState, writeState } from "../store/state.ts";

const DAY_MS = 86_400_000;
/** A bundle older than this is collected again. */
export const BUNDLE_MAX_AGE_DAYS = 30;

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

/** SHA-256 of the bundle's canonical JSON without `collectedAt`, so a re-run with the same sources gives the same hash. */
export function bundleHash(bundle: ArtistBundle): string {
  const { collectedAt: _ignored, ...rest } = bundle;
  return createHash("sha256").update(JSON.stringify(canonical(rest))).digest("hex");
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

/** Collects every source for one artist into a bundle. Identity comes only from Wikidata, MusicBrainz and the artist's own links. Never throws. */
export async function collect(target: EnrichmentTarget, opts: CollectOptions = {}): Promise<ArtistBundle> {
  const { targets = [], ...sourceOpts } = opts;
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

  await step("wikipedia", async () => {
    const titles = { uk: wd?.sitelinks.uk ?? target.wikiTitle, en: wd?.sitelinks.en };
    if (!titles.uk && !titles.en) return;
    const r = await wikipediaDocuments(titles, sourceOpts);
    bundle.documents.push(...r.documents);
    errors.push(...r.errors);
  });

  await step("musicbrainz", async () => {
    if (!ids.musicbrainz) return;
    const r = await musicbrainzData(ids.musicbrainz, sourceOpts);
    for (const [key, value] of Object.entries(r.externalIds) as [keyof ExternalIds, string][]) ids[key] ??= value;
    bundle.documents.push(...r.documents);
    c.links.push(...r.links);
    c.projects.push(...r.projects);
    c.works.push(...r.works);
    errors.push(...r.errors);
  });

  await step("commons", async () => {
    const image = (wd as WikidataResult | null)?.image;
    if (!ids.commonsCategory && !image) return;
    const r = await commonsPhotos(ids.commonsCategory, image, sourceOpts);
    c.photos.push(...r.photos);
    errors.push(...r.errors);
  });

  await step("deezer", async () => {
    if (!ids.deezer) return;
    const r = await deezerData(ids.deezer, sourceOpts);
    c.music.push(...r.music);
    c.works.push(...r.works);
    c.photos.push(...r.photos);
    errors.push(...r.errors);
  });

  await step("itunes", async () => {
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

  await step("soundcloud", async () => {
    if (!ids.soundcloud) return;
    const r = await soundcloudData(ids.soundcloud, sourceOpts);
    c.music.push(...r.music);
    errors.push(...r.errors);
  });

  await step("spotify", () => {
    if (!ids.spotify) return;
    const r = spotifyData(ids.spotify);
    c.music.push(...r.music);
    errors.push(...r.errors);
  });

  await step("website", async () => {
    if (!ids.website) return;
    const r = await websiteData(ids.website, sourceOpts);
    bundle.documents.push(...r.documents);
    c.photos.push(...r.photos);
    errors.push(...r.errors);
  });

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

export interface RunCollectOptions extends CollectOptions {
  limit?: number | null;
  /** Artist ids or slugs. */
  ids?: string[] | null;
  force?: boolean;
  log?: (message: string) => void;
}

export interface CollectSummary {
  processed: number;
  skipped: number;
  withErrors: number;
  errors: number;
  /** `--ids` entries that matched no artist. */
  notFound: string[];
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

/** Collects artists that have no bundle or one older than 30 days (all selected ones with `force`) and writes `bundles/<id>.json` plus the state. */
export async function runCollect(targets: EnrichmentTarget[], opts: RunCollectOptions): Promise<CollectSummary> {
  const { limit, ids, force, log = () => {}, ...sourceOpts } = opts; // only source options go on to the adapters
  const dataDir = sourceOpts.dataDir!;
  const now = sourceOpts.now ?? Date.now;
  const summary: CollectSummary = { processed: 0, skipped: 0, withErrors: 0, errors: 0, notFound: [] };
  const wanted = ids ? new Set(ids) : null;
  if (ids) summary.notFound = ids.filter((id) => !targets.some((t) => t.id === id || t.slug === id));
  const selected = wanted ? targets.filter((t) => wanted.has(t.id) || wanted.has(t.slug)) : targets;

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
    await writeJsonAtomic(bundlePath(dataDir, t.id), bundle);
    const state = (await readState(t.id, dataDir)) ?? emptyState(t.id, t.slug);
    state.slug = t.slug;
    state.collect = { at: bundle.collectedAt, bundleHash: bundleHash(bundle), errors: bundle.errors.map((e) => `${e.source}: ${e.message}`) };
    await writeState(state, dataDir);
    summary.processed++;
    if (bundle.errors.length > 0) {
      summary.withErrors++;
      summary.errors += bundle.errors.length;
      log(`  помилок джерел: ${bundle.errors.length}`);
    }
  }
  return summary;
}
