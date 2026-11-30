import { commonsArtistPhotos } from "./commons.ts";
import type { SourceOptions } from "./fetch.ts";
import type { PhotoCandidate, SourceError } from "./types.ts";
import { wikipediaLeadImage } from "./wikipedia.ts";

/** The infobox (lead) image of the Ukrainian article, else of the English one. */
export async function infoboxImage(titles: { uk?: string | null; en?: string | null }, opts: SourceOptions = {}): Promise<{ file: string | null; errors: SourceError[] }> {
  const errors: SourceError[] = [];
  for (const lang of ["uk", "en"] as const) {
    const title = titles[lang];
    if (!title) continue;
    const r = await wikipediaLeadImage(title, lang, opts);
    errors.push(...r.errors);
    if (r.file) return { file: r.file, errors };
  }
  return { file: null, errors };
}

/** Commons and Wikipedia photos of the artist ranked by D-142 (see `commonsArtistPhotos`). Never throws. */
export async function artistPhotos(
  qid: string | null,
  p18: string | null,
  category: string | null,
  titles: { uk?: string | null; en?: string | null },
  opts: SourceOptions = {},
): Promise<{ photos: PhotoCandidate[]; undecided: PhotoCandidate[]; errors: SourceError[] }> {
  const box = await infoboxImage(titles, opts);
  if (!p18 && !category && !box.file) return { photos: [], undecided: [], errors: box.errors };
  const r = await commonsArtistPhotos(qid, { p18, infobox: box.file, category }, opts);
  return { ...r, errors: [...box.errors, ...r.errors] };
}
