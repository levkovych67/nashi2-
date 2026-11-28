import type { LinkInput } from "../backend/types.ts";
import { buildUrl, errorMessage, fetchSourceJson, type SourceOptions } from "./fetch.ts";
import { idsFromLinks, platformOfUrl } from "./ids.ts";
import { MAX_DOCUMENT_CHARS, type ExternalIds, type LinkCandidate, type ProjectCandidate, type SourceDocument, type SourceError, type WorkCandidate } from "./types.ts";

interface Relation {
  type: string;
  "target-type": string;
  direction?: string;
  begin?: string | null;
  end?: string | null;
  ended?: boolean;
  url?: { resource: string };
  artist?: { id: string; name: string };
}
interface ArtistResponse {
  name?: string;
  disambiguation?: string | null;
  annotation?: string | null;
  relations?: Relation[];
}
interface ReleaseGroupsResponse {
  "release-groups"?: { id: string; title: string; "primary-type"?: string | null; "first-release-date"?: string | null }[];
}

export interface MusicbrainzResult {
  documents: SourceDocument[];
  links: LinkCandidate[];
  projects: ProjectCandidate[];
  works: WorkCandidate[];
  externalIds: Partial<ExternalIds>;
  errors: SourceError[];
}

export const MAX_WORKS = 40;
const SOURCE = "musicbrainz";
const SOURCE_ID = "mb";

/** `1994–2003`, `1994` (same year), `1994–` (no end, not marked ended), `1994–?` (marked ended, end date unknown). */
function years(begin: string | null | undefined, end: string | null | undefined, ended = false): string | null {
  const b = begin?.slice(0, 4);
  const e = end?.slice(0, 4);
  if (b && e) return b === e ? b : `${b}–${e}`;
  if (b) return ended ? `${b}–?` : `${b}–`;
  return e ? `–${e}` : null;
}

function linksOf(relations: Relation[]): LinkCandidate[] {
  const out: LinkCandidate[] = [];
  const seen = new Set<string>();
  for (const r of relations) {
    const url = r["target-type"] === "url" ? r.url?.resource : undefined;
    if (!url || seen.has(url)) continue;
    const platform: LinkInput["platform"] | null = r.type === "official homepage" ? "WEBSITE" : platformOfUrl(url);
    if (!platform) continue;
    seen.add(url);
    out.push({ id: `link-mb-${out.length + 1}`, platform, url, sourceId: SOURCE_ID });
  }
  return out;
}

function projectsOf(relations: Relation[]): ProjectCandidate[] {
  const out: ProjectCandidate[] = [];
  const seen = new Set<string>();
  for (const r of relations) {
    if (r["target-type"] !== "artist" || r.type !== "member of band" || !r.artist) continue;
    // backward: the other artist is a member of this group; forward: this artist belongs to the other group
    const member = r.direction === "backward";
    const key = `${r.artist.id}:${member}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: `project-mb-${r.artist.id}`,
      name: r.artist.name,
      role: member ? "учасник" : null,
      years: years(r.begin, r.end, r.ended),
      url: `https://musicbrainz.org/artist/${r.artist.id}`,
      wikidataId: null,
      sourceId: SOURCE_ID,
    });
  }
  return out;
}

function documentOf(mbid: string, a: ArtistResponse): SourceDocument | null {
  const text = [a.disambiguation, a.annotation].map((s) => s?.trim() ?? "").filter(Boolean).join("\n\n");
  if (!text) return null;
  return {
    id: SOURCE_ID,
    kind: "MUSICBRAINZ",
    title: `MusicBrainz: ${a.name ?? mbid}`,
    url: `https://musicbrainz.org/artist/${mbid}`,
    lang: null,
    license: null,
    text: text.slice(0, MAX_DOCUMENT_CHARS),
  };
}

async function releaseGroups(mbid: string, type: "album" | "single", opts: SourceOptions, errors: SourceError[]): Promise<WorkCandidate[]> {
  const url = buildUrl("https://musicbrainz.org/ws/2/release-group", { artist: mbid, type, limit: 100, fmt: "json" });
  const res = await fetchSourceJson<ReleaseGroupsResponse>(SOURCE, url, opts);
  if ("error" in res) {
    errors.push(res.error);
    return [];
  }
  // oldest first, undated last (stable), so the cap keeps the earliest releases
  const groups = [...(res.data["release-groups"] ?? [])].sort((a, b) => {
    const da = a["first-release-date"] || "9999";
    const db = b["first-release-date"] || "9999";
    return da < db ? -1 : da > db ? 1 : 0;
  });
  return groups.flatMap((g) => {
    if (!g.id || !g.title) return [];
    const year = Number(g["first-release-date"]?.slice(0, 4));
    return [
      {
        id: `work-mb-${g.id}`,
        title: g.title,
        year: Number.isInteger(year) && year > 0 ? year : null,
        type: g["primary-type"] === "Single" ? "SINGLE" : g["primary-type"] === "Album" ? "ALBUM" : "OTHER",
        url: `https://musicbrainz.org/release-group/${g.id}`,
        sourceId: SOURCE_ID,
      } satisfies WorkCandidate,
    ];
  });
}

/**
 * Links, members/groups, albums and singles (at most 40, albums first) and the annotation document of a MusicBrainz artist.
 * The artist lookup's `release-groups` is capped at 25 and untyped, so works come from two browse calls.
 */
export async function musicbrainzData(mbid: string, opts: SourceOptions = {}): Promise<MusicbrainzResult> {
  const result: MusicbrainzResult = { documents: [], links: [], projects: [], works: [], externalIds: {}, errors: [] };
  try {
    const url = buildUrl(`https://musicbrainz.org/ws/2/artist/${encodeURIComponent(mbid)}`, { inc: "url-rels+artist-rels+annotation", fmt: "json" });
    const res = await fetchSourceJson<ArtistResponse>(SOURCE, url, opts);
    if ("error" in res) {
      result.errors.push(res.error);
      return result;
    }
    const artist = res.data;
    const relations = artist.relations ?? [];
    result.links = linksOf(relations);
    result.projects = projectsOf(relations);
    const urlRels = relations.flatMap((r) => (r["target-type"] === "url" && r.url ? [{ platform: r.type === "official homepage" ? "WEBSITE" : "OTHER", url: r.url.resource }] : []));
    result.externalIds = { ...idsFromLinks(urlRels), musicbrainz: mbid };
    const doc = documentOf(mbid, artist);
    if (doc) result.documents.push(doc);

    const albums = await releaseGroups(mbid, "album", opts, result.errors);
    const singles = await releaseGroups(mbid, "single", opts, result.errors);
    result.works = [...albums, ...singles].slice(0, MAX_WORKS);
  } catch (e) {
    result.errors.push({ source: SOURCE, message: errorMessage(e) });
  }
  return result;
}
