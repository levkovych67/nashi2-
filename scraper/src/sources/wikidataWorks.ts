import type { Discipline, WorkType } from "../backend/types.ts";
import { buildUrl, errorMessage, fetchSourceJson, type SourceOptions } from "./fetch.ts";
import type { SourceError, VideoCandidate, WorkCandidate } from "./types.ts";

const SPARQL = "https://query.wikidata.org/sparql";
const SOURCE = "wikidata-works";
/** Works asked from the query service per artist (by notability); candidates and images are fewer. */
export const MAX_QUERY_WORKS = 200;
/** Work candidates given to Claude (P800 first, then the most notable). */
export const MAX_WORK_CANDIDATES = 100;

interface Binding {
  value: string;
}
interface SparqlResponse {
  results?: { bindings?: Record<string, Binding | undefined>[] };
}

/** One work of the artist as Wikidata knows it. */
export interface WikidataWork {
  qid: string;
  title: string;
  year: number | null;
  type: WorkType;
  url: string;
  /** How it relates to the artist: `P800` (notable work), `P50` (author), `P161` (cast member)… */
  relations: string[];
  /** Number of Wikipedia/Wikimedia sitelinks: how notable the work is. */
  sitelinks: number;
  /** Commons file name of its image (P18), if any. */
  image: string | null;
  /** YouTube video id (P1651), e.g. a public-domain film. */
  youtubeId: string | null;
}

/** P31 (instance of) values that name a work type; anything else falls back to the relation and the discipline. */
const TYPE_BY_CLASS: Record<string, WorkType> = {
  Q3305213: "PAINTING", Q93184: "PAINTING", Q11060274: "PAINTING", Q219423: "PAINTING", Q132137: "PAINTING",
  Q860861: "SCULPTURE", Q179700: "SCULPTURE", Q4989906: "SCULPTURE", Q241045: "SCULPTURE", Q245117: "SCULPTURE",
  Q41176: "BUILDING", Q16970: "BUILDING", Q811979: "BUILDING", Q3947: "BUILDING", Q12280: "BUILDING", Q24354: "BUILDING", Q33506: "BUILDING", Q2977: "BUILDING", Q55488: "BUILDING",
  Q11424: "FILM", Q24869: "FILM", Q93204: "FILM", Q202866: "FILM", Q24862: "FILM", Q5398426: "FILM", Q506240: "FILM",
  Q25379: "PLAY", Q7777570: "PLAY",
  Q5185279: "POETRY", Q12106333: "POETRY", Q482: "POETRY", Q102166: "POETRY", Q37484: "POETRY",
  Q25372: "PLAY", Q80930: "PLAY", Q40831: "PLAY",
  Q7725634: "BOOK", Q8261: "BOOK", Q571: "BOOK", Q49084: "BOOK", Q149537: "BOOK", Q47461344: "BOOK", Q1279564: "BOOK",
  Q464980: "EXHIBITION", Q667276: "EXHIBITION",
  Q7889: "MEDIA_WORK", Q20437094: "MEDIA_WORK",
  Q482994: "ALBUM", Q208569: "ALBUM", Q134556: "SINGLE", Q7366: "SONG", Q105543609: "COMPOSITION", Q207628: "COMPOSITION",
};

const BY_RELATION: Record<string, WorkType> = { P50: "BOOK", P57: "FILM", P84: "BUILDING", P175: "ALBUM", P86: "COMPOSITION" };
const BY_DISCIPLINE: Record<Discipline, WorkType> = {
  MUSIC: "OTHER", PAINTING: "PAINTING", SCULPTURE: "SCULPTURE", ARCHITECTURE_DESIGN: "BUILDING", ACTING: "ROLE", DIRECTING: "FILM", LITERATURE: "BOOK", DIGITAL_MEDIA: "MEDIA_WORK",
};

/** Classes too general to decide on while a more specific one is known ("literary work" says nothing of poem vs play). */
const GENERIC_CLASSES = new Set(["Q7725634", "Q47461344", "Q571"]);

/**
 * The work type of D-140: an actor's film is a `ROLE` (unless the actor also directed it); otherwise the item's class
 * (P31), form (P7937) or genre (P136) — a specific one before "literary work" or "book" —, else what the relation
 * implies (author → book, director → film, architect → building), else the discipline.
 */
export function workTypeOf(relations: readonly string[], classes: readonly string[], primary: Discipline): WorkType {
  if (relations.includes("P161") && !relations.includes("P57")) return "ROLE";
  for (const generic of [false, true]) {
    for (const c of classes) {
      const t = TYPE_BY_CLASS[c];
      if (t && GENERIC_CLASSES.has(c) === generic) return t;
    }
  }
  for (const r of relations) {
    const t = BY_RELATION[r];
    if (t) return t;
  }
  return BY_DISCIPLINE[primary];
}

/** The query for one artist: `P800` forward, every other relation reversed; grouped by work, most notable first. */
export function worksQuery(qid: string, relations: readonly string[]): string {
  const branches = relations.map((r) => (r === "P800" ? `{ wd:${qid} wdt:P800 ?work . BIND("P800" AS ?rel) }` : `{ ?work wdt:${r} wd:${qid} . BIND("${r}" AS ?rel) }`));
  return [
    `SELECT ?work (GROUP_CONCAT(DISTINCT ?rel; separator=" ") AS ?rels) (GROUP_CONCAT(DISTINCT ?type; separator=" ") AS ?types)`,
    `(MIN(?date) AS ?when) (SAMPLE(?img) AS ?image) (SAMPLE(?yt) AS ?youtube) (SAMPLE(?ukLabel) AS ?uk) (SAMPLE(?enLabel) AS ?en)`,
    `(SAMPLE(?ukTitle) AS ?ukwiki) (SAMPLE(?enTitle) AS ?enwiki) (MAX(?n) AS ?sitelinks) WHERE {`,
    branches.join(" UNION "),
    `OPTIONAL { ?work wdt:P31|wdt:P7937|wdt:P136 ?class . BIND(STRAFTER(STR(?class), "/entity/") AS ?type) }`,
    `OPTIONAL { ?work wdt:P577|wdt:P571|wdt:P1191|wdt:P580 ?date }`,
    `OPTIONAL { ?work wdt:P18 ?img }`,
    `OPTIONAL { ?work wdt:P1651 ?yt }`,
    `OPTIONAL { ?work rdfs:label ?ukLabel . FILTER(LANG(?ukLabel) = "uk") }`,
    `OPTIONAL { ?work rdfs:label ?enLabel . FILTER(LANG(?enLabel) = "en") }`,
    `OPTIONAL { ?ukArticle schema:about ?work ; schema:isPartOf <https://uk.wikipedia.org/> ; schema:name ?ukTitle }`,
    `OPTIONAL { ?enArticle schema:about ?work ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?enTitle }`,
    `OPTIONAL { ?work wikibase:sitelinks ?n }`,
    `} GROUP BY ?work ORDER BY DESC(?sitelinks) LIMIT ${MAX_QUERY_WORKS}`,
  ].join("\n");
}

function yearOf(value: string | undefined): number | null {
  const m = value?.match(/^(\d{1,4})-/);
  const y = m ? Number(m[1]) : NaN;
  return Number.isInteger(y) && y > 0 ? y : null;
}

function wikiUrl(lang: "uk" | "en", title: string): string {
  return `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(" ", "_"))}`;
}

/** `http://commons.wikimedia.org/wiki/Special:FilePath/A%20b.jpg` → `A b.jpg`. */
export function commonsFileName(value: string | undefined): string | null {
  const m = value?.match(/Special:FilePath\/(.+)$/);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]!).replaceAll("_", " ");
  } catch {
    return null;
  }
}

/** Parses the query service's answer. Works without any title in uk or en are dropped (a bare QID tells the reader nothing). */
export function parseWorks(data: SparqlResponse, primary: Discipline): WikidataWork[] {
  const out: WikidataWork[] = [];
  for (const b of data.results?.bindings ?? []) {
    const qid = b.work?.value.match(/\/entity\/(Q\d+)$/)?.[1];
    if (!qid || out.some((w) => w.qid === qid)) continue;
    const ukwiki = b.ukwiki?.value;
    const enwiki = b.enwiki?.value;
    const title = (b.uk?.value ?? b.en?.value ?? ukwiki ?? enwiki ?? "").replace(/\s+/g, " ").trim();
    if (!title) continue;
    const relations = (b.rels?.value ?? "").split(" ").filter(Boolean);
    const classes = (b.types?.value ?? "").split(" ").filter(Boolean);
    const yt = b.youtube?.value ?? null;
    out.push({
      qid,
      title,
      year: yearOf(b.when?.value),
      type: workTypeOf(relations, classes, primary),
      url: ukwiki ? wikiUrl("uk", ukwiki) : enwiki ? wikiUrl("en", enwiki) : `https://www.wikidata.org/wiki/${qid}`,
      relations,
      sitelinks: Number(b.sitelinks?.value ?? 0) || 0,
      image: commonsFileName(b.image?.value),
      youtubeId: yt && /^[A-Za-z0-9_-]{11}$/.test(yt) ? yt : null,
    });
  }
  return out;
}

/** `P800` works first, then by notability (sitelinks), at most `max`; the result in chronological order (undated last). */
export function chooseWorks(works: readonly WikidataWork[], max: number): WikidataWork[] {
  const ranked = [...works].sort((a, b) => Number(b.relations.includes("P800")) - Number(a.relations.includes("P800")) || b.sitelinks - a.sitelinks);
  return ranked.slice(0, max).sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999) || b.sitelinks - a.sitelinks);
}

export function workCandidate(w: WikidataWork): WorkCandidate {
  return { id: `work-wd-${w.qid}`, title: w.title, year: w.year, type: w.type, url: w.url, sourceId: "wikidata", wikidataId: w.qid, relations: w.relations };
}

/**
 * The artist's works from the Wikidata Query Service (D-140): notable works and works by the discipline's relations,
 * identified only by the artist's own Wikidata id. Never throws: failures go into `errors`.
 */
export async function wikidataWorks(qid: string, relations: readonly string[], primary: Discipline, opts: SourceOptions = {}): Promise<{ works: WikidataWork[]; errors: SourceError[] }> {
  if (!/^Q\d+$/.test(qid)) return { works: [], errors: [{ source: SOURCE, message: `Некоректний Wikidata ID «${qid}»` }] };
  if (relations.length === 0) return { works: [], errors: [] };
  try {
    const url = buildUrl(SPARQL, { query: worksQuery(qid, relations), format: "json" });
    const res = await fetchSourceJson<SparqlResponse>(SOURCE, url, { ...opts, accept: "application/sparql-results+json" });
    if ("error" in res) return { works: [], errors: [res.error] };
    return { works: parseWorks(res.data, primary), errors: [] };
  } catch (e) {
    return { works: [], errors: [{ source: SOURCE, message: errorMessage(e) }] };
  }
}

/** Films and other works with a YouTube id on Wikidata (P1651) as video candidates. */
export function workVideos(works: readonly WikidataWork[]): VideoCandidate[] {
  return works.filter((w) => w.youtubeId).map((w) => ({ id: `yt-${w.youtubeId}`, youtubeId: w.youtubeId!, title: w.title, publishedAt: null, sourceId: "wikidata" }));
}
