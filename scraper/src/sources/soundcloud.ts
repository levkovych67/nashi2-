import { isValidEmbed } from "./embedIds.ts";
import { buildUrl, errorMessage, fetchSourceJson, type SourceOptions } from "./fetch.ts";
import type { MusicCandidate, SourceError } from "./types.ts";

interface OEmbed {
  title?: string;
}

const SOURCE = "soundcloud";

/** A SoundCloud user page that exists (oEmbed answers 200) as an ARTIST embed candidate; otherwise nothing. Never throws. */
export async function soundcloudData(user: string, opts: SourceOptions = {}): Promise<{ music: MusicCandidate[]; errors: SourceError[] }> {
  try {
    const slug = user.trim().toLowerCase();
    if (!isValidEmbed("SOUNDCLOUD", "ARTIST", slug)) return { music: [], errors: [{ source: SOURCE, message: `Некоректний SoundCloud користувач «${user}»` }] };
    const page = `https://soundcloud.com/${slug}`;
    const res = await fetchSourceJson<OEmbed>(SOURCE, buildUrl("https://soundcloud.com/oembed", { format: "json", url: page }), opts);
    if ("error" in res) return { music: [], errors: [res.error] };
    const title = res.data.title?.trim() || null;
    return { music: [{ id: `sc-artist-${slug}`, provider: "SOUNDCLOUD", kind: "ARTIST", externalId: slug, title, url: page, sourceId: SOURCE }], errors: [] };
  } catch (e) {
    return { music: [], errors: [{ source: SOURCE, message: errorMessage(e) }] };
  }
}
