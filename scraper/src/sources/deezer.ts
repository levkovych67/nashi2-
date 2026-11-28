import type { Work } from "../backend/types.ts";
import { isValidEmbed } from "./embedIds.ts";
import { buildUrl, errorMessage, fetchSourceJson, type SourceOptions } from "./fetch.ts";
import type { MusicCandidate, PhotoCandidate, SourceError, WorkCandidate } from "./types.ts";

interface DeezerArtist {
  error?: unknown;
  id?: number;
  name?: string;
  link?: string;
  picture_medium?: string;
  picture_xl?: string;
}
interface DeezerList<T> {
  error?: unknown;
  data?: T[];
}
interface DeezerTrack {
  id?: number;
  title?: string;
  link?: string;
}
interface DeezerAlbum {
  id?: number;
  title?: string;
  link?: string;
  release_date?: string;
  record_type?: string;
}

export interface MusicSourceResult {
  music: MusicCandidate[];
  works: WorkCandidate[];
  photos: PhotoCandidate[];
  errors: SourceError[];
}

export const MAX_DEEZER_ITEMS = 20;
const SOURCE = "deezer";
const API = "https://api.deezer.com";

function apiError(url: string, body: { error?: unknown }): SourceError | null {
  if (!body.error) return null;
  const msg = typeof body.error === "object" && body.error && "message" in body.error ? String((body.error as { message: unknown }).message) : "помилка API";
  return { source: SOURCE, message: `${url}: ${msg}` };
}

/** Deezer's own page URL (https, deezer.com host) or the canonical one built from the id. */
function deezerLink(link: string | undefined, kind: "track" | "album", id: string): string {
  try {
    const u = new URL(link ?? "");
    const host = u.hostname.toLowerCase();
    if (u.protocol === "https:" && (host === "deezer.com" || host.endsWith(".deezer.com"))) return u.toString();
  } catch {
    // fall through to the canonical URL
  }
  return `https://www.deezer.com/${kind}/${id}`;
}

function workType(recordType: string | undefined): Work["type"] {
  return recordType === "single" ? "SINGLE" : "ALBUM";
}

function yearOf(date: string | undefined): number | null {
  const y = Number(date?.slice(0, 4));
  return Number.isInteger(y) && y > 0 ? y : null;
}

/** A picture URL for an artist without an image contains an empty hash (`/artist//`). */
function realPicture(url: string | undefined): string | null {
  return url && url.startsWith("https://") && !url.includes("/artist//") ? url : null;
}

/**
 * Deezer artist, top tracks (20), albums (20) and the artist picture. The picture is a candidate only (`storeAllowed=false`,
 * Deezer's terms do not allow re-hosting). Never throws: failures go into `errors`.
 */
export async function deezerData(artistId: string, opts: SourceOptions = {}): Promise<MusicSourceResult> {
  const result: MusicSourceResult = { music: [], works: [], photos: [], errors: [] };
  try {
    if (!/^\d{1,12}$/.test(artistId)) {
      result.errors.push({ source: SOURCE, message: `Некоректний Deezer ID «${artistId}»` });
      return result;
    }
    const artistUrl = `${API}/artist/${artistId}`;
    const pageUrl = `https://www.deezer.com/artist/${artistId}`;
    const push = (c: Omit<MusicCandidate, "sourceId">) => {
      if (isValidEmbed(c.provider, c.kind, c.externalId)) result.music.push({ ...c, sourceId: SOURCE });
    };

    const artist = await fetchSourceJson<DeezerArtist>(SOURCE, artistUrl, opts);
    const artistErr = "error" in artist ? artist.error : apiError(artistUrl, artist.data);
    if (artistErr) result.errors.push(artistErr);
    else if ("data" in artist) {
      const a = artist.data;
      push({ id: `dz-artist-${artistId}`, provider: "DEEZER", kind: "ARTIST", externalId: artistId, title: a.name?.trim() || null, url: pageUrl });
      const picture = realPicture(a.picture_xl);
      if (picture) {
        result.photos.push({
          id: `photo-dz-${artistId}`,
          url: picture,
          thumbUrl: realPicture(a.picture_medium),
          credit: { author: "Deezer", license: null, licenseUrl: null, sourceUrl: pageUrl },
          storeAllowed: false,
          origin: "DEEZER",
          sourceId: SOURCE,
        });
      }
    }

    const topUrl = buildUrl(`${artistUrl}/top`, { limit: MAX_DEEZER_ITEMS });
    const top = await fetchSourceJson<DeezerList<DeezerTrack>>(SOURCE, topUrl, opts);
    const topErr = "error" in top ? top.error : apiError(topUrl, top.data);
    if (topErr) result.errors.push(topErr);
    else if ("data" in top) {
      for (const t of (top.data.data ?? []).slice(0, MAX_DEEZER_ITEMS)) {
        if (t.id === undefined || !t.title) continue;
        const id = String(t.id);
        push({ id: `dz-track-${id}`, provider: "DEEZER", kind: "TRACK", externalId: id, title: t.title, url: deezerLink(t.link, "track", id) });
      }
    }

    const albumsUrl = buildUrl(`${artistUrl}/albums`, { limit: MAX_DEEZER_ITEMS });
    const albums = await fetchSourceJson<DeezerList<DeezerAlbum>>(SOURCE, albumsUrl, opts);
    const albumsErr = "error" in albums ? albums.error : apiError(albumsUrl, albums.data);
    if (albumsErr) result.errors.push(albumsErr);
    else if ("data" in albums) {
      for (const a of (albums.data.data ?? []).slice(0, MAX_DEEZER_ITEMS)) {
        if (a.id === undefined || !a.title) continue;
        const id = String(a.id);
        const url = deezerLink(a.link, "album", id);
        const before = result.music.length;
        push({ id: `dz-album-${id}`, provider: "DEEZER", kind: "ALBUM", externalId: id, title: a.title, url });
        if (result.music.length > before) {
          result.works.push({ id: `work-dz-${id}`, title: a.title, year: yearOf(a.release_date), type: workType(a.record_type), url, sourceId: SOURCE });
        }
      }
    }
  } catch (e) {
    result.errors.push({ source: SOURCE, message: errorMessage(e) });
  }
  return result;
}
