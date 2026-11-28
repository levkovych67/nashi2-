import type { Work } from "../backend/types.ts";
import type { MusicSourceResult } from "./deezer.ts";
import { isValidEmbed } from "./embedIds.ts";
import { buildUrl, errorMessage, fetchSourceJson, type SourceOptions } from "./fetch.ts";
import type { SourceError } from "./types.ts";

interface ItunesItem {
  wrapperType?: string;
  collectionId?: number;
  trackId?: number;
  collectionName?: string;
  trackName?: string;
  collectionViewUrl?: string;
  trackViewUrl?: string;
  releaseDate?: string;
}
interface ItunesResponse {
  results?: ItunesItem[];
}

export const MAX_ITUNES_ITEMS = 20;
const SOURCE = "itunes";
const COUNTRIES = ["ua", "us"] as const;

/** Drops tracking parameters (`uo`); the link stays a plain Apple Music page. */
function cleanUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") return null;
    url.searchParams.delete("uo");
    return url.toString();
  } catch {
    return null;
  }
}

function yearOf(date: string | undefined): number | null {
  const y = Number(date?.slice(0, 4));
  return Number.isInteger(y) && y > 0 ? y : null;
}

async function lookup(artistId: string, entity: "album" | "song", wrapper: "collection" | "track", opts: SourceOptions, errors: SourceError[]): Promise<ItunesItem[]> {
  let lastError: SourceError | null = null;
  for (const country of COUNTRIES) {
    const url = buildUrl("https://itunes.apple.com/lookup", { id: artistId, entity, limit: MAX_ITUNES_ITEMS, country });
    const res = await fetchSourceJson<ItunesResponse>(SOURCE, url, opts);
    if ("error" in res) {
      lastError = res.error;
      continue;
    }
    const items = (res.data.results ?? []).filter((r) => r.wrapperType === wrapper).slice(0, MAX_ITUNES_ITEMS);
    if (items.length > 0) return items;
  }
  if (lastError) errors.push(lastError);
  return [];
}

/**
 * Apple Music albums and tracks of an iTunes artist id (storefront `ua`, then `us` when empty).
 * Albums have `externalId` = collectionId, tracks `collectionId:trackId`. Never throws.
 */
export async function itunesData(artistId: string, opts: SourceOptions = {}): Promise<MusicSourceResult> {
  const result: MusicSourceResult = { music: [], works: [], photos: [], errors: [] };
  try {
    if (!/^\d{1,12}$/.test(artistId)) {
      result.errors.push({ source: SOURCE, message: `Некоректний Apple ID «${artistId}»` });
      return result;
    }
    for (const a of await lookup(artistId, "album", "collection", opts, result.errors)) {
      const url = cleanUrl(a.collectionViewUrl);
      if (a.collectionId === undefined || !a.collectionName || !url) continue;
      const id = String(a.collectionId);
      if (!isValidEmbed("APPLE_MUSIC", "ALBUM", id)) continue;
      result.music.push({ id: `it-album-${id}`, provider: "APPLE_MUSIC", kind: "ALBUM", externalId: id, title: a.collectionName, url, sourceId: SOURCE });
      const type: Work["type"] = /- single$/i.test(a.collectionName) ? "SINGLE" : "ALBUM";
      result.works.push({ id: `work-it-${id}`, title: a.collectionName, year: yearOf(a.releaseDate), type, url, sourceId: SOURCE });
    }
    for (const t of await lookup(artistId, "song", "track", opts, result.errors)) {
      const url = cleanUrl(t.trackViewUrl);
      if (t.collectionId === undefined || t.trackId === undefined || !t.trackName || !url) continue;
      const id = `${t.collectionId}:${t.trackId}`;
      if (!isValidEmbed("APPLE_MUSIC", "TRACK", id)) continue;
      result.music.push({ id: `it-track-${t.collectionId}-${t.trackId}`, provider: "APPLE_MUSIC", kind: "TRACK", externalId: id, title: t.trackName, url, sourceId: SOURCE });
    }
  } catch (e) {
    result.errors.push({ source: SOURCE, message: errorMessage(e) });
  }
  return result;
}
