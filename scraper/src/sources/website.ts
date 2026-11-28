import { robotsAllows } from "../http/robots.ts";
import { errorMessage, fetchSourceText, type SourceOptions } from "./fetch.ts";
import { collapseWhitespace, decodeHtmlEntities, truncateText } from "./text.ts";
import { MAX_DOCUMENT_CHARS, type PhotoCandidate, type SourceDocument, type SourceError } from "./types.ts";

export const MAX_HTML_BYTES = 2 * 1024 * 1024;
const SOURCE = "website";
const SOURCE_ID = "site";

function metaTags(head: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of head.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs = new Map<string, string>();
    for (const a of m[0].matchAll(/([a-zA-Z:_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
      attrs.set(a[1]!.toLowerCase(), a[2] ?? a[3] ?? a[4] ?? "");
    }
    const key = (attrs.get("property") ?? attrs.get("name"))?.toLowerCase();
    const content = attrs.get("content");
    if (key && content !== undefined && !out.has(key)) out.set(key, collapseWhitespace(decodeHtmlEntities(content)));
  }
  return out;
}

function visibleText(html: string): string {
  const body = html.match(/<body\b[^>]*>([\s\S]*)/i)?.[1] ?? html.replace(/<head\b[\s\S]*?<\/head>/i, "");
  const stripped = body
    .replace(/<!--[\s\S]*?(?:-->|$)/g, " ")
    .replace(/<(script|style|noscript|nav|header|footer|svg|template|iframe|form)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<(script|style)\b[\s\S]*$/i, " ") // unterminated: drop the rest rather than show code as text
    .replace(/<[^>]*>/g, " ");
  return collapseWhitespace(decodeHtmlEntities(stripped));
}

function httpsUrl(raw: string | undefined, base: string): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw, base);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/**
 * The home page of an artist's own site: a text document and the `og:image` as a photo candidate. Only when robots.txt allows it;
 * HTML is limited to 2 MB. The picture is a candidate only (`storeAllowed=false`): the site's photos are not ours to re-host. Never throws.
 */
export async function websiteData(url: string, opts: SourceOptions = {}): Promise<{ documents: SourceDocument[]; photos: PhotoCandidate[]; errors: SourceError[] }> {
  const empty = (error: SourceError) => ({ documents: [], photos: [], errors: [error] });
  try {
    const page = new URL(url);
    if (page.protocol !== "https:" && page.protocol !== "http:") return empty({ source: SOURCE, message: `${url}: не http(s) адреса` });
    if (!(await robotsAllows(url, page.pathname || "/", opts))) return empty({ source: SOURCE, message: `${url}: robots.txt забороняє завантаження` });
    const res = await fetchSourceText(SOURCE, url, opts, { accept: "text/html", maxBytes: MAX_HTML_BYTES, html: true });
    if ("error" in res) return empty(res.error);
    // a redirect to another origin needs that origin's robots.txt too
    const finalUrl = new URL(res.url);
    if (finalUrl.origin !== page.origin && !(await robotsAllows(res.url, finalUrl.pathname || "/", opts))) {
      return empty({ source: SOURCE, message: `${res.url}: robots.txt забороняє завантаження (після перенаправлення з ${url})` });
    }

    const html = res.text;
    const head = html.match(/<head\b[\s\S]*?<\/head>/i)?.[0] ?? html.slice(0, 20_000);
    const metas = metaTags(head);
    const title = collapseWhitespace(decodeHtmlEntities(head.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "")) || page.hostname;
    const description = metas.get("description") ?? metas.get("og:description") ?? "";
    const body = visibleText(html);
    const text = truncateText([description && !body.includes(description) ? description : "", body].filter(Boolean).join("\n\n"), MAX_DOCUMENT_CHARS).trimEnd();

    const documents: SourceDocument[] = [];
    if (text) {
      documents.push({
        id: SOURCE_ID,
        kind: "WEBSITE",
        title,
        url,
        lang: html.match(/<html\b[^>]*\blang\s*=\s*["']?([A-Za-z]{2})/i)?.[1]?.toLowerCase() ?? null,
        license: null,
        text,
      });
    }
    const photos: PhotoCandidate[] = [];
    const image = httpsUrl(metas.get("og:image"), res.url);
    if (image) {
      photos.push({
        id: "photo-site-og",
        url: image,
        thumbUrl: null,
        credit: { author: metas.get("og:site_name") || page.hostname, license: null, licenseUrl: null, sourceUrl: url },
        storeAllowed: false,
        origin: "WEBSITE",
        sourceId: SOURCE_ID,
      });
    }
    return { documents, photos, errors: text ? [] : [{ source: SOURCE, message: `${url}: на сторінці немає тексту` }] };
  } catch (e) {
    return empty({ source: SOURCE, message: errorMessage(e) });
  }
}
