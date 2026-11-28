import type { Link } from "../backend/types.ts";
import type { ExternalIds } from "./types.ts";

const SOUNDCLOUD_RESERVED = new Set([
  "discover", "you", "stream", "search", "pages", "charts", "upload", "settings", "tags", "messages", "notifications",
  "terms-of-use", "jobs", "player", "on", "mobile", "feed", "popular", "people", "logout", "login", "creators", "imprint", "community-guidelines",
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

function hostIn(url: URL, hosts: string[]): boolean {
  return hosts.includes(url.hostname.toLowerCase());
}

/** Index of `artist` when it is the first path segment or follows a locale prefix (`intl-uk`, `en`); embeds and other shapes give -1. */
function artistIndex(seg: string[]): number {
  if (seg[0] === "artist") return 0;
  return seg[1] === "artist" && /^(intl-)?[a-z]{2}(-[a-z]{2})?$/i.test(seg[0] ?? "") ? 1 : -1;
}

/**
 * The id this URL identifies, if it is a known artist/channel/user page. Identity comes from URLs only, never from names.
 * Hosts are matched exactly: short links (`on.soundcloud.com`, `youtu.be`) and embeds (`w.soundcloud.com`, `/embed/`,
 * `embed.music.apple.com`, `widget.deezer.com`) yield no id rather than a wrong one.
 */
function idOf(url: URL): Partial<ExternalIds> {
  const seg = segments(url);
  if (hostIn(url, ["open.spotify.com", "spotify.com", "www.spotify.com"])) {
    const i = artistIndex(seg);
    const id = i >= 0 ? seg[i + 1] : undefined;
    return id && /^[A-Za-z0-9]{22}$/.test(id) ? { spotify: id } : {};
  }
  if (hostIn(url, ["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"])) {
    const id = seg[0] === "channel" ? seg[1] : undefined;
    return id && /^UC[A-Za-z0-9_-]{22}$/.test(id) ? { youtubeChannel: id } : {};
  }
  if (hostIn(url, ["soundcloud.com", "www.soundcloud.com", "m.soundcloud.com"])) {
    const user = seg[0];
    return user && !SOUNDCLOUD_RESERVED.has(user.toLowerCase()) && /^[A-Za-z0-9_-]+$/.test(user) ? { soundcloud: user } : {};
  }
  if (hostIn(url, ["deezer.com", "www.deezer.com"])) {
    const i = artistIndex(seg);
    const id = i >= 0 ? seg[i + 1] : undefined;
    return id && /^\d+$/.test(id) ? { deezer: id } : {};
  }
  if (hostIn(url, ["music.apple.com", "itunes.apple.com"])) {
    const i = artistIndex(seg);
    const id = i >= 0 ? seg[seg.length - 1] : undefined;
    return id && seg.length > i + 1 && /^\d+$/.test(id) ? { apple: id } : {};
  }
  if (hostIs(url, "bandcamp.com")) {
    const host = url.hostname.toLowerCase();
    const sub = host.slice(0, -".bandcamp.com".length);
    return host.endsWith(".bandcamp.com") && sub !== "www" && /^[a-z0-9-]+$/.test(sub) ? { bandcamp: sub } : {};
  }
  if (hostIn(url, ["musicbrainz.org", "www.musicbrainz.org"])) {
    const id = seg[0] === "artist" ? seg[1] : undefined;
    return id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? { musicbrainz: id.toLowerCase() } : {};
  }
  if (hostIn(url, ["wikidata.org", "www.wikidata.org", "m.wikidata.org"])) {
    const id = seg[0] === "wiki" || seg[0] === "entity" ? seg[1] : undefined;
    return id && /^Q\d+$/.test(id) ? { wikidata: id } : {};
  }
  if (hostIn(url, ["discogs.com", "www.discogs.com"])) {
    const m = seg[0] === "artist" ? seg[1]?.match(/^(\d+)(?:-.*)?$/) : null;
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
  if (["x.com", "www.x.com", "m.x.com", "mobile.x.com", "twitter.com", "www.twitter.com", "mobile.twitter.com"].includes(host)) return "X";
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
