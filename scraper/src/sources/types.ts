import type { EnrichmentTarget, Link, MusicEmbed, Work } from "../backend/types.ts";

/** Hard cap for the text of one source document (characters). */
export const MAX_DOCUMENT_CHARS = 30_000;

export type SourceKind = "WIKIPEDIA" | "MUSICBRAINZ" | "WEBSITE" | "DEEZER" | "ITUNES" | "RESEARCH";

export interface SourceDocument {
  /** Stable id, e.g. `wp-uk`, `wp-en`, `mb`, `site`. */
  id: string;
  kind: SourceKind;
  title: string;
  url: string;
  lang: string | null;
  license: string | null;
  /** At most MAX_DOCUMENT_CHARS characters. */
  text: string;
  /** RESEARCH only: the pages the notes rely on; the biography lists these instead of `url`. */
  sources?: { title: string; url: string }[];
}

export interface PhotoCandidate {
  id: string;
  url: string;
  thumbUrl: string | null;
  credit: { author: string | null; license: string | null; licenseUrl: string | null; sourceUrl: string };
  /** True only for free licenses (same rule as the backend's FreeLicense). */
  storeAllowed: boolean;
  origin: "COMMONS" | "WEBSITE" | "DEEZER" | "SPOTIFY" | "YOUTUBE";
  sourceId: string;
  /**
   * Arts profiles and the portrait mode only (absent in musicians' bundles, whose hashes must not change):
   * the portrait priority of D-142 (`PORTRAIT_RANK`, lower first), `WORK` for an image of one of the artist's works
   * (`workId` names the work candidate), and the Commons "depicts" (P180) Wikidata ids of the file.
   */
  rank?: number;
  role?: "WORK";
  workId?: string;
  depicts?: string[];
}

/** D-142: where a portrait comes from, in the order it is preferred. */
export const PORTRAIT_RANK = { P18: 1, COMMONS_DEPICTS: 2, INFOBOX: 3, WEBSITE: 4, DEEZER: 5, SPOTIFY: 6, YOUTUBE: 7 } as const;
export type PortraitSource = keyof typeof PORTRAIT_RANK;

export interface WorkCandidate {
  id: string;
  title: string;
  year: number | null;
  type: Work["type"];
  url: string | null;
  sourceId: string;
  /** Wikidata works only: the item and how it relates to the artist (`P800`, `P50`, …). */
  wikidataId?: string;
  relations?: string[];
}

export type MusicCandidate = MusicEmbed & { id: string; sourceId: string };

export interface VideoCandidate {
  id: string;
  youtubeId: string;
  title: string;
  publishedAt: string | null;
  sourceId: string;
}

export interface ProjectCandidate {
  id: string;
  name: string;
  role: string | null;
  years: string | null;
  url: string | null;
  wikidataId: string | null;
  /** Set by `collect` when `wikidataId` belongs to an artist already on the site. */
  musicianSlug?: string | null;
  sourceId: string;
}

export interface LinkCandidate {
  id: string;
  platform: Link["platform"];
  url: string;
  sourceId: string;
}

export interface ExternalIds {
  wikidata?: string;
  musicbrainz?: string;
  deezer?: string;
  apple?: string;
  spotify?: string;
  youtubeChannel?: string;
  soundcloud?: string;
  bandcamp?: string;
  discogs?: string;
  commonsCategory?: string;
  website?: string;
}

/** A source that failed or returned nothing. Adapters record these instead of throwing. */
export interface SourceError {
  source: string;
  message: string;
}

export interface ArtistBundle {
  artist: EnrichmentTarget;
  collectedAt: string;
  documents: SourceDocument[];
  candidates: {
    photos: PhotoCandidate[];
    works: WorkCandidate[];
    music: MusicCandidate[];
    videos: VideoCandidate[];
    projects: ProjectCandidate[];
    links: LinkCandidate[];
  };
  externalIds: ExternalIds;
  errors: SourceError[];
}
