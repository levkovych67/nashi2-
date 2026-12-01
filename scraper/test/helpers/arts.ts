import type { EnrichmentTarget } from "../../src/backend/types.ts";
import type { Responder } from "./fixtures.ts";

/** A painter (and, in some tests, also a musician) known to Wikidata as Q100; every answer below is offline. */
export const PAINTER_QID = "Q100";

export function painter(over: Partial<EnrichmentTarget> = {}): EnrichmentTarget {
  return {
    id: "painter1", slug: "mariia-maliarka", name: "Марія Малярка", kind: "PERSON", status: "PUBLISHED", source: "WIKIPEDIA",
    wikidataId: PAINTER_QID, wikiTitle: "Марія Малярка",
    dates: { birth: "1909", death: "1997", activeFrom: null, activeTo: null }, placeName: "Болотня", links: [], youtubeChannelUrl: null, enrichment: null,
    disciplines: ["PAINTING"],
    ...over,
  } as EnrichmentTarget;
}

const json = (body: unknown) => ({ body: JSON.stringify(body) });

/** Wikidata entity: P18, a Commons category, a site, ids of music catalogues (to show they are ignored for a painter). */
export const wikidataEntity: Responder = (u) => {
  if (u.hostname !== "www.wikidata.org") return null;
  if (u.pathname.endsWith(`/Special:EntityData/${PAINTER_QID}.json`)) {
    const str = (v: string) => [{ mainsnak: { datavalue: { value: v } }, rank: "normal" }];
    return json({
      entities: {
        [PAINTER_QID]: {
          id: PAINTER_QID,
          claims: { P18: str("Malyarka portrait.jpg"), P373: str("Mariia Maliarka"), P2722: str("12345"), P434: str("87a417d3-f118-43e0-bece-3de1bd90fce0"), P856: str("https://maliarka.example.org/") },
          sitelinks: { ukwiki: { title: "Марія Малярка" }, enwiki: { title: "Mariia Maliarka" } },
        },
      },
    });
  }
  if (u.searchParams.get("action") === "wbgetentities") return json({ entities: {} });
  return null;
};

/** Both articles; and the lead (infobox) image of the uk one. */
export const wikipediaArts: Responder = (u) => {
  if (!u.hostname.endsWith(".wikipedia.org")) return null;
  const lang = u.hostname.split(".")[0]!;
  if (u.searchParams.get("prop") === "pageimages") return json({ query: { pages: [{ title: "x", pageimage: lang === "uk" ? "Malyarka_infobox.jpg" : "Other.jpg" }] } });
  if (u.searchParams.get("prop") === "extracts") {
    const text = lang === "uk" ? "Марія Малярка — українська художниця народного декоративного мистецтва. Навчалася в Болотні. Картина «Звірі» 1936 року." : "Mariia Maliarka was a Ukrainian folk artist. Her painting Beasts (1936) was shown in Paris.";
    return json({ query: { pages: [{ title: lang === "uk" ? "Марія Малярка" : "Mariia Maliarka", extract: text }] } });
  }
  return null;
};

const info = (title: string, pageid: number, license: string, width: string, categories?: string) => ({
  pageid,
  title,
  imageinfo: [{
    url: `https://upload.wikimedia.org/wikipedia/commons/a/ab/${encodeURIComponent(title.slice(5))}`,
    thumburl: `https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/${encodeURIComponent(title.slice(5))}/${width}px-x.jpg`,
    descriptionurl: `https://commons.wikimedia.org/wiki/${encodeURIComponent(title.replaceAll(" ", "_"))}`,
    mime: "image/jpeg",
    extmetadata: { Artist: { value: "<a>Фотограф</a>" }, LicenseShortName: { value: license }, LicenseUrl: { value: "https://creativecommons.org/licenses/by-sa/4.0" }, ...(categories ? { Categories: { value: categories } } : {}) },
  }],
});

const FILES: Record<string, [number, string, string?]> = {
  "File:Malyarka portrait.jpg": [1, "CC BY-SA 4.0"],
  "File:Malyarka infobox.jpg": [2, "Public domain"],
  "File:Malyarka at work 1960.jpg": [3, "CC BY 4.0"],
  "File:Exhibition hall.jpg": [4, "CC BY-SA 4.0"],
  "File:Unknown scan.jpg": [5, "CC BY-SA 4.0"],
  "File:Beasts 1936.jpg": [6, "Public domain"],
  "File:Flowers 1950.jpg": [7, "CC BY-NC 4.0"],
  "File:Malyarka grave.jpg": [8, "CC BY-SA 4.0", "Graves at Lychakiv Cemetery|Mariia Maliarka"],
  "File:Надгробок Малярки.jpg": [9, "CC BY-SA 4.0"],
};

/** Commons: the category, imageinfo of any known file, and "depicts" (P180) of the category files. */
export const commonsArts: Responder = (u) => {
  if (u.hostname !== "commons.wikimedia.org") return null;
  const p = u.searchParams;
  if (p.get("list") === "categorymembers") return json({ query: { categorymembers: ["File:Malyarka portrait.jpg", "File:Malyarka at work 1960.jpg", "File:Exhibition hall.jpg", "File:Unknown scan.jpg"].map((title) => ({ title })) } });
  if (p.get("prop") === "imageinfo") {
    const titles = (p.get("titles") ?? "").split("|");
    const pages = titles.filter((t) => FILES[t]).map((t) => info(t, FILES[t]![0], FILES[t]![1], p.get("iiurlwidth") ?? "1600", FILES[t]![2]));
    // a file local to a Wikipedia is not on Commons: it comes back missing
    const missing = titles.filter((t) => !FILES[t]).map((title) => ({ title, missing: true }));
    return json({ query: { normalized: [{ from: "File:Malyarka_infobox.jpg", to: "File:Malyarka infobox.jpg" }], pages: [...pages, ...missing] } });
  }
  if (p.get("action") === "wbgetentities") {
    const depicts = (q: string) => ({ statements: { P180: [{ mainsnak: { datavalue: { value: { id: q } } } }] } });
    return json({ entities: { M3: depicts(PAINTER_QID), M4: depicts("Q999"), M5: { statements: [] } } });
  }
  return null;
};

/** The Wikidata Query Service: two paintings (one notable work with a free image), a film with a YouTube id. */
export const sparqlWorks: Responder = (u) => {
  if (u.hostname !== "query.wikidata.org") return null;
  const b = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { value: v }]));
  return json({
    results: {
      bindings: [
        b({ work: "http://www.wikidata.org/entity/Q201", rels: "P800 P170", types: "Q3305213", when: "1936-01-01T00:00:00Z", image: "http://commons.wikimedia.org/wiki/Special:FilePath/Beasts%201936.jpg", uk: "Звірі", en: "Beasts", ukwiki: "Звірі (картина)", sitelinks: "3" }),
        b({ work: "http://www.wikidata.org/entity/Q202", rels: "P170", types: "Q838948", when: "1950-05-01T00:00:00Z", image: "http://commons.wikimedia.org/wiki/Special:FilePath/Flowers%201950.jpg", en: "Flowers", sitelinks: "5" }),
        b({ work: "http://www.wikidata.org/entity/Q203", rels: "P170", types: "Q11424", youtube: "dA9bVDdNaj4", uk: "Фільм про звірів", sitelinks: "1" }),
        b({ work: "http://www.wikidata.org/entity/Q204", rels: "P170", sitelinks: "9" }),
      ],
    },
  });
};

export const website: Responder = (u) => {
  if (u.hostname !== "maliarka.example.org") return null;
  if (u.pathname === "/robots.txt") return { body: "User-agent: *\nAllow: /\n" };
  return { body: `<html lang="uk"><head><title>Музей Малярки</title><meta property="og:image" content="https://maliarka.example.org/og.jpg"></head><body><p>Музей художниці.</p></body></html>` };
};

export const artsResponders: Responder[] = [wikidataEntity, wikipediaArts, commonsArts, sparqlWorks, website];
