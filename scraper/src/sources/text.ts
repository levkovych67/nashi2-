const XML_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const HTML_ENTITIES: Record<string, string> = {
  ...XML_ENTITIES, nbsp: " ", mdash: "—", ndash: "–", laquo: "«", raquo: "»", hellip: "…", copy: "©", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", bull: "•",
};

function decode(text: string, table: Record<string, string>): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1]?.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
    }
    return table[e.toLowerCase()] ?? m;
  });
}

export const decodeXmlEntities = (text: string): string => decode(text, XML_ENTITIES);
export const decodeHtmlEntities = (text: string): string => decode(text, HTML_ENTITIES);

export const collapseWhitespace = (text: string): string => text.replace(/\s+/g, " ").trim();

/** First `maxChars` UTF-16 units, never ending in the middle of a surrogate pair. */
export function truncateText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  let end = maxChars;
  const last = text.charCodeAt(end - 1);
  if (last >= 0xd800 && last <= 0xdbff) end--;
  return text.slice(0, end);
}

/** Charset of an HTML response: Content-Type header, else `<meta charset>` / `http-equiv` in the first 4 KB; default utf-8. */
export function sniffCharset(bytes: Uint8Array, contentType: string | null): string {
  const fromHeader = contentType?.match(/charset\s*=\s*["']?([\w.:-]+)/i)?.[1];
  if (fromHeader) return fromHeader.toLowerCase();
  const head = Buffer.from(bytes.subarray(0, 4096)).toString("latin1");
  return head.match(/<meta\b[^>]*\bcharset\s*=\s*["']?([\w.:-]+)/i)?.[1]?.toLowerCase() ?? "utf-8";
}

/** Decodes a body with the sniffed charset (utf-8, windows-1251, ... via TextDecoder); an unknown label falls back to utf-8. */
export function decodeBody(bytes: Uint8Array, contentType: string | null): string {
  const charset = sniffCharset(bytes, contentType);
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}
