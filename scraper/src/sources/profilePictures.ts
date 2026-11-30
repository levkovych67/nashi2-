import { isValidEmbed } from "./embedIds.ts";
import { buildUrl, errorMessage, fetchSourceJson, type SourceOptions } from "./fetch.ts";
import { PORTRAIT_RANK, type PhotoCandidate, type SourceError } from "./types.ts";

/**
 * Profile pictures of a musician on music services, the last portrait choices of D-142. They are links only
 * (`storeAllowed: false`): the services' terms do not let us keep a copy. Each is found by the id from Wikidata or the
 * artist's own links, never by name. Never throws.
 */

interface OEmbed {
  thumbnail_url?: string;
  title?: string;
}

function httpsOrNull(raw: string | undefined): string | null {
  try {
    const u = new URL(raw ?? "");
    return u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** The artist picture Spotify's public oEmbed endpoint gives for the artist page. */
export async function spotifyPicture(artistId: string, opts: SourceOptions = {}): Promise<{ photo: PhotoCandidate | null; errors: SourceError[] }> {
  const source = "spotify";
  if (!isValidEmbed("SPOTIFY", "ARTIST", artistId)) return { photo: null, errors: [{ source, message: `Некоректний Spotify ID «${artistId}»` }] };
  try {
    const page = `https://open.spotify.com/artist/${artistId}`;
    const res = await fetchSourceJson<OEmbed>(source, buildUrl("https://open.spotify.com/oembed", { url: page }), opts);
    if ("error" in res) return { photo: null, errors: [res.error] };
    const url = httpsOrNull(res.data.thumbnail_url);
    if (!url) return { photo: null, errors: [] };
    return {
      photo: { id: `photo-sp-${artistId}`, url, thumbUrl: url, credit: { author: "Spotify", license: null, licenseUrl: null, sourceUrl: page }, storeAllowed: false, origin: "SPOTIFY", sourceId: source, rank: PORTRAIT_RANK.SPOTIFY },
      errors: [],
    };
  } catch (e) {
    return { photo: null, errors: [{ source, message: errorMessage(e) }] };
  }
}

interface ChannelsResponse {
  items?: { snippet?: { title?: string; thumbnails?: Record<string, { url?: string } | undefined> } }[];
}

/**
 * The channel picture from the YouTube Data API (`channels.list`, 1 quota unit). Only with `YOUTUBE_API_KEY`: the key
 * goes in a header, never in the URL, so it never reaches the cache files. Without a key the step is skipped.
 */
export async function youtubeChannelPicture(channelId: string, apiKey: string | null, opts: SourceOptions = {}): Promise<{ photo: PhotoCandidate | null; errors: SourceError[] }> {
  const source = "youtube-api";
  if (!apiKey) return { photo: null, errors: [] };
  if (!/^UC[A-Za-z0-9_-]{22}$/.test(channelId)) return { photo: null, errors: [{ source, message: `Некоректний ID каналу «${channelId}»` }] };
  try {
    const url = buildUrl("https://www.googleapis.com/youtube/v3/channels", { part: "snippet", id: channelId });
    const res = await fetchSourceJson<ChannelsResponse>(source, url, { ...opts, headers: { "x-goog-api-key": apiKey } });
    if ("error" in res) return { photo: null, errors: [res.error] };
    const thumbs = res.data.items?.[0]?.snippet?.thumbnails ?? {};
    const big = httpsOrNull(thumbs.high?.url ?? thumbs.medium?.url ?? thumbs.default?.url);
    if (!big) return { photo: null, errors: [] };
    const page = `https://www.youtube.com/channel/${channelId}`;
    return {
      photo: { id: `photo-yt-${channelId}`, url: big, thumbUrl: httpsOrNull(thumbs.medium?.url) ?? big, credit: { author: "YouTube", license: null, licenseUrl: null, sourceUrl: page }, storeAllowed: false, origin: "YOUTUBE", sourceId: "youtube", rank: PORTRAIT_RANK.YOUTUBE },
      errors: [],
    };
  } catch (e) {
    return { photo: null, errors: [{ source, message: errorMessage(e) }] };
  }
}
