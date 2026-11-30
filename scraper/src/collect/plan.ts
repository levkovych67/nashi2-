import { profileOf, type Discipline, type Profile } from "../disciplines.ts";

export type SourceName =
  | "wikidata"
  | "wikipedia"
  | "musicbrainz"
  | "commons"
  | "deezer"
  | "itunes"
  | "youtube"
  | "soundcloud"
  | "spotify"
  | "website"
  /** Wikidata works by discipline (D-140) with their Commons images and YouTube films. */
  | "works"
  /** The lead (infobox) image of the uk/en article, the third portrait source of D-142. */
  | "infobox";

/** Sources that only make sense for music: catalogues and players. They run only when MUSIC is among the disciplines. */
export const MUSIC_ONLY_SOURCES: readonly SourceName[] = ["musicbrainz", "deezer", "itunes", "soundcloud", "spotify"];
const COMMON_SOURCES: readonly SourceName[] = ["wikidata", "wikipedia", "commons", "youtube", "website"];

/**
 * Wikidata relations whose works belong to a discipline (D-140). Forward `P800` (notable work) is asked for every
 * discipline but music; the others are reverse lookups (`?work P50 person`): author, director, cast member, architect,
 * "designed by", creator. Music works come from MusicBrainz, Deezer and iTunes.
 */
export const WORK_RELATIONS: Record<Discipline, readonly string[]> = {
  MUSIC: [],
  PAINTING: ["P170"],
  SCULPTURE: ["P170"],
  ARCHITECTURE_DESIGN: ["P84", "P287"],
  ACTING: ["P161"],
  DIRECTING: ["P57"],
  LITERATURE: ["P50"],
  DIGITAL_MEDIA: ["P170"],
};

export interface SourcePlan {
  profile: Profile;
  sources: ReadonlySet<SourceName>;
  /** Both the uk and the en article in full (arts); musicians keep "uk, else en". */
  wikipediaBoth: boolean;
  /** Wikidata relations to collect works by (`P800` first); empty for music. */
  workRelations: string[];
}

/**
 * The sources an artist gets (D-141). Only MUSIC alone keeps the musicians' set exactly (so their bundles, and the
 * profiles already paid for, stay as they are). Any other discipline gets the full uk and en articles, Wikidata works
 * and their free images, the infobox portrait, the official site and YouTube; music catalogues only with MUSIC too.
 * No source whose terms forbid scraping (IMDb and the like) is ever used.
 */
export function sourcePlan(disciplines: readonly Discipline[]): SourcePlan {
  const profile = profileOf(disciplines);
  const sources = new Set<SourceName>(COMMON_SOURCES);
  if (disciplines.includes("MUSIC")) for (const s of MUSIC_ONLY_SOURCES) sources.add(s);
  if (profile === "music") return { profile, sources, wikipediaBoth: false, workRelations: [] };
  sources.add("works");
  sources.add("infobox");
  const relations = ["P800"];
  for (const d of disciplines) for (const r of WORK_RELATIONS[d]) if (!relations.includes(r)) relations.push(r);
  return { profile, sources, wikipediaBoth: true, workRelations: relations };
}
