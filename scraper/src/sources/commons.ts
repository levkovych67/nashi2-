import { buildUrl, errorMessage, fetchSourceJson, type SourceOptions } from "./fetch.ts";
import { isFreeLicense } from "./license.ts";
import type { PhotoCandidate, SourceError } from "./types.ts";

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
      iiextmetadatafilter: "Artist|LicenseShortName|LicenseUrl",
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

/**
 * Image files of a Commons category (first 50) plus the Wikidata P18 image, with author and license.
 * `url` is the 1600 px rendition (originals can be huge) and `thumbUrl` the 400 px one; both come from `imageinfo`
 * (one call per width, since `iiurlwidth` takes a single value), so no thumbnail URLs are guessed.
 * Only jpeg/png/webp are kept. `storeAllowed` follows the backend's FreeLicense rules.
 */
export async function commonsPhotos(category: string | null | undefined, p18: string | null | undefined, opts: SourceOptions = {}): Promise<{ photos: PhotoCandidate[]; errors: SourceError[] }> {
  const errors: SourceError[] = [];
  const photos: PhotoCandidate[] = [];
  try {
    const titles: string[] = [];
    if (p18) titles.push(fileTitle(p18));
    if (category?.trim()) {
      const cat = category.trim().replace(/^category:/i, "");
      const url = buildUrl(API, { action: "query", list: "categorymembers", cmtype: "file", cmtitle: `Category:${cat}`, cmlimit: MAX_CATEGORY_FILES, format: "json", formatversion: 2 });
      const res = await fetchSourceJson<CategoryResponse>(SOURCE, url, opts);
      if ("error" in res) errors.push(res.error);
      else for (const m of res.data.query?.categorymembers ?? []) if (!titles.includes(m.title)) titles.push(m.title);
    }
    if (titles.length === 0) return { photos, errors };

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
      photos.push({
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
      });
    }
  } catch (e) {
    errors.push({ source: SOURCE, message: errorMessage(e) });
  }
  return { photos, errors };
}
