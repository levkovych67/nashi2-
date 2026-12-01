import type { EnrichmentTarget, Work } from "../backend/types.ts";
import { WORK_RELATIONS } from "../collect/plan.ts";
import { disciplinesOf } from "../disciplines.ts";
import { artistPhotos } from "../sources/artistPhotos.ts";
import { commonsFiles } from "../sources/commons.ts";
import { deezerData } from "../sources/deezer.ts";
import type { SourceOptions } from "../sources/fetch.ts";
import { idsFromLinks } from "../sources/ids.ts";
import { spotifyPicture, youtubeChannelPicture } from "../sources/profilePictures.ts";
import { PORTRAIT_RANK, type ExternalIds, type PhotoCandidate, type PortraitSource, type SourceError, type WorkCandidate } from "../sources/types.ts";
import { websiteData } from "../sources/website.ts";
import { wikidataIds, type WikidataResult } from "../sources/wikidata.ts";
import { chooseWorks, wikidataWorks } from "../sources/wikidataWorks.ts";
import { MAX_ITEMS } from "../assemble/schema.ts";
import { toImage, type PortraitOverlay } from "./overlay.ts";

/** Musicians' works on Wikidata beyond notable works: as performer (P175) and composer (P86). */
const MUSIC_RELATIONS = ["P800", "P175", "P86"];
/** Free images of works added next to the portrait (not for music: album covers are not free). */
const MAX_WORK_IMAGES = MAX_ITEMS - 1;

const SOURCE_BY_RANK = Object.fromEntries(Object.entries(PORTRAIT_RANK).map(([k, v]) => [v, k as PortraitSource])) as Record<number, PortraitSource>;

export interface FindOptions extends SourceOptions {
  /** Work candidates already collected for the artist (its bundle), minus sources the draft judged not about the artist. */
  bundleWorks?: WorkCandidate[];
  youtubeApiKey?: string | null;
  now?: () => number;
}

const titleKey = (title: string) => title.replace(/\s+/g, " ").trim().toLowerCase();

/** Name words too common to tell an artist's page from any other. */
const COMMON_WORDS = new Set(["band", "group", "гурт", "група", "ансамбль", "оркестр", "official", "офіційний", "music", "музика"]);
const words = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/**
 * Whether a page names the artist: some word of the page starts with the stem of a word of the name (Cyrillic, so any
 * case form counts) or of the slug (the Latin spelling). Words under 4 letters and common words do not count. A site
 * whose domain lapsed and now sells something else does not name the artist, so its og:image is no portrait.
 */
export function mentionsArtist(text: string, artist: Pick<EnrichmentTarget, "name" | "slug">): boolean {
  const stems = [...words(artist.name), ...artist.slug.split("-")]
    .filter((w) => w.length >= 4 && !/^\d+$/.test(w) && !COMMON_WORDS.has(w))
    .map((w) => w.slice(0, Math.max(4, w.length - 2)));
  if (stems.length === 0) return true; // nothing to check by: keep the old behaviour
  const page = words(text);
  return page.some((w) => stems.some((s) => w.startsWith(s)));
}

/** Works by year (undated last), albums before singles for music, without repeated titles, at most 20. */
function orderWorks(works: Work[]): Work[] {
  const seen = new Set<string>();
  const unique = works.filter((w) => {
    const k = titleKey(w.title);
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return unique.slice(0, MAX_ITEMS).sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999));
}

/**
 * The portrait-and-works mode for one artist (D-143), without Claude: the portrait by the order of D-142 — Wikidata
 * P18, a file of the artist's Commons category that depicts them (P180), the infobox of the uk/en article, the official
 * site's og:image, and for musicians the Deezer, Spotify and YouTube channel pictures — stopping at the first found;
 * works from Wikidata by discipline (and, for musicians, the catalogues' works already collected and Deezer albums);
 * free images of works. Identity only by ids (Wikidata, the artist's links), never by name. Never throws.
 */
export async function findPortraitAndWorks(target: EnrichmentTarget, opts: FindOptions = {}): Promise<PortraitOverlay> {
  const { bundleWorks = [], youtubeApiKey = null, ...sourceOpts } = opts;
  const disciplines = disciplinesOf(target);
  const music = disciplines.includes("MUSIC");
  const errors: SourceError[] = [];
  const steps: PortraitOverlay["steps"] = [];
  const overlay: PortraitOverlay = {
    artistId: target.id, slug: target.slug, name: target.name, status: target.status === "HIDDEN" ? "HIDDEN" : "PUBLISHED", disciplines,
    at: new Date((opts.now ?? Date.now)()).toISOString(), portrait: null, images: [], works: [], steps, undecided: [], errors,
  };

  const links = [...target.links, ...(target.youtubeChannelUrl ? [{ platform: "YOUTUBE", url: target.youtubeChannelUrl }] : [])];
  const ids: ExternalIds = { ...idsFromLinks(links) };
  let wd: WikidataResult | null = null;
  if (target.wikidataId) {
    wd = await wikidataIds(target.wikidataId, sourceOpts);
    errors.push(...wd.errors);
    for (const key of ["deezer", "spotify", "youtubeChannel", "commonsCategory", "website"] as const) if (wd[key]) ids[key] = wd[key];
  }

  let portrait: PhotoCandidate | null = null;
  const take = (p: PhotoCandidate | null | undefined, step: string): boolean => {
    if (!p) {
      steps.push({ step, result: "немає" });
      return false;
    }
    portrait = p;
    steps.push({ step, result: p.url });
    return true;
  };

  // 1–3: P18, the category's files that depict the artist, the infobox (one Commons round)
  const titles = { uk: wd?.sitelinks.uk ?? target.wikiTitle, en: wd?.sitelinks.en };
  const commons = await artistPhotos(target.wikidataId, wd?.image ?? null, ids.commonsCategory ?? null, titles, sourceOpts);
  errors.push(...commons.errors);
  overlay.undecided = commons.undecided;
  const best = commons.photos.filter((p) => p.rank !== undefined && p.rank <= PORTRAIT_RANK.INFOBOX).sort((a, b) => a.rank! - b.rank!)[0];
  let found = take(best, "commons: P18 / категорія (зображує митця) / інфобокс");

  // 4: the official site's og:image
  if (!found && ids.website) {
    const site = await websiteData(ids.website, sourceOpts);
    errors.push(...site.errors);
    const og = site.photos[0];
    const pageText = site.documents.map((d) => `${d.title}\n${d.text}`).join("\n");
    if (og && !mentionsArtist(pageText, target)) {
      overlay.undecided.push(og);
      steps.push({ step: "офіційний сайт (og:image)", result: `сторінка не згадує митця — ${og.url}` });
    } else found = take(og ? { ...og, rank: PORTRAIT_RANK.WEBSITE } : null, "офіційний сайт (og:image)");
  }

  // 5–7 (music): Deezer, Spotify, YouTube channel. Deezer's albums are works too.
  const musicWorks: Work[] = [];
  if (music && ids.deezer && !found) {
    const dz = await deezerData(ids.deezer, sourceOpts);
    errors.push(...dz.errors);
    musicWorks.push(...dz.works.map(({ title, year, type, url }) => ({ title, year, type, url })));
    found = take(dz.photos[0] ? { ...dz.photos[0], rank: PORTRAIT_RANK.DEEZER } : null, "Deezer");
  }
  if (music && ids.spotify && !found) {
    const sp = await spotifyPicture(ids.spotify, sourceOpts);
    errors.push(...sp.errors);
    found = take(sp.photo, "Spotify");
  }
  if (music && ids.youtubeChannel && !found && youtubeApiKey) {
    const yt = await youtubeChannelPicture(ids.youtubeChannel, youtubeApiKey, sourceOpts);
    errors.push(...yt.errors);
    found = take(yt.photo, "YouTube (канал)");
  }

  // works: Wikidata by discipline, plus what the catalogues gave
  const relations = [...new Set(disciplines.flatMap((d) => (d === "MUSIC" ? MUSIC_RELATIONS : ["P800", ...WORK_RELATIONS[d]])))];
  const fromWikidata = target.wikidataId ? await wikidataWorks(target.wikidataId, relations, disciplines[0]!, sourceOpts) : { works: [], errors: [] };
  errors.push(...fromWikidata.errors);
  const chosen = chooseWorks(fromWikidata.works, MAX_ITEMS);
  const works: Work[] = [
    ...chosen.map((w) => ({ title: w.title, year: w.year, type: w.type, url: w.url })),
    ...bundleWorks.map(({ title, year, type, url }) => ({ title, year, type, url })),
    ...musicWorks,
  ];
  overlay.works = orderWorks(works);
  steps.push({ step: "роботи", result: String(overlay.works.length) });

  const chosenPortrait = portrait as PhotoCandidate | null;
  if (chosenPortrait) {
    const image = toImage(chosenPortrait, target.name);
    if (image) {
      overlay.images.push(image);
      overlay.portrait = { source: SOURCE_BY_RANK[chosenPortrait.rank ?? 0] ?? "P18", url: image.url };
    }
  }

  // free images of works (paintings, sculptures, buildings…), only for the arts
  if (disciplines.some((d) => d !== "MUSIC")) {
    const withImage = chosen.filter((w) => w.image).slice(0, MAX_WORK_IMAGES);
    if (withImage.length > 0) {
      const f = await commonsFiles(withImage.map((w) => w.image), sourceOpts);
      errors.push(...f.errors);
      const byFile = new Map(withImage.map((w) => [`File:${w.image!}`, w]));
      for (const file of f.files) {
        const w = byFile.get(file.title);
        const image = w && file.photo.storeAllowed ? toImage(file.photo, `«${w.title}»${w.year ? `, ${w.year}` : ""}`) : null;
        if (image && overlay.images.length < MAX_ITEMS) overlay.images.push(image);
      }
    }
  }
  return overlay;
}
