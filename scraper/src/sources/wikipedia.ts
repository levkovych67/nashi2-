import { buildUrl, errorMessage, fetchSourceJson, type SourceOptions } from "./fetch.ts";
import { MAX_DOCUMENT_CHARS, type SourceDocument, type SourceError } from "./types.ts";

export type WikiLang = "uk" | "en";

interface ExtractResponse {
  query?: { pages?: { title?: string; missing?: boolean; extract?: string }[] };
}
interface PageImageResponse {
  query?: { pages?: { missing?: boolean; pageimage?: string }[] };
}

/**
 * The lead image of an article (`prop=pageimages`): normally the infobox photo, the third portrait source of D-142.
 * Returns the file name; whether it is on Commons (free) or a local non-free file is decided by `commonsFiles`.
 */
export async function wikipediaLeadImage(title: string, lang: WikiLang, opts: SourceOptions = {}): Promise<{ file: string | null; errors: SourceError[] }> {
  const source = `wikipedia-${lang}`;
  try {
    const url = buildUrl(`https://${lang}.wikipedia.org/w/api.php`, { action: "query", prop: "pageimages", piprop: "name", titles: title, format: "json", formatversion: 2, redirects: 1 });
    const res = await fetchSourceJson<PageImageResponse>(source, url, opts);
    if ("error" in res) return { file: null, errors: [res.error] };
    const page = res.data.query?.pages?.[0];
    return { file: page && !page.missing && page.pageimage ? page.pageimage : null, errors: [] };
  } catch (e) {
    return { file: null, errors: [{ source, message: errorMessage(e) }] };
  }
}

export const WIKIPEDIA_LICENSE = "CC BY-SA 4.0";

/** Plain-text article (`explaintext`) as a source document with id `wp-<lang>`. Never throws: failures go into `errors`. */
export async function wikipediaDocument(title: string, lang: WikiLang, opts: SourceOptions = {}): Promise<{ document: SourceDocument | null; errors: SourceError[] }> {
  const source = `wikipedia-${lang}`;
  try {
    const url = buildUrl(`https://${lang}.wikipedia.org/w/api.php`, {
      action: "query",
      prop: "extracts",
      explaintext: 1,
      titles: title,
      format: "json",
      formatversion: 2,
      redirects: 1,
    });
    const res = await fetchSourceJson<ExtractResponse>(source, url, opts);
    if ("error" in res) return { document: null, errors: [res.error] };
    const page = res.data.query?.pages?.[0];
    const text = page?.extract?.trim() ?? "";
    if (!page || page.missing || text === "") {
      return { document: null, errors: [{ source, message: `${lang}.wikipedia.org: статті «${title}» немає або вона порожня` }] };
    }
    const realTitle = page.title ?? title;
    return {
      document: {
        id: `wp-${lang}`,
        kind: "WIKIPEDIA",
        title: realTitle,
        url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(realTitle.replaceAll(" ", "_"))}`,
        lang,
        license: WIKIPEDIA_LICENSE,
        text: text.slice(0, MAX_DOCUMENT_CHARS).trimEnd(),
      },
      errors: [],
    };
  } catch (e) {
    return { document: null, errors: [{ source, message: errorMessage(e) }] };
  }
}

/**
 * Ukrainian article first; the English one only when the Ukrainian one is absent or empty. With `both` (the arts
 * profile, D-141), both full articles: the English one often has more on the artist's work abroad.
 */
export async function wikipediaDocuments(
  titles: { uk?: string | null; en?: string | null },
  opts: SourceOptions = {},
  mode: { both?: boolean } = {},
): Promise<{ documents: SourceDocument[]; errors: SourceError[] }> {
  const errors: SourceError[] = [];
  if (mode.both) {
    const documents: SourceDocument[] = [];
    for (const lang of ["uk", "en"] as const) {
      const title = titles[lang];
      if (!title) continue;
      const r = await wikipediaDocument(title, lang, opts);
      if (r.document) documents.push(r.document);
      errors.push(...r.errors);
    }
    // one article is enough: the missing other one is unremarkable
    return { documents, errors: documents.length > 0 ? [] : errors };
  }
  if (titles.uk) {
    const uk = await wikipediaDocument(titles.uk, "uk", opts);
    if (uk.document) return { documents: [uk.document], errors };
    errors.push(...uk.errors);
  }
  if (titles.en) {
    const en = await wikipediaDocument(titles.en, "en", opts);
    // a successful fallback makes the uk miss unremarkable
    if (en.document) return { documents: [en.document], errors: [] };
    errors.push(...en.errors);
  }
  return { documents: [], errors };
}
