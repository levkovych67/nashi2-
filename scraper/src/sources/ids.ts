import type { Link } from "../backend/types.ts";
import type { ExternalIds } from "./types.ts";

const SOUNDCLOUD_RESERVED = new Set([
  "discover", "you", "stream", "search", "pages", "charts", "upload", "settings", "tags", "messages", "notifications",
  "terms-of-use", "jobs", "mobile", "feed", "popular", "people", "logout", "login", "creators", "imprint", "community-guidelines",
]);

function parseUrl(raw: string): URL | null {
  try {
    const url = new URL(raw.trim());
    return url.protocol === "http:" || url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

function hostIs(url: URL, domain: string): boolean {
  const host = url.hostname.toLowerCase();
  return host === domain || host.endsWith(`.${domain}`);
}

function segments(url: URL): string[] {
  return url.pathname.split("/").filter(Boolean).map((s) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  });
}

/** The id this URL identifies, if it is a known artist/channel/user page. Identity comes from URLs only, never from names. */
function idOf(url: URL): Partial<ExternalIds> {
  const seg = segments(url);
  if (hostIs(url, "spotify.com")) {
    const i = seg.indexOf("artist");
    const id = i >= 0 ? seg[i + 1] : undefined;
    return id && /^[A-Za-z0-9]{22}$/.test(id) ? { spotify: id } : {};
  }
  if (hostIs(url, "youtube.com")) {
    const id = seg[0] === "channel" ? seg[1] : undefined;
    return id && /^UC[A-Za-z0-9_-]{22}$/.test(id) ? { youtubeChannel: id } : {};
  }
  if (hostIs(url, "soundcloud.com")) {
    const user = seg[0];
    return user && !SOUNDCLOUD_RESERVED.has(user.toLowerCase()) && /^[A-Za-z0-9_-]+$/.test(user) ? { soundcloud: user } : {};
  }
  if (hostIs(url, "deezer.com")) {
    const i = seg.indexOf("artist");
    const id = i >= 0 ? seg[i + 1] : undefined;
    return id && /^\d+$/.test(id) ? { deezer: id } : {};
  }
  if (url.hostname.toLowerCase() === "music.apple.com" || url.hostname.toLowerCase() === "itunes.apple.com") {
    const i = seg.indexOf("artist");
    const id = i >= 0 ? seg[seg.length - 1] : undefined;
    return i >= 0 && id && /^\d+$/.test(id) ? { apple: id } : {};
  }
  if (hostIs(url, "bandcamp.com")) {
    const sub = url.hostname.toLowerCase().slice(0, -".bandcamp.com".length);
    return sub && url.hostname.toLowerCase().endsWith(".bandcamp.com") && sub !== "www" && /^[a-z0-9-]+$/.test(sub) ? { bandcamp: sub } : {};
  }
  if (hostIs(url, "musicbrainz.org")) {
    const id = seg[0] === "artist" ? seg[1] : undefined;
    return id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? { musicbrainz: id.toLowerCase() } : {};
  }
  if (hostIs(url, "wikidata.org")) {
    const id = seg[0] === "wiki" ? seg[1] : seg[0] === "entity" ? seg[1] : undefined;
    return id && /^Q\d+$/.test(id) ? { wikidata: id } : {};
  }
  if (hostIs(url, "discogs.com")) {
    const i = seg.indexOf("artist");
    const m = i >= 0 ? seg[i + 1]?.match(/^(\d+)(?:-.*)?$/) : null;
    return m ? { discogs: m[1]! } : {};
  }
  return {};
}

/** Platform of a link by its host, or `null` when we do not keep links to that site. */
export function platformOfUrl(raw: string): Link["platform"] | null {
  const url = parseUrl(raw);
  if (!url) return null;
  const host = url.hostname.toLowerCase();
  if (host === "music.youtube.com") return "YOUTUBE_MUSIC";
  if (hostIs(url, "youtube.com") || host === "youtu.be") return "YOUTUBE";
  if (hostIs(url, "spotify.com")) return "SPOTIFY";
  if (host === "music.apple.com" || host === "itunes.apple.com") return "APPLE_MUSIC";
  if (hostIs(url, "deezer.com")) return "DEEZER";
  if (hostIs(url, "soundcloud.com")) return "SOUNDCLOUD";
  if (hostIs(url, "bandcamp.com")) return "BANDCAMP";
  if (hostIs(url, "wikipedia.org")) return "WIKIPEDIA";
  if (hostIs(url, "instagram.com")) return "INSTAGRAM";
  if (hostIs(url, "facebook.com") || host === "fb.com") return "FACEBOOK";
  if (hostIs(url, "tiktok.com")) return "TIKTOK";
  if (host === "t.me" || host === "telegram.me") return "TELEGRAM";
  if (host === "x.com" || host === "twitter.com" || host === "www.twitter.com" || host === "www.x.com") return "X";
  return null;
}

/** External ids from an artist's own links (used for artists without Wikidata). The first id per platform wins; garbage is ignored. */
export function idsFromLinks(links: { platform: string; url: string }[]): Partial<ExternalIds> {
  const out: Partial<ExternalIds> = {};
  for (const link of links) {
    const url = typeof link.url === "string" ? parseUrl(link.url) : null;
    if (!url) continue;
    for (const [key, value] of Object.entries(idOf(url)) as [keyof ExternalIds, string][]) {
      out[key] ??= value;
    }
    if (link.platform === "WEBSITE") out.website ??= url.href;
  }
  return out;
}
