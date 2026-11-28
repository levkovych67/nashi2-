import { errorMessage, fetchSourceText, type SourceOptions } from "./fetch.ts";
import { collapseWhitespace, decodeXmlEntities } from "./text.ts";
import type { SourceError, VideoCandidate } from "./types.ts";

export { decodeXmlEntities };

export const MAX_VIDEOS = 15;
const SOURCE = "youtube";

export interface FeedEntry {
  videoId: string;
  title: string;
  publishedAt: string | null;
}

function tag(xml: string, name: string): string | null {
  const m = xml.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`));
  if (!m) return null;
  const raw = m[1]!.trim();
  const cdata = raw.match(/^<!\[CDATA\[([\s\S]*)\]\]>$/);
  return cdata ? cdata[1]! : decodeXmlEntities(raw);
}

/** Entries of a YouTube channel Atom feed (video id, title with entities decoded, publish date). Ids are not validated here. */
export function parseFeedEntries(xml: string): FeedEntry[] {
  const out: FeedEntry[] = [];
  for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const entry = m[1]!;
    const videoId = tag(entry, "yt:videoId");
    const title = tag(entry, "title");
    if (!videoId || title === null) continue;
    out.push({ videoId: videoId.trim(), title: collapseWhitespace(title), publishedAt: tag(entry, "published")?.trim() || null });
  }
  return out;
}

/** The newest videos (at most 15) of a channel from its public RSS feed. `#shorts` titles are skipped. Never throws. */
export async function youtubeData(channelId: string, opts: SourceOptions = {}): Promise<{ videos: VideoCandidate[]; errors: SourceError[] }> {
  try {
    if (!/^UC[A-Za-z0-9_-]{22}$/.test(channelId)) return { videos: [], errors: [{ source: SOURCE, message: `Некоректний ID каналу «${channelId}»` }] };
    const res = await fetchSourceText(SOURCE, `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`, opts, { accept: "application/atom+xml, application/xml, text/xml" });
    if ("error" in res) return { videos: [], errors: [res.error] };
    const videos: VideoCandidate[] = [];
    const seen = new Set<string>();
    for (const e of parseFeedEntries(res.text)) {
      if (videos.length >= MAX_VIDEOS) break;
      if (!/^[A-Za-z0-9_-]{11}$/.test(e.videoId) || seen.has(e.videoId) || !e.title || /#shorts/i.test(e.title)) continue;
      seen.add(e.videoId);
      videos.push({ id: `yt-${e.videoId}`, youtubeId: e.videoId, title: e.title, publishedAt: e.publishedAt, sourceId: SOURCE });
    }
    return { videos, errors: [] };
  } catch (e) {
    return { videos: [], errors: [{ source: SOURCE, message: errorMessage(e) }] };
  }
}
