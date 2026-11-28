import { buildUrl, errorMessage, fetchSourceJson, type SourceOptions } from "./fetch.ts";
import type { ExternalIds, ProjectCandidate, SourceError } from "./types.ts";

interface Snak {
  datavalue?: { value: unknown };
}
interface Claim {
  mainsnak: Snak;
  rank?: "preferred" | "normal" | "deprecated";
}
interface Entity {
  id?: string;
  claims?: Record<string, Claim[]>;
  sitelinks?: Record<string, { title: string }>;
}
interface EntityDataResponse {
  entities?: Record<string, Entity>;
}
interface LabelsResponse {
  entities?: Record<string, { labels?: Record<string, { value: string }> }>;
}

export interface WikidataMember {
  qid: string;
  name: string;
}

export type WikidataResult = ExternalIds & {
  image?: string;
  /** Titles of the Wikipedia articles from the entity's sitelinks. */
  sitelinks: { uk?: string; en?: string };
  members: WikidataMember[];
  memberOf: WikidataMember[];
  errors: SourceError[];
};

const STRING_PROPS: [string, keyof ExternalIds][] = [
  ["P434", "musicbrainz"],
  ["P2722", "deezer"],
  ["P2850", "apple"],
  ["P1902", "spotify"],
  ["P2397", "youtubeChannel"],
  ["P3040", "soundcloud"],
  ["P3283", "bandcamp"],
  ["P1953", "discogs"],
  ["P373", "commonsCategory"],
  ["P856", "website"],
];

/** Wikibase accepts up to 50 ids per `wbgetentities` call. */
const LABEL_BATCH = 50;

function stringValues(entity: Entity, prop: string): string[] {
  const claims = (entity.claims?.[prop] ?? []).filter((c) => c.rank !== "deprecated");
  claims.sort((a, b) => Number(b.rank === "preferred") - Number(a.rank === "preferred"));
  return claims.map((c) => c.mainsnak.datavalue?.value).filter((v): v is string => typeof v === "string" && v.trim() !== "");
}

function itemIds(entity: Entity, prop: string): string[] {
  const out: string[] = [];
  for (const c of entity.claims?.[prop] ?? []) {
    if (c.rank === "deprecated") continue;
    const v = c.mainsnak.datavalue?.value as { id?: unknown } | undefined;
    if (typeof v?.id === "string" && /^Q\d+$/.test(v.id) && !out.includes(v.id)) out.push(v.id);
  }
  return out;
}

async function labels(qids: string[], opts: SourceOptions, errors: SourceError[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (let i = 0; i < qids.length; i += LABEL_BATCH) {
    const url = buildUrl("https://www.wikidata.org/w/api.php", {
      action: "wbgetentities",
      ids: qids.slice(i, i + LABEL_BATCH).join("|"),
      props: "labels",
      languages: "uk|en",
      format: "json",
    });
    const res = await fetchSourceJson<LabelsResponse>("wikidata", url, opts);
    if ("error" in res) {
      errors.push(res.error);
      continue;
    }
    for (const [qid, e] of Object.entries(res.data.entities ?? {})) {
      const name = e.labels?.uk?.value ?? e.labels?.en?.value;
      if (name) out.set(qid, name);
    }
  }
  return out;
}

/** External ids, image, Wikipedia titles and members/groups of a Wikidata item. Never throws: failures go into `errors`. */
export async function wikidataIds(qid: string, opts: SourceOptions = {}): Promise<WikidataResult> {
  const result: WikidataResult = { sitelinks: {}, members: [], memberOf: [], errors: [] };
  try {
    const res = await fetchSourceJson<EntityDataResponse>("wikidata", `https://www.wikidata.org/wiki/Special:EntityData/${encodeURIComponent(qid)}.json`, opts);
    if ("error" in res) {
      result.errors.push(res.error);
      return result;
    }
    const entity = res.data.entities?.[qid] ?? Object.values(res.data.entities ?? {})[0];
    if (!entity) {
      result.errors.push({ source: "wikidata", message: `${qid}: у відповіді немає сутності` });
      return result;
    }
    result.wikidata = qid;
    for (const [prop, key] of STRING_PROPS) {
      const value = stringValues(entity, prop)[0];
      if (value) result[key] = value;
    }
    const image = stringValues(entity, "P18")[0];
    if (image) result.image = image;
    const uk = entity.sitelinks?.ukwiki?.title;
    const en = entity.sitelinks?.enwiki?.title;
    if (uk) result.sitelinks.uk = uk;
    if (en) result.sitelinks.en = en;

    const memberIds = itemIds(entity, "P527");
    const memberOfIds = [...new Set([...itemIds(entity, "P463"), ...itemIds(entity, "P361")])];
    const names = await labels([...new Set([...memberIds, ...memberOfIds])], opts, result.errors);
    const named = (ids: string[]) => ids.flatMap((id) => (names.has(id) ? [{ qid: id, name: names.get(id)! }] : []));
    result.members = named(memberIds);
    result.memberOf = named(memberOfIds);
  } catch (e) {
    result.errors.push({ source: "wikidata", message: errorMessage(e) });
  }
  return result;
}

/** Members and parent groups as project candidates, identified by their Wikidata ids. */
export function wikidataProjects(r: Pick<WikidataResult, "members" | "memberOf">): ProjectCandidate[] {
  const make = (m: WikidataMember, role: string | null): ProjectCandidate => ({
    id: `project-wd-${m.qid}`,
    name: m.name,
    role,
    years: null,
    url: `https://www.wikidata.org/wiki/${m.qid}`,
    wikidataId: m.qid,
    sourceId: "wikidata",
  });
  return [...r.members.map((m) => make(m, "учасник")), ...r.memberOf.map((m) => make(m, null))];
}
