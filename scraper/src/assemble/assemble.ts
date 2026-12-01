import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import type { EnrichmentInput } from "../backend/types.ts";
import { bundleHash } from "../collect/collect.ts";
import { loadBundle } from "../claude/batch.ts";
import { readDraft } from "../claude/drafts.ts";
import type { AnyDraft, ArtsProfileDraft } from "../claude/schema.ts";
import { isValidEmbed } from "../sources/embedIds.ts";
import { collapseWhitespace, truncateText } from "../sources/text.ts";
import type { ArtistBundle } from "../sources/types.ts";
import { writeJsonAtomic } from "../store/files.ts";
import { readState, writeState } from "../store/state.ts";
import { isWireUrl, MAX_AI_MODEL_CHARS, MAX_ALT_CHARS, MAX_BIOGRAPHY_CHARS, MAX_ITEMS, MAX_PARAGRAPH_CHARS, MAX_WORKS, MAX_PARAGRAPHS, MAX_URL_CHARS } from "./schema.ts";

export interface Dropped {
  kind: string;
  /** Without ids, so reasons can be counted across artists. */
  reason: string;
}

export interface AssembleResult {
  input: EnrichmentInput;
  contentHash: string;
  dropped: Dropped[];
}

const WIKIPEDIA_LICENSE = "CC BY-SA 4.0";
/** A work title taken from a document (not from a candidate) is cut to this length. */
const MAX_WORK_TITLE_CHARS = 300;
/** A year outside this range in a document-derived work is a slip, not a date: it becomes null. */
const MIN_WORK_YEAR = 800;
const MAX_WORK_YEAR = 2100;

/** An arts draft (D-140): its works carry a type and may come from documents. A music draft's works are bare picks. */
export function isArtsDraft(draft: AnyDraft): draft is ArtsProfileDraft {
  return draft.works.some((w) => "type" in w);
}

/** Stable JSON: object keys sorted at every level. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => [k, canonical(v)]));
  }
  return value;
}

/** SHA-256 of the canonical JSON of `input` without its own `contentHash`. */
export function contentHashOf(input: Omit<EnrichmentInput, "contentHash">): string {
  const { contentHash: _ignored, ...rest } = input as EnrichmentInput;
  return createHash("sha256").update(JSON.stringify(canonical(rest))).digest("hex");
}

function parseHttp(raw: string | null | undefined, httpsOnly = false): URL | null {
  if (!raw || raw.length > MAX_URL_CHARS) return null;
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" || (!httpsOnly && u.protocol === "http:") ? u : null;
  } catch {
    return null;
  }
}

/** Why an item (or an optional URL) was dropped: the URL is http(s), but the server's `java.net.URI` would refuse it. */
export const UNSAFE_URL = "URL із символами, яких не приймає сервер";

/** Characters `java.net.URI` refuses but that may legally appear percent-encoded in a path, query or fragment. */
const JDK_ENCODE = /[\p{Cc} "<>\\^`{|}]/gu;

/**
 * Percent-encodes what `java.net.URI` refuses in the path, query and fragment of a `new URL().href`, whatever the
 * Node version (WHATWG encodes `^` only in newer ones). The `scheme://authority` part and existing `%XX` stay as is.
 */
export function encodeForJdk(href: string): string {
  const m = /^([a-z][a-z0-9+.-]*:\/\/[^/?#]*)([\s\S]*)$/i.exec(href);
  if (!m) return href;
  return m[1]! + m[2]!.replace(JDK_ENCODE, (c) => [...new TextEncoder().encode(c)].map((b) => `%${b.toString(16).toUpperCase().padStart(2, "0")}`).join(""));
}

/**
 * `raw` in the form sent to the server: `new URL(raw).href` (punycode host, percent-encoded spaces and non-ASCII), then `^|{}` and the like percent-encoded by `encodeForJdk`.
 * `url` is null when `raw` is no http(s) URL, or, with `unsafe`, when even that form is refused by the backend.
 */
export function wireUrl(raw: string | null | undefined, httpsOnly = false): { url: string | null; unsafe: boolean } {
  const u = parseHttp(raw, httpsOnly);
  if (!u) return { url: null, unsafe: false };
  const href = encodeForJdk(u.href);
  return isWireUrl(href, httpsOnly) ? { url: href, unsafe: false } : { url: null, unsafe: true };
}

/** Key for comparing URLs: no scheme difference, `www.`, fragment, trailing slash or utm parameters. */
export function normalizeUrl(raw: string): string | null {
  const u = parseHttp(raw);
  if (!u) return null;
  const params = [...u.searchParams.entries()].filter(([k]) => !k.toLowerCase().startsWith("utm_")).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const query = params.length ? `?${params.map(([k, v]) => `${k}=${v}`).join("&")}` : "";
  const path = u.pathname.replace(/\/+$/, "");
  return `${u.hostname.replace(/^www\./, "")}${path}${query}`;
}

/** Every URL the bundle itself vouches for: SAME documents, candidates of non-excluded sources, the artist's own links, and URLs written in document texts. */
function bundleUrlKeys(bundle: ArtistBundle, citable: Set<string>, excluded: Set<string>): Set<string> {
  const keys = new Set<string>();
  const add = (raw: string | null | undefined) => {
    const k = raw ? normalizeUrl(raw) : null;
    if (k) keys.add(k);
  };
  const c = {
    photos: bundle.candidates.photos.filter((x) => !excluded.has(x.sourceId)),
    works: bundle.candidates.works.filter((x) => !excluded.has(x.sourceId)),
    projects: bundle.candidates.projects.filter((x) => !excluded.has(x.sourceId)),
    music: bundle.candidates.music.filter((x) => !excluded.has(x.sourceId)),
    links: bundle.candidates.links.filter((x) => !excluded.has(x.sourceId)),
  };
  for (const d of bundle.documents.filter((x) => citable.has(x.id))) {
    add(d.url);
    for (const m of d.text.match(/https?:\/\/[^\s<>"'()[\]]+/g) ?? []) add(m.replace(/[.,;:!?]+$/, ""));
  }
  for (const p of c.photos) {
    add(p.url);
    add(p.credit.sourceUrl);
  }
  for (const x of [...c.works, ...c.projects]) add(x.url);
  for (const x of [...c.music, ...c.links]) add(x.url);
  for (const l of bundle.artist.links) add(l.url);
  add(bundle.artist.youtubeChannelUrl);
  add(bundle.externalIds.website);
  return keys;
}

const cut = (text: string, max: number) => truncateText(text.trim(), max).trimEnd();

/**
 * Turns Claude's draft and the bundle into the exact `EnrichmentInput`. Everything not backed by the bundle is dropped
 * and every cap is applied here (the draft schema has none). Pure and deterministic: same input, same `contentHash`.
 * `model` is the model that served the draft.
 */
export function assemble(bundle: ArtistBundle, draft: AnyDraft, model: string): AssembleResult {
  const dropped: Dropped[] = [];
  const drop = (kind: string, reason: string) => void dropped.push({ kind, reason });
  /** An optional URL in its wire form; one the server would refuse becomes null, and that is said in `dropped`. */
  const optionalUrl = (kind: string, raw: string | null | undefined, httpsOnly = false): string | null => {
    const w = wireUrl(raw, httpsOnly);
    if (w.unsafe) drop(kind, `${UNSAFE_URL} (замінено на null)`);
    return w.url;
  };

  // verdicts: only SAME documents may be cited; a document that is not SAME (DIFFERENT, UNSURE) also takes its candidates away
  const verdict = new Map(draft.sourceChecks.map((c) => [c.documentId, c.verdict]));
  const docs = new Map(bundle.documents.map((d) => [d.id, d]));
  const citable = new Set(bundle.documents.filter((d) => verdict.get(d.id) === "SAME").map((d) => d.id));
  const different = new Set(bundle.documents.filter((d) => !citable.has(d.id)).map((d) => d.id));

  /** Document ids Claude cited that exist and may be cited, first occurrence only. */
  const citedDocs = (ids: string[]): string[] => [...new Set(ids)].filter((id) => citable.has(id));

  /** Picks candidates by id; `build` returns the item or the reason it cannot be used. */
  function pick<C extends { id: string; sourceId: string }, T>(kind: string, picks: { candidateId: string }[], pool: C[], build: (c: C, index: number) => T | string): T[] {
    const byId = new Map(pool.map((c) => [c.id, c]));
    const seen = new Set<string>();
    const out: T[] = [];
    for (const p of picks) {
      const c = byId.get(p.candidateId);
      if (!c) drop(kind, "невідомий candidateId");
      else if (seen.has(c.id)) drop(kind, "повтор");
      else if (different.has(c.sourceId)) drop(kind, "джерело з вердиктом не SAME");
      else {
        seen.add(c.id);
        const item = build(c, out.length);
        if (typeof item === "string") drop(kind, item);
        else if (out.length >= MAX_ITEMS) drop(kind, `понад ${MAX_ITEMS}`);
        else out.push(item as T);
      }
    }
    return out;
  }

  // biography
  let biography: EnrichmentInput["biography"] = null;
  if (draft.biography) {
    const paragraphs: string[] = [];
    const cited: string[] = [];
    let total = 0;
    for (const p of draft.biography.paragraphs) {
      const text = cut(p.text, MAX_PARAGRAPH_CHARS);
      const ids = citedDocs(p.documentIds);
      if (!text) drop("biography", "порожній абзац");
      else if (ids.length === 0) drop("biography", "абзац без відомого джерела з вердиктом SAME");
      else if (paragraphs.length >= MAX_PARAGRAPHS) drop("biography", `понад ${MAX_PARAGRAPHS} абзаців`);
      else if (total + text.length > MAX_BIOGRAPHY_CHARS) drop("biography", `понад ${MAX_BIOGRAPHY_CHARS} символів`);
      else {
        paragraphs.push(text);
        total += text.length;
        for (const id of ids) if (!cited.includes(id)) cited.push(id);
      }
    }
    if (paragraphs.length > 0) {
      const sources: { title: string; url: string }[] = [];
      for (const id of cited) {
        const d = docs.get(id)!;
        // a research document stands for the pages its notes came from
        for (const s of d.sources?.length ? d.sources : [{ title: d.title, url: d.url }]) {
          const { url, unsafe } = wireUrl(s.url);
          if (!url) drop("biography", unsafe ? UNSAFE_URL : "джерело без http(s) URL");
          else if (sources.some((x) => x.url === url)) continue;
          else if (sources.length >= MAX_ITEMS) drop("biography", `понад ${MAX_ITEMS} джерел`);
          else sources.push({ title: collapseWhitespace(s.title) || url, url });
        }
      }
      const wikipedia = draft.biography.usesWikipediaText || cited.some((id) => docs.get(id)!.kind === "WIKIPEDIA");
      biography = { paragraphs, sources, license: wikipedia ? WIKIPEDIA_LICENSE : null };
    } else {
      drop("biography", "жодного дійсного абзацу");
    }
  }

  const c = bundle.candidates;

  const seenPhotoUrls = new Set<string>();
  const images = pick("photos", draft.photos, c.photos, (p): EnrichmentInput["images"][number] | string => {
    const { url, unsafe } = wireUrl(p.url, true);
    const source = wireUrl(p.credit.sourceUrl);
    const sourceUrl = source.url;
    if (!url) return unsafe ? UNSAFE_URL : "URL фото не https";
    if (!sourceUrl) return source.unsafe ? UNSAFE_URL : "немає credit.sourceUrl";
    const key = normalizeUrl(url)!;
    if (seenPhotoUrls.has(key)) return "повтор";
    seenPhotoUrls.add(key);
    const alt = draft.photos.find((x) => x.candidateId === p.id)?.alt ?? "";
    return {
      url,
      thumbUrl: optionalUrl("photos", p.thumbUrl, true),
      alt: cut(collapseWhitespace(alt), MAX_ALT_CHARS),
      credit: { author: p.credit.author, license: p.credit.license, licenseUrl: optionalUrl("photos", p.credit.licenseUrl), sourceUrl },
      store: p.storeAllowed,
    };
  });

  const works = isArtsDraft(draft)
    ? artsWorks(draft.works)
    : pick("works", draft.works, c.works, (w): EnrichmentInput["works"][number] | string => {
        const title = collapseWhitespace(w.title);
        return title ? { title, year: w.year, type: w.type, url: optionalUrl("works", w.url) } : "порожня назва";
      });

  /**
   * Arts works (D-140): a table pick keeps the candidate's title, year and url with the type Claude chose; a work named
   * only in the documents needs a title and a SAME document, and has no url (nothing in the bundle vouches for one).
   */
  function artsWorks(picks: ArtsProfileDraft["works"]): EnrichmentInput["works"] {
    const byId = new Map(c.works.map((w) => [w.id, w]));
    const seen = new Set<string>();
    const out: EnrichmentInput["works"] = [];
    for (const w of picks) {
      let item: EnrichmentInput["works"][number] | null = null;
      let reason: string | null = null;
      if (w.candidateId !== null) {
        const cand = byId.get(w.candidateId);
        if (!cand) reason = "невідомий candidateId";
        else if (different.has(cand.sourceId)) reason = "джерело з вердиктом не SAME";
        else {
          const title = collapseWhitespace(cand.title);
          if (!title) reason = "порожня назва";
          else if (seen.has(cand.id)) reason = "повтор";
          else {
            seen.add(cand.id);
            item = { title, year: cand.year, type: w.type, url: optionalUrl("works", cand.url) };
          }
        }
      } else {
        const title = cut(collapseWhitespace(w.title ?? ""), MAX_WORK_TITLE_CHARS);
        const year = w.year !== null && w.year >= MIN_WORK_YEAR && w.year <= MAX_WORK_YEAR ? w.year : null;
        if (!title) reason = "порожня назва";
        else if (citedDocs(w.documentIds).length === 0) reason = "немає джерела з вердиктом SAME";
        else item = { title, year, type: w.type, url: null };
      }
      if (item && !reason) {
        const key = `${item.title.toLowerCase()}|${item.year ?? ""}`;
        if (seen.has(key)) reason = "повтор";
        else if (out.length >= MAX_WORKS) reason = `понад ${MAX_WORKS}`;
        else {
          seen.add(key);
          out.push(item);
        }
      }
      if (reason) drop("works", reason);
    }
    return out;
  }

  const music = pick("music", draft.music, c.music, (m): EnrichmentInput["music"][number] | string => {
    if (!isValidEmbed(m.provider, m.kind, m.externalId)) return "недійсний externalId плеєра";
    const { url, unsafe } = wireUrl(m.url);
    if (!url) return unsafe ? UNSAFE_URL : "URL плеєра не http(s)";
    return { provider: m.provider, kind: m.kind, externalId: m.externalId, title: m.title === null ? null : collapseWhitespace(m.title) || null, url };
  });

  const videos = pick("videos", draft.videos, c.videos, (v): EnrichmentInput["videos"][number] | string => {
    if (!/^[A-Za-z0-9_-]{11}$/.test(v.youtubeId)) return "недійсний youtubeId";
    return { youtubeId: v.youtubeId, title: collapseWhitespace(v.title) || v.youtubeId };
  });

  const seenLinks = new Set<string>();
  const links = pick("links", draft.links, c.links, (l): EnrichmentInput["links"][number] | string => {
    const { url, unsafe } = wireUrl(l.url);
    const key = url ? normalizeUrl(url) : null;
    if (!url || !key) return unsafe ? UNSAFE_URL : "URL посилання не http(s)";
    if (seenLinks.has(key)) return "повтор за URL";
    seenLinks.add(key);
    return { platform: l.platform, url };
  });

  // projects and products without a candidate: their url must come from the bundle, and they need a citable source
  const known = bundleUrlKeys(bundle, citable, different);
  const ownUrl = (kind: string, raw: string | null): string | null => {
    if (!raw) return null;
    const key = parseHttp(raw) ? normalizeUrl(raw) : null;
    if (!key || !known.has(key)) {
      drop(kind, "url не знайдено в пакеті (замінено на null)");
      return null;
    }
    return optionalUrl(kind, raw);
  };
  const projectsById = new Map(c.projects.map((p) => [p.id, p]));
  const projects: EnrichmentInput["projects"] = [];
  const seenProjects = new Set<string>();
  for (const p of draft.projects) {
    const cand = p.candidateId === null ? null : (projectsById.get(p.candidateId) ?? undefined);
    const name = collapseWhitespace(p.name) || (cand ? collapseWhitespace(cand.name) : "");
    let reason: string | null = null;
    if (cand === undefined) reason = "невідомий candidateId";
    else if (cand && different.has(cand.sourceId)) reason = "джерело з вердиктом не SAME";
    else if (!cand && citedDocs(p.documentIds).length === 0) reason = "немає джерела з вердиктом SAME";
    else if (!name) reason = "порожня назва";
    else if (seenProjects.has(cand ? cand.id : name.toLowerCase())) reason = "повтор";
    else if (projects.length >= MAX_ITEMS) reason = `понад ${MAX_ITEMS}`;
    if (reason) {
      drop("projects", reason);
      continue;
    }
    seenProjects.add(cand ? cand.id : name.toLowerCase());
    let url: string | null;
    if (cand) url = optionalUrl("projects", cand.url);
    else url = ownUrl("projects", p.url);
    projects.push({
      name,
      role: cut(collapseWhitespace(p.role ?? ""), 200) || (cand?.role ?? null),
      years: cut(collapseWhitespace(p.years ?? ""), 100) || (cand?.years ?? null),
      url,
      musicianSlug: cand?.musicianSlug ?? null,
    });
  }

  const products: EnrichmentInput["products"] = [];
  for (const p of draft.products) {
    const title = collapseWhitespace(p.title);
    if (!title) drop("products", "порожня назва");
    else if (citedDocs(p.documentIds).length === 0) drop("products", "немає джерела з вердиктом SAME");
    else if (products.length >= MAX_ITEMS) drop("products", `понад ${MAX_ITEMS}`);
    else {
      products.push({ title, kind: p.kind, year: p.year, url: ownUrl("products", p.url) });
    }
  }

  const body: Omit<EnrichmentInput, "contentHash"> = { aiModel: model.slice(0, MAX_AI_MODEL_CHARS), biography, images, works, videos, music, projects, products, links };
  const contentHash = contentHashOf(body);
  return { input: { contentHash, ...body }, contentHash, dropped };
}

export function outPath(dataDir: string, id: string): string {
  return join(dataDir, "out", `${id}.json`);
}

export async function readOut(dataDir: string, id: string): Promise<EnrichmentInput | null> {
  try {
    return JSON.parse(await readFile(outPath(dataDir, id), "utf8")) as EnrichmentInput;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}

export interface AssembleSummary {
  assembled: number;
  /** Out files that were already up to date. */
  unchanged: number;
  /** Artists with a bundle but no usable draft; their old out files are removed. */
  withoutDraft: number;
  dropped: number;
}

/**
 * The `assemble` stage: for every bundle with a usable draft (synthesis `done`, its `bundleHash` equal to the current
 * bundle's hash, its `promptVersion` equal to the draft file's) writes `out/<id>.json` and `state.assemble`.
 * Artists without a usable draft lose a stale out file, so `export` never sends an old profile.
 */
export async function runAssemble(cfg: { dataDir: string }, opts: { ids?: string[] | null; limit?: number | null } = {}): Promise<AssembleSummary> {
  const summary: AssembleSummary = { assembled: 0, unchanged: 0, withoutDraft: 0, dropped: 0 };
  let files: string[] = [];
  try {
    files = await readdir(join(cfg.dataDir, "bundles"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
  const wanted = opts.ids ? new Set(opts.ids) : null;
  let n = 0;
  for (const id of files.filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)).sort()) {
    const state = await readState(id, cfg.dataDir);
    if (!state) continue;
    if (wanted && !wanted.has(id) && !wanted.has(state.slug)) continue;
    const bundle = await loadBundle(cfg.dataDir, id);
    const synth = state.synthesize;
    const file = synth?.status === "done" ? await readDraft(cfg.dataDir, id) : null;
    const usable = !!synth && !!file && synth.bundleHash === bundleHash(bundle) && file.bundleHash === synth.bundleHash && file.promptVersion === synth.promptVersion;
    if (!usable) {
      if (state.assemble || (await readOut(cfg.dataDir, id))) {
        await rm(outPath(cfg.dataDir, id), { force: true });
        delete state.assemble;
        await writeState(state, cfg.dataDir);
      }
      summary.withoutDraft++;
      continue;
    }
    if (opts.limit && n >= opts.limit) continue;
    n++;
    const r = assemble(bundle, file.draft, synth.servedBy ?? file.model ?? synth.model);
    const existing = await readOut(cfg.dataDir, id);
    if (existing?.contentHash === r.contentHash && state.assemble?.contentHash === r.contentHash && state.assemble.bundleHash === synth.bundleHash) {
      summary.unchanged++;
      continue;
    }
    await mkdir(join(cfg.dataDir, "out"), { recursive: true });
    await writeJsonAtomic(outPath(cfg.dataDir, id), r.input);
    state.assemble = { at: new Date().toISOString(), bundleHash: synth.bundleHash, promptVersion: synth.promptVersion, contentHash: r.contentHash, dropped: r.dropped.slice(0, 200) };
    await writeState(state, cfg.dataDir);
    summary.assembled++;
    summary.dropped += r.dropped.length;
  }
  return summary;
}
