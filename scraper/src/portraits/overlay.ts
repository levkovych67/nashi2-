import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { contentHashOf, normalizeUrl, readOut, wireUrl } from "../assemble/assemble.ts";
import { MAX_ALT_CHARS, MAX_ITEMS } from "../assemble/schema.ts";
import type { Discipline, EnrichmentInput, ImageInput, Work } from "../backend/types.ts";
import type { CallUsage } from "../claude/cost.ts";
import { collapseWhitespace, truncateText } from "../sources/text.ts";
import type { PhotoCandidate, PortraitSource, SourceError } from "../sources/types.ts";
import { writeJsonAtomic } from "../store/files.ts";
import type { ArtistState } from "../store/state.ts";

/**
 * The portrait-and-works mode (D-143) finds a portrait and works for artists without an avatar and keeps them apart from
 * the Claude profile, in `portraits/<id>.json`. Every export merges this overlay into the profile: it only adds images
 * and works, after what the profile already has, so a later full scrape does not lose them and the overlay never
 * removes anything.
 */
export interface PortraitOverlay {
  artistId: string;
  slug: string;
  name: string;
  status: "PUBLISHED" | "HIDDEN";
  disciplines: Discipline[];
  at: string;
  /** Where the portrait came from (D-142 order, or Claude's pick among undecided Commons files). */
  portrait: { source: PortraitSource | "CLAUDE"; url: string } | null;
  /** Images to add: the portrait first, then free images of works. */
  images: ImageInput[];
  works: Work[];
  /** What each step found, for the report. */
  steps: { step: string; result: string }[];
  /** Commons files of the artist's category that depict nobody known: the only ones `--claude-pick` may look at. */
  undecided: PhotoCandidate[];
  errors: SourceError[];
  /** `--claude-pick`: the paid call, its choice and reason. */
  claude?: { usage: CallUsage[]; choice: string | null; reason: string };
}

/** A portrait mode result is used again for this long; `--force` looks again earlier. */
export const OVERLAY_MAX_AGE_DAYS = 30;

export function overlayPath(dataDir: string, id: string): string {
  return join(dataDir, "portraits", `${id}.json`);
}

export async function readOverlay(dataDir: string, id: string): Promise<PortraitOverlay | null> {
  try {
    return JSON.parse(await readFile(overlayPath(dataDir, id), "utf8")) as PortraitOverlay;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}

export async function writeOverlay(dataDir: string, overlay: PortraitOverlay): Promise<void> {
  await writeJsonAtomic(overlayPath(dataDir, overlay.artistId), overlay);
}

export function hasContent(o: Pick<PortraitOverlay, "images" | "works"> | null | undefined): boolean {
  return !!o && (o.images.length > 0 || o.works.length > 0);
}

/** A photo candidate as an `ImageInput` (https only, credit kept, stored only when the license is free); `null` if the server would refuse its URLs. */
export function toImage(p: PhotoCandidate, alt: string): ImageInput | null {
  const url = wireUrl(p.url, true).url;
  const sourceUrl = wireUrl(p.credit.sourceUrl).url;
  if (!url || !sourceUrl) return null;
  return {
    url,
    thumbUrl: wireUrl(p.thumbUrl, true).url,
    alt: truncateText(collapseWhitespace(alt), MAX_ALT_CHARS).trimEnd(),
    credit: { author: p.credit.author, license: p.credit.license, licenseUrl: wireUrl(p.credit.licenseUrl).url, sourceUrl },
    store: p.storeAllowed,
  };
}

const workKey = (w: Pick<Work, "title">) => collapseWhitespace(w.title).toLowerCase();

const EMPTY: Omit<EnrichmentInput, "contentHash"> = { aiModel: null, biography: null, images: [], works: [], videos: [], music: [], projects: [], products: [], links: [] };

/**
 * `base` (the Claude profile, or nothing) with the overlay's images and works added after its own, without repeats,
 * at most 20 of each. Nothing of `base` is removed or reordered: if it had a photo, that stays the portrait.
 */
export function mergeOverlay(base: EnrichmentInput | null, overlay: Pick<PortraitOverlay, "images" | "works">): EnrichmentInput {
  const { contentHash: _h, ...b } = base ?? { contentHash: "", ...EMPTY };
  const images = [...b.images];
  const seenImages = new Set(images.map((i) => normalizeUrl(i.url)));
  for (const i of overlay.images) {
    const k = normalizeUrl(i.url);
    if (k && !seenImages.has(k) && images.length < MAX_ITEMS) {
      seenImages.add(k);
      images.push(i);
    }
  }
  const works = [...b.works];
  const seenWorks = new Set(works.map(workKey));
  for (const w of overlay.works) {
    if (!seenWorks.has(workKey(w)) && works.length < MAX_ITEMS) {
      seenWorks.add(workKey(w));
      works.push(w);
    }
  }
  const body = { ...b, images, works };
  return { contentHash: contentHashOf(body), ...body };
}

/**
 * What the site should hold for an artist: the Claude profile (`out/<id>.json`) with the portrait overlay merged in.
 * Without a usable profile — none, or one held back for review (`needsReview` without `includeFlagged`) — the overlay
 * alone (`kind: "portrait"`), and only when `allowPortraitOnly`. `null` when there is nothing to send.
 */
export async function exportInput(
  dataDir: string,
  id: string,
  state: ArtistState | null,
  opts: { includeFlagged?: boolean; allowPortraitOnly?: boolean } = {},
): Promise<{ input: EnrichmentInput; kind: "full" | "portrait" } | null> {
  const out = await readOut(dataDir, id);
  const overlay = await readOverlay(dataDir, id);
  const flagged = !!state?.synthesize?.needsReview && !opts.includeFlagged;
  if (out && !flagged) return { input: hasContent(overlay) ? mergeOverlay(out, overlay!) : out, kind: "full" };
  if (opts.allowPortraitOnly && hasContent(overlay)) return { input: mergeOverlay(null, overlay!), kind: "portrait" };
  return null;
}
