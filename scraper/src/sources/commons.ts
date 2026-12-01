import { buildUrl, errorMessage, fetchSourceJson, type SourceOptions } from "./fetch.ts";
import { isFreeLicense } from "./license.ts";
import { PORTRAIT_RANK, type PhotoCandidate, type SourceError } from "./types.ts";

interface CategoryResponse {
  query?: { categorymembers?: { title: string }[] };
}
interface ImageInfoPage {
  pageid?: number;
  title: string;
  imageinfo?: {
    url?: string;
    thumburl?: string;
    descriptionurl?: string;
    mime?: string;
    extmetadata?: Record<string, { value?: string } | undefined>;
  }[];
}
interface ImageInfoResponse {
  query?: { normalized?: { from: string; to: string }[]; pages?: ImageInfoPage[] };
}

export const MAX_CATEGORY_FILES = 50;
const API = "https://commons.wikimedia.org/w/api.php";
const SOURCE = "commons";
const IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);
const FULL_WIDTH = 1600;
const THUMB_WIDTH = 400;
/** MediaWiki allows 50 titles per `titles=` request. */
const TITLES_PER_CALL = 50;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** Commons metadata values are HTML fragments; reduce to plain text. */
function plainText(html: string | undefined): string | null {
  if (!html) return null;
  const text = html
    .replace(/<[^>]*>/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === "#") {
        const code = e[1]?.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/\s+/g, " ")
    .trim();
  return text === "" ? null : text;
}

function fileTitle(name: string): string {
  const n = name.trim().replaceAll("_", " ");
  return /^file:/i.test(n) ? `File:${n.slice(5)}` : `File:${n}`;
}

async function imageInfo(titles: string[], width: number, opts: SourceOptions, errors: SourceError[]): Promise<Map<string, ImageInfoPage>> {
  const out = new Map<string, ImageInfoPage>();
  for (let i = 0; i < titles.length; i += TITLES_PER_CALL) {
    const url = buildUrl(API, {
      action: "query",
      prop: "imageinfo",
      iiprop: "url|extmetadata|mime",
      iiurlwidth: width,
      iiextmetadatafilter: "Artist|LicenseShortName|LicenseUrl|Categories",
      titles: titles.slice(i, i + TITLES_PER_CALL).join("|"),
      format: "json",
      formatversion: 2,
    });
    const res = await fetchSourceJson<ImageInfoResponse>(SOURCE, url, opts);
    if ("error" in res) {
      errors.push(res.error);
      continue;
    }
    for (const page of res.data.query?.pages ?? []) out.set(page.title, page);
    // MediaWiki normalizes requested titles (first letter upper-cased etc.); key results by the requested spelling too
    for (const n of res.data.query?.normalized ?? []) {
      const page = out.get(n.to);
      if (page && !out.has(n.from)) out.set(n.from, page);
    }
  }
  return out;
}

/** A described Commons file: the requested title, its page id (for "depicts"), its categories and the photo candidate. */
export interface CommonsFile {
  title: string;
  pageId: number | null;
  categories: string[];
  photo: PhotoCandidate;
}

/** Words of graves, memorials and pysanky (en, de, pl, uk, ru), as whole words or word stems. */
const NOT_A_PORTRAIT = new RegExp(
  [
    "grave(?:s|stones?|yard)?", "tomb(?:s|stones?)?", "cemeter(?:y|ies)", "headstones?", "memorials?", "plaques?", "monuments?", "burials?", "mausoleum", "crypt", "epitaph",
    "grab(?:mal|stein|stätte)?", "friedhof", "gedenktafel",
    "cmentarz\\p{L}*", "nagrob\\p{L}*", "grób", "pomnik\\p{L}*", "tablica",
    "надгроб\\p{L}*", "гробів\\p{L}*", "гробниц\\p{L}*", "могил(?:а|и|і|у|ою|ах|ам)?", "кладовищ\\p{L}*", "цвинтар\\p{L}*", "некропол\\p{L}*",
    "меморіал\\p{L}*", "мемориал\\p{L}*", "пам['’ʼ]?ятн\\p{L}*", "памятн\\p{L}*", "склеп\\p{L}*", "поховання",
    "pysank\\p{L}*", "pisank\\p{L}*", "писанк\\p{L}*",
  ].map((w) => `(?<!\\p{L})(?:${w})(?!\\p{L})`).join("|"),
  "iu",
);

/**
 * A file name or Commons category that shows something other than the person: a grave, a memorial plaque, a monument, a
 * pysanka. Lead images of articles about people who died long ago are often their graves, so such a file is never taken
 * as a portrait by itself; Wikidata's P18 is trusted (graves have their own property there).
 */
export function notAPortrait(text: string): boolean {
  return NOT_A_PORTRAIT.test(text);
}

/**
 * Describes Commons files by title (`File:…`), in the given order, each page once. `url` is the 1600 px rendition
 * (originals can be huge) and `thumbUrl` the 400 px one; both come from `imageinfo` (one call per width, since
 * `iiurlwidth` takes a single value), so no thumbnail URLs are guessed. Only jpeg/png/webp are kept; a file that is not
 * on Commons (e.g. a non-free file local to a Wikipedia) is simply missing. `storeAllowed` follows FreeLicense.
 */
async function describeFiles(titles: string[], opts: SourceOptions, errors: SourceError[]): Promise<CommonsFile[]> {
  const out: CommonsFile[] = [];
  if (titles.length === 0) return out;
  const full = await imageInfo(titles, FULL_WIDTH, opts, errors);
  const thumbs = await imageInfo(titles, THUMB_WIDTH, opts, errors);
  const seenPages = new Set<number | string>();
  for (const title of titles) {
    const info = full.get(title)?.imageinfo?.[0];
    const page = full.get(title);
    if (!info || !page || seenPages.has(page.pageid ?? page.title) || !info.mime || !IMAGE_MIMES.has(info.mime.toLowerCase())) continue;
    const url = info.thumburl ?? info.url;
    if (!url) continue;
    seenPages.add(page.pageid ?? page.title);
    const meta = info.extmetadata ?? {};
    const license = plainText(meta.LicenseShortName?.value);
    out.push({
      title,
      pageId: page.pageid ?? null,
      categories: (plainText(meta.Categories?.value) ?? "").split("|").map((c) => c.trim()).filter(Boolean),
      photo: {
        id: `photo-commons-${page.pageid ?? title}`,
        url,
        thumbUrl: thumbs.get(title)?.imageinfo?.[0]?.thumburl ?? null,
        credit: {
          author: plainText(meta.Artist?.value),
          license,
          licenseUrl: plainText(meta.LicenseUrl?.value),
          sourceUrl: info.descriptionurl ?? `https://commons.wikimedia.org/wiki/${encodeURIComponent(title.replaceAll(" ", "_")).replace("%3A", ":")}`,
        },
        storeAllowed: isFreeLicense(license),
        origin: "COMMONS",
        sourceId: "commons",
      },
    });
  }
  return out;
}

/** `File:` titles of a category's image files (first 50). */
async function categoryFiles(category: string, opts: SourceOptions, errors: SourceError[]): Promise<string[]> {
  const cat = category.trim().replace(/^category:/i, "");
  const url = buildUrl(API, { action: "query", list: "categorymembers", cmtype: "file", cmtitle: `Category:${cat}`, cmlimit: MAX_CATEGORY_FILES, format: "json", formatversion: 2 });
  const res = await fetchSourceJson<CategoryResponse>(SOURCE, url, opts);
  if ("error" in res) {
    errors.push(res.error);
    return [];
  }
  return (res.data.query?.categorymembers ?? []).map((m) => m.title);
}

/**
 * Image files of a Commons category (first 50) plus the Wikidata P18 image, with author and license (see
 * `describeFiles`). The musicians' source: its output must stay as it is.
 */
export async function commonsPhotos(category: string | null | undefined, p18: string | null | undefined, opts: SourceOptions = {}): Promise<{ photos: PhotoCandidate[]; errors: SourceError[] }> {
  const errors: SourceError[] = [];
  try {
    const titles: string[] = [];
    if (p18) titles.push(fileTitle(p18));
    if (category?.trim()) for (const t of await categoryFiles(category, opts, errors)) if (!titles.includes(t)) titles.push(t);
    return { photos: (await describeFiles(titles, opts, errors)).map((f) => f.photo), errors };
  } catch (e) {
    errors.push({ source: SOURCE, message: errorMessage(e) });
    return { photos: [], errors };
  }
}

/** Specific files by name (with or without `File:`), e.g. a P18 image, an infobox image or images of works. */
export async function commonsFiles(names: (string | null | undefined)[], opts: SourceOptions = {}): Promise<{ files: CommonsFile[]; errors: SourceError[] }> {
  const errors: SourceError[] = [];
  const titles = [...new Set(names.filter((n): n is string => !!n?.trim()).map(fileTitle))];
  try {
    return { files: await describeFiles(titles, opts, errors), errors };
  } catch (e) {
    errors.push({ source: SOURCE, message: errorMessage(e) });
    return { files: [], errors };
  }
}

/** The files of a category, described (see `describeFiles`). */
export async function commonsCategoryFiles(category: string, opts: SourceOptions = {}): Promise<{ files: CommonsFile[]; errors: SourceError[] }> {
  const errors: SourceError[] = [];
  try {
    return { files: await describeFiles(await categoryFiles(category, opts, errors), opts, errors), errors };
  } catch (e) {
    errors.push({ source: SOURCE, message: errorMessage(e) });
    return { files: [], errors };
  }
}

/**
 * The artist's own photos for the arts profile and the portrait mode, ranked by D-142: the Wikidata P18 image, then
 * category files that depict the artist (Commons P180 = the artist's Wikidata id), then the infobox image of the
 * article; other category files follow without a rank (they may show something else). One `imageinfo` round for all.
 * `undecided` are the category files that depict nobody known, and any file but P18 that looks like a grave or a
 * memorial (`notAPortrait`): the only ones worth asking Claude about.
 */
export async function commonsArtistPhotos(
  qid: string | null,
  files: { p18?: string | null; infobox?: string | null; category?: string | null },
  opts: SourceOptions = {},
): Promise<{ photos: PhotoCandidate[]; undecided: PhotoCandidate[]; errors: SourceError[] }> {
  const errors: SourceError[] = [];
  try {
    const p18 = files.p18?.trim() ? fileTitle(files.p18) : null;
    const infobox = files.infobox?.trim() ? fileTitle(files.infobox) : null;
    const titles = [p18, infobox].filter((t): t is string => !!t);
    const fromCategory = files.category?.trim() ? await categoryFiles(files.category, opts, errors) : [];
    for (const t of fromCategory) if (!titles.includes(t)) titles.push(t);
    const described = await describeFiles(titles, opts, errors);
    const inCategory = described.filter((f) => f.title !== p18 && f.title !== infobox && f.pageId !== null);
    const d = inCategory.length > 0 ? await commonsDepicts(inCategory.map((f) => f.pageId!), opts) : { depicts: new Map<number, string[]>(), errors: [] };
    errors.push(...d.errors);
    const ranked: PhotoCandidate[] = [];
    const undecided: PhotoCandidate[] = [];
    for (const f of described) {
      const depicts = f.pageId !== null ? d.depicts.get(f.pageId) : undefined;
      const photo: PhotoCandidate = { ...f.photo, ...(depicts?.length ? { depicts } : {}) };
      if (f.title === p18) photo.rank = PORTRAIT_RANK.P18;
      else if ([f.title, ...f.categories].some(notAPortrait)) undecided.push(photo);
      else if (qid && depicts?.includes(qid)) photo.rank = PORTRAIT_RANK.COMMONS_DEPICTS;
      else if (f.title === infobox) photo.rank = PORTRAIT_RANK.INFOBOX;
      else if (!depicts?.length) undecided.push(photo);
      ranked.push(photo);
    }
    ranked.sort((a, b) => (a.rank ?? 100) - (b.rank ?? 100));
    return { photos: ranked, undecided, errors };
  } catch (e) {
    errors.push({ source: SOURCE, message: errorMessage(e) });
    return { photos: [], undecided: [], errors };
  }
}

interface MediaInfoResponse {
  entities?: Record<string, { statements?: Record<string, { mainsnak?: { datavalue?: { value?: { id?: unknown } } } }[]> | [] }>;
}

/**
 * What each file depicts (Commons structured data, P180), as Wikidata ids by page id. This is how a category photo is
 * known to show the artist without any guessing by name: it depicts the artist's own Wikidata id. Never throws.
 */
export async function commonsDepicts(pageIds: number[], opts: SourceOptions = {}): Promise<{ depicts: Map<number, string[]>; errors: SourceError[] }> {
  const depicts = new Map<number, string[]>();
  const errors: SourceError[] = [];
  const ids = [...new Set(pageIds)];
  for (let i = 0; i < ids.length; i += TITLES_PER_CALL) {
    try {
      const chunk = ids.slice(i, i + TITLES_PER_CALL);
      const url = buildUrl(API, { action: "wbgetentities", ids: chunk.map((p) => `M${p}`).join("|"), props: "claims", format: "json" });
      const res = await fetchSourceJson<MediaInfoResponse>(SOURCE, url, opts);
      if ("error" in res) {
        errors.push(res.error);
        continue;
      }
      for (const [key, entity] of Object.entries(res.data.entities ?? {})) {
        const pageId = Number(key.replace(/^M/, ""));
        const statements = Array.isArray(entity.statements) ? {} : (entity.statements ?? {});
        const qids = (statements.P180 ?? []).map((s) => s.mainsnak?.datavalue?.value?.id).filter((q): q is string => typeof q === "string" && /^Q\d+$/.test(q));
        if (Number.isInteger(pageId)) depicts.set(pageId, qids);
      }
    } catch (e) {
      errors.push({ source: SOURCE, message: errorMessage(e) });
    }
  }
  return { depicts, errors };
}
