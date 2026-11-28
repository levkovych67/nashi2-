import { buildUrl, errorMessage, fetchSourceJson, type SourceOptions } from "./fetch.ts";
import { MAX_DOCUMENT_CHARS, type SourceDocument, type SourceError } from "./types.ts";

export type WikiLang = "uk" | "en";

interface ExtractResponse {
  query?: { pages?: { title?: string; missing?: boolean; extract?: string }[] };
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

/** Ukrainian article first; the English one only when the Ukrainian one is absent or empty. */
export async function wikipediaDocuments(titles: { uk?: string | null; en?: string | null }, opts: SourceOptions = {}): Promise<{ documents: SourceDocument[]; errors: SourceError[] }> {
  const errors: SourceError[] = [];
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
