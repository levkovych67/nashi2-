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
