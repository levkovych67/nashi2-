import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { assemble, contentHashOf, normalizeUrl, outPath, runAssemble, UNSAFE_URL, wireUrl } from "../src/assemble/assemble.ts";
import { isWireUrl, validateEnrichmentInput } from "../src/assemble/schema.ts";
import type { EnrichmentInput } from "../src/backend/types.ts";
import { bundleHash } from "../src/collect/collect.ts";
import { draftPath, recordOutcome } from "../src/claude/drafts.ts";
import { PROMPT_VERSION } from "../src/claude/prompt.ts";
import type { ProfileDraft } from "../src/claude/schema.ts";
import type { ArtistBundle, PhotoCandidate, SourceDocument } from "../src/sources/types.ts";
import { writeJsonAtomic } from "../src/store/files.ts";
import { readState, writeState } from "../src/store/state.ts";
import { bundlePath } from "../src/collect/collect.ts";
import { makeBundle, validDraft } from "./helpers/claude.ts";

const MODEL = "claude-opus-5-5";
const run = (b: ArtistBundle, d: ProfileDraft, model = MODEL) => assemble(b, d, model);
const draftWith = (over: Partial<ProfileDraft>): ProfileDraft => ({ ...validDraft(), ...over });

describe("assemble", () => {
  it("builds a valid EnrichmentInput from a good draft", () => {
    const b = makeBundle("a1");
    const { input, contentHash, dropped } = run(b, validDraft());
    expect(dropped).toEqual([]);
    expect(input.contentHash).toBe(contentHash);
    expect(input.aiModel).toBe(MODEL);
    expect(input.biography).toEqual({
      paragraphs: ["Абзац ok.", "Другий абзац."],
      sources: [
        { title: "Гурт a1", url: "https://uk.wikipedia.org/wiki/a1" },
        { title: "Офіційний сайт", url: "https://a1.example.com/" },
      ],
      license: "CC BY-SA 4.0",
    });
    expect(input.images).toEqual([
      {
        url: "https://upload.wikimedia.org/a/Band_live_2019.jpg?utm_source=x",
        thumbUrl: null,
        alt: "Гурт на концерті, 2019",
        credit: { author: "Автор Один", license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0", sourceUrl: "https://commons.wikimedia.org/wiki/File:Band_live_2019.jpg" },
        store: true,
      },
    ]);
    expect(input.works).toEqual([{ title: "Там, | де нас нема", year: 1998, type: "ALBUM", url: "https://musicbrainz.org/release-group/1" }]);
    expect(input.music).toEqual([{ provider: "DEEZER", kind: "ARTIST", externalId: "1", title: "Band", url: "https://www.deezer.com/artist/1" }]);
    expect(input.videos).toEqual([{ youtubeId: "dA9bVDdNaj4", title: "Пісня (official video)" }]);
    expect(input.projects).toEqual([{ name: "Святослав Вакарчук", role: "вокал", years: "1994–", url: "https://www.wikidata.org/wiki/Q2622781", musicianSlug: "svyatoslav-vakarchuk" }]);
    expect(input.products).toEqual([{ title: "Тур «Без меж»", kind: "TICKETS", year: 2026, url: null }]);
    expect(input.links).toEqual([{ platform: "BANDCAMP", url: "https://a1.bandcamp.com/" }]);
    expect(validateEnrichmentInput(input)).toBeNull();
  });

  it("drops unknown candidate ids (and repeats) and says why", () => {
    const d = draftWith({ photos: [{ candidateId: "nope", alt: "x" }, { candidateId: "photo-commons-1", alt: "a" }, { candidateId: "photo-commons-1", alt: "b" }], works: [{ candidateId: "ghost" }], music: [{ candidateId: "dz-artist-1" }] });
    const r = run(makeBundle("a1"), d);
    expect(r.input.images).toHaveLength(1);
    expect(r.input.images[0]!.alt).toBe("a");
    expect(r.input.works).toEqual([]);
    expect(r.dropped).toEqual(expect.arrayContaining([{ kind: "photos", reason: "невідомий candidateId" }, { kind: "photos", reason: "повтор" }, { kind: "works", reason: "невідомий candidateId" }]));
  });

  it("drops paragraphs without a known document and gives null for a biography with none left", () => {
    const some = run(makeBundle("a1"), draftWith({ biography: { paragraphs: [{ text: "Без джерела.", documentIds: [] }, { text: "Чуже.", documentIds: ["nope"] }, { text: "Добре.", documentIds: ["wp-uk", "nope"] }], usesWikipediaText: false } }));
    expect(some.input.biography?.paragraphs).toEqual(["Добре."]);
    expect(some.input.biography?.sources.map((s) => s.title)).toEqual(["Гурт a1"]);
    const none = run(makeBundle("a1"), draftWith({ biography: { paragraphs: [{ text: "Без джерела.", documentIds: [] }], usesWikipediaText: true } }));
    expect(none.input.biography).toBeNull();
    expect(run(makeBundle("a1"), draftWith({ biography: null })).input.biography).toBeNull();
  });

  it("does not cite UNSURE documents", () => {
    const d = draftWith({
      sourceChecks: [{ documentId: "wp-uk", verdict: "UNSURE" }, { documentId: "site", verdict: "SAME" }],
      biography: { paragraphs: [{ text: "Лише з сумнівного.", documentIds: ["wp-uk"] }, { text: "З обох.", documentIds: ["wp-uk", "site"] }], usesWikipediaText: false },
      products: [{ title: "Квитки", kind: "TICKETS", year: null, url: null, documentIds: ["wp-uk"] }],
    });
    const r = run(makeBundle("a1"), d);
    expect(r.input.biography?.paragraphs).toEqual(["З обох."]);
    expect(r.input.biography?.sources.map((s) => s.url)).toEqual(["https://a1.example.com/"]);
    expect(r.input.biography?.license).toBeNull(); // the Wikipedia document is not cited
    expect(r.input.products).toEqual([]);
  });

  it("removes DIFFERENT documents and the candidates of that source, keeps candidates of sources without a document", () => {
    const b = makeBundle("a1");
    const mb: SourceDocument = { id: "mb", kind: "MUSICBRAINZ", title: "MusicBrainz", url: "https://musicbrainz.org/artist/9", lang: null, license: null, text: "тезка" };
    b.documents.push(mb);
    const d = draftWith({
      sourceChecks: [...validDraft().sourceChecks, { documentId: "mb", verdict: "DIFFERENT" }],
      biography: { paragraphs: [{ text: "Про тезку.", documentIds: ["mb"] }, { text: "Про нас.", documentIds: ["mb", "wp-uk"] }], usesWikipediaText: false },
      projects: [
        { candidateId: "project-mb-2", name: "Денис Глінін", role: null, years: null, url: null, documentIds: ["wp-uk"] },
        { candidateId: "project-wd-Q2622781", name: "Вакарчук", role: null, years: null, url: null, documentIds: ["wp-uk"] },
      ],
      works: [{ candidateId: "work-mb-1" }, { candidateId: "work-dz-2" }],
      links: [{ candidateId: "link-mb-1" }],
    });
    const r = run(b, d);
    expect(r.input.biography?.paragraphs).toEqual(["Про нас."]);
    expect(r.input.biography?.sources.map((s) => s.title)).toEqual(["Гурт a1"]); // mb is not a source
    expect(r.input.works.map((w) => w.title)).toEqual(["Янанебібув"]); // deezer has no document: kept
    expect(r.input.projects.map((p) => p.name)).toEqual(["Вакарчук"]); // wikidata kept, mb dropped
    expect(r.input.links).toEqual([]);
    expect(r.input.images).toHaveLength(1);
  });

  it("treats UNSURE like DIFFERENT for candidates of that document's source, but keeps document-less sources", () => {
    const b = makeBundle("a1");
    b.documents.push({ id: "mb", kind: "MUSICBRAINZ", title: "MB", url: "https://musicbrainz.org/artist/9", lang: null, license: null, text: "?" });
    b.candidates.photos.push({ ...b.candidates.photos[0]!, id: "photo-mb", url: "https://upload.wikimedia.org/mb.jpg", sourceId: "mb" });
    const d = draftWith({
      sourceChecks: [...validDraft().sourceChecks, { documentId: "mb", verdict: "UNSURE" }],
      photos: [{ candidateId: "photo-mb", alt: "x" }, { candidateId: "photo-commons-1", alt: "y" }],
      works: [{ candidateId: "work-mb-1" }, { candidateId: "work-dz-2" }],
      projects: [{ candidateId: "project-mb-2", name: "Денис Глінін", role: null, years: null, url: null, documentIds: ["wp-uk"] }, { candidateId: "project-wd-Q2622781", name: "В", role: null, years: null, url: null, documentIds: ["wp-uk"] }],
    });
    const r = run(b, d);
    expect(r.input.images.map((i) => i.alt)).toEqual(["y"]);
    expect(r.input.works.map((w) => w.title)).toEqual(["Янанебібув"]);
    expect(r.input.projects.map((p) => p.name)).toEqual(["В"]);
  });

  it("does not accept a product url that appears only in an UNSURE document or in an excluded candidate", () => {
    const b = makeBundle("a1");
    b.documents.push({ id: "other", kind: "MUSICBRAINZ", title: "MB", url: "https://musicbrainz.org/artist/9", lang: null, license: null, text: "Див. https://shop.example.com/x" });
    const d = draftWith({
      sourceChecks: [...validDraft().sourceChecks, { documentId: "other", verdict: "UNSURE" }],
      products: [
        { title: "Крамниця", kind: "MERCH", year: null, url: "https://shop.example.com/x", documentIds: ["wp-uk"] },
        { title: "Реліз", kind: "RELEASE", year: null, url: "https://musicbrainz.org/release-group/1", documentIds: ["wp-uk"] },
      ],
    });
    expect(run(b, d).input.products.map((p) => p.url)).toEqual([null, "https://musicbrainz.org/release-group/1"]);
    const excludedSrc = makeBundle("a1");
    excludedSrc.documents.push({ id: "mb", kind: "MUSICBRAINZ", title: "MB", url: "https://musicbrainz.org/artist/9", lang: null, license: null, text: "?" });
    excludedSrc.candidates.works[0]!.sourceId = "mb"; // its url is no longer vouched for
    const d2 = draftWith({ sourceChecks: [...validDraft().sourceChecks, { documentId: "mb", verdict: "DIFFERENT" }], products: [{ title: "Реліз", kind: "RELEASE", year: null, url: "https://musicbrainz.org/release-group/1", documentIds: ["wp-uk"] }] });
    expect(run(excludedSrc, d2).input.products[0]!.url).toBeNull();
  });

  it("caps every list at 20 (25 photos give 20)", () => {
    const b = makeBundle("a1");
    const photos: PhotoCandidate[] = Array.from({ length: 25 }, (_, i) => ({ ...b.candidates.photos[0]!, id: `p${i}`, url: `https://upload.wikimedia.org/p${i}.jpg` }));
    b.candidates.photos = photos;
    const d = draftWith({ photos: photos.map((p) => ({ candidateId: p.id, alt: "x" })) });
    const r = run(b, d);
    expect(r.input.images).toHaveLength(20);
    expect(r.input.images[19]!.url).toContain("p19");
    expect(r.dropped.filter((x) => x.reason === "понад 20")).toHaveLength(5);
    const many = Array.from({ length: 25 }, (_, i) => ({ title: `Продукт ${i}`, kind: "OTHER" as const, year: null, url: null, documentIds: ["wp-uk"] }));
    expect(run(makeBundle("a1"), draftWith({ products: many })).input.products).toHaveLength(20);
  });

  it("caps the biography: 30 paragraphs, 2000 chars each (code points intact), 20000 in total, 20 sources", () => {
    const b = makeBundle("a1");
    const docs: SourceDocument[] = Array.from({ length: 25 }, (_, i) => ({ id: `d${i}`, kind: "WEBSITE", title: `Док ${i}`, url: `https://site${i}.example.com/`, lang: null, license: null, text: "x" }));
    b.documents = docs;
    const checks = docs.map((d) => ({ documentId: d.id, verdict: "SAME" as const }));
    const manySources = assemble(b, draftWith({ sourceChecks: checks, biography: { paragraphs: docs.map((d, i) => ({ text: `Абзац ${i}`, documentIds: [d.id] })), usesWikipediaText: false } }), MODEL);
    expect(manySources.input.biography?.sources).toHaveLength(20);
    expect(manySources.input.biography?.paragraphs).toHaveLength(25);

    const forty = Array.from({ length: 40 }, (_, i) => ({ text: `А${i}`, documentIds: ["d0"] }));
    const r30 = assemble(b, draftWith({ sourceChecks: checks, biography: { paragraphs: forty, usesWikipediaText: false } }), MODEL);
    expect(r30.input.biography?.paragraphs).toHaveLength(30);

    // 1999 + a surrogate pair: the cut must not leave half of the emoji
    const text = "а".repeat(1999) + "😀" + "хвіст";
    const cutIt = assemble(b, draftWith({ sourceChecks: checks, biography: { paragraphs: [{ text, documentIds: ["d0"] }], usesWikipediaText: false } }), MODEL);
    const para = cutIt.input.biography!.paragraphs[0]!;
    expect(para.length).toBeLessThanOrEqual(2000);
    expect(para).toBe("а".repeat(1999));
    expect(para).not.toMatch(/[\ud800-\udbff]$/);

    const big = Array.from({ length: 12 }, () => ({ text: "б".repeat(2000), documentIds: ["d0"] }));
    const total = assemble(b, draftWith({ sourceChecks: checks, biography: { paragraphs: big, usesWikipediaText: false } }), MODEL);
    expect(total.input.biography!.paragraphs).toHaveLength(10); // 10 × 2000 = 20 000
    expect(validateEnrichmentInput(total.input)).toBeNull();
  });

  it("sets the biography license from usesWikipediaText or a cited Wikipedia document", () => {
    const only = (docIds: string[], uses: boolean) => run(makeBundle("a1"), draftWith({ biography: { paragraphs: [{ text: "Текст.", documentIds: docIds }], usesWikipediaText: uses } })).input.biography!.license;
    expect(only(["site"], false)).toBeNull();
    expect(only(["site"], true)).toBe("CC BY-SA 4.0");
    expect(only(["wp-uk"], false)).toBe("CC BY-SA 4.0");
  });

  it("orders sources by first appearance in the kept paragraphs", () => {
    const d = draftWith({ biography: { paragraphs: [{ text: "Один.", documentIds: ["site"] }, { text: "Два.", documentIds: ["wp-uk", "site"] }], usesWikipediaText: false } });
    expect(run(makeBundle("a1"), d).input.biography?.sources.map((s) => s.title)).toEqual(["Офіційний сайт", "Гурт a1"]);
  });

  it("lists the pages of a cited research document as sources, not the document itself, without repeats", () => {
    const b = makeBundle("a1");
    b.documents.push({
      id: "research", kind: "RESEARCH", title: "Веб-дослідження Claude", url: "https://festival.example.com/2019", lang: "uk", license: null,
      text: "- Факт. Джерело: https://festival.example.com/2019",
      sources: [{ title: "Лайнап 2019", url: "https://festival.example.com/2019" }, { title: "Офіційний сайт", url: "https://a1.example.com/" }],
    });
    const d = draftWith({
      sourceChecks: [...validDraft().sourceChecks, { documentId: "research", verdict: "SAME" }],
      biography: { paragraphs: [{ text: "Один.", documentIds: ["site"] }, { text: "Два.", documentIds: ["research"] }], usesWikipediaText: false },
    });
    expect(run(b, d).input.biography?.sources).toEqual([
      { title: "Офіційний сайт", url: "https://a1.example.com/" },
      { title: "Лайнап 2019", url: "https://festival.example.com/2019" },
    ]);
  });

  it("photos: store comes from the candidate, alt is cut to 200, a non-https photo is dropped", () => {
    const b = makeBundle("a1");
    b.candidates.photos.push({ ...b.candidates.photos[0]!, id: "p-http", url: "http://example.com/x.jpg" });
    const d = draftWith({ photos: [{ candidateId: "photo-dz-1", alt: "ж".repeat(300) }, { candidateId: "photo-commons-1", alt: "ok" }, { candidateId: "p-http", alt: "x" }] });
    const r = run(b, d);
    expect(r.input.images.map((i) => i.store)).toEqual([false, true]);
    expect(r.input.images[0]!.alt).toHaveLength(200);
    expect(r.input.images).toHaveLength(2);
    expect(r.dropped).toContainEqual({ kind: "photos", reason: "URL фото не https" });
  });

  it("takes the project's musicianSlug from the candidate", () => {
    const r = run(makeBundle("a1"), validDraft());
    expect(r.input.projects[0]!.musicianSlug).toBe("svyatoslav-vakarchuk");
    const noCandidate = draftWith({ projects: [{ candidateId: null, name: "Нове тріо", role: null, years: null, url: null, documentIds: ["wp-uk"] }] });
    expect(run(makeBundle("a1"), noCandidate).input.projects).toEqual([{ name: "Нове тріо", role: null, years: null, url: null, musicianSlug: null }]);
  });

  it("keeps a product or project url only if it occurs in the texts or the bundle's urls", () => {
    const b = makeBundle("a1");
    b.documents[1]!.text += " Квитки: https://tickets.example.com/tour-2026.";
    const d = draftWith({
      projects: [
        { candidateId: null, name: "З сайту", role: null, years: null, url: "https://a1.example.com/", documentIds: ["site"] },
        { candidateId: null, name: "Вигаданий", role: null, years: null, url: "https://invented.example.org/band", documentIds: ["site"] },
      ],
      products: [
        { title: "Тур", kind: "TICKETS", year: null, url: "https://tickets.example.com/tour-2026", documentIds: ["site"] },
        { title: "Книга", kind: "BOOK", year: null, url: "https://invented.example.org/book", documentIds: ["site"] },
      ],
    });
    const r = run(b, d);
    expect(r.input.projects.map((p) => p.url)).toEqual(["https://a1.example.com/", null]);
    expect(r.input.products.map((p) => p.url)).toEqual(["https://tickets.example.com/tour-2026", null]);
    expect(r.dropped.filter((x) => x.reason.startsWith("url не знайдено"))).toHaveLength(2);
    // nothing in the output may carry a url the bundle does not have
    expect(JSON.stringify(r.input)).not.toContain("invented.example.org");
  });

  it("deduplicates links by normalized url", () => {
    const b = makeBundle("a1");
    b.candidates.links.push({ id: "l2", platform: "BANDCAMP", url: "http://www.A1.bandcamp.com", sourceId: "mb" }, { id: "l3", platform: "WEBSITE", url: "https://a1.example.com/?utm_source=x#top", sourceId: "mb" });
    const d = draftWith({ links: [{ candidateId: "link-mb-1" }, { candidateId: "l2" }, { candidateId: "l3" }] });
    const r = run(b, d);
    expect(r.input.links.map((l) => l.platform)).toEqual(["BANDCAMP", "WEBSITE"]);
    expect(normalizeUrl("https://www.Example.com/a/?utm_x=1&b=2#f")).toBe("example.com/a?b=2");
  });

  it("drops candidates the contract would reject (bad embed id, bad youtube id)", () => {
    const b = makeBundle("a1");
    b.candidates.music[1] = { ...b.candidates.music[1]!, externalId: "abc" }; // Spotify needs 22 chars
    b.candidates.videos.push({ id: "yt-bad", youtubeId: "short", title: "x", publishedAt: null, sourceId: "youtube" });
    const r = run(b, draftWith({ music: [{ candidateId: "sp-artist-abc" }], videos: [{ candidateId: "yt-bad" }] }));
    expect(r.input.music).toEqual([]);
    expect(r.input.videos).toEqual([]);
    expect(validateEnrichmentInput(r.input)).toBeNull();
  });

  it("gives the same contentHash for the same input, a different one for a changed input, and excludes the field itself", () => {
    const a = run(makeBundle("a1"), validDraft());
    const b = run(makeBundle("a1"), validDraft());
    expect(a.contentHash).toBe(b.contentHash);
    expect(a.contentHash).toMatch(/^[0-9a-f]{64}$/);
    const { contentHash: _h, ...rest } = a.input;
    expect(contentHashOf(rest)).toBe(a.contentHash);
    // key order does not matter
    expect(contentHashOf(Object.fromEntries(Object.entries(rest).reverse()) as typeof rest)).toBe(a.contentHash);
    expect(run(makeBundle("a1"), draftWith({ works: [] })).contentHash).not.toBe(a.contentHash);
    expect(run(makeBundle("a1"), validDraft(), "claude-sonnet-5-5").contentHash).not.toBe(a.contentHash);
  });
});

describe("EnrichmentInput schema", () => {
  const base = (): EnrichmentInput => run(makeBundle("a1"), validDraft()).input;
  const problems = (mutate: (i: EnrichmentInput) => void) => {
    const i = base();
    mutate(i);
    return validateEnrichmentInput(i)?.map((p) => p.field) ?? [];
  };

  it("accepts a good input and rejects contract violations with field paths", () => {
    expect(validateEnrichmentInput(base())).toBeNull();
    expect(problems((i) => (i.images[0]!.url = "http://x.example.com/a.jpg"))).toContain("images[0].url");
    expect(problems((i) => (i.images[0]!.thumbUrl = "http://x.example.com/a.jpg"))).toContain("images[0].thumbUrl");
    expect(problems((i) => ((i.images[0]!.credit as { sourceUrl?: string }).sourceUrl = undefined))).toContain("images[0].credit.sourceUrl");
    expect(problems((i) => (i.images[0]!.alt = "x".repeat(201)))).toContain("images[0].alt");
    expect(problems((i) => (i.videos[0]!.youtubeId = "bad"))).toContain("videos[0].youtubeId");
    expect(problems((i) => (i.music[0]!.externalId = "12ab"))).toContain("music[0].externalId");
    expect(problems((i) => (i.links[0]!.platform = "MYSPACE" as never))).toContain("links[0].platform");
    expect(problems((i) => (i.links[0]!.url = "ftp://x"))).toContain("links[0].url");
    expect(problems((i) => (i.contentHash = "abc"))).toContain("contentHash");
    expect(problems((i) => (i.works = Array.from({ length: 100 }, () => i.works[0]!)))).not.toContain("works"); // D-151
    expect(problems((i) => (i.works = Array.from({ length: 101 }, () => i.works[0]!)))).toContain("works");
    expect(problems((i) => (i.videos = Array.from({ length: 21 }, () => i.videos[0]!)))).toContain("videos");
    expect(problems((i) => (i.biography!.paragraphs = []))).toContain("biography.paragraphs");
    expect(problems((i) => (i.biography!.paragraphs = ["а".repeat(2001)]))).toContain("biography.paragraphs[0]");
    expect(problems((i) => (i.biography!.paragraphs = Array.from({ length: 11 }, () => "б".repeat(2000))))).toContain("biography.paragraphs");
    expect(problems((i) => (i.aiModel = "m".repeat(101)))).toContain("aiModel");
    expect(problems((i) => ((i as Record<string, unknown>).extra = 1))).toContain("");
  });

  it("rejects a blank biography source title, like the server", () => {
    expect(problems((i) => (i.biography!.sources[0]!.title = ""))).toContain("biography.sources[0].title");
    expect(problems((i) => (i.biography!.sources[0]!.title = "  \t"))).toContain("biography.sources[0].title");
    expect(problems((i) => (i.biography!.sources[0]!.title = " Вікіпедія "))).toEqual([]);
  });
});

/** The backend checks URLs with `java.net.URI` + `getHost() != null` (EnrichmentValidator.isUrl); Node's URL is laxer. */
describe("URL parity with the backend validator", () => {
  /** Raw forms the JDK refuses but whose `new URL().href` it accepts (EnrichmentValidatorTest mirrors these). */
  const NORMALIZED: Record<string, string> = {
    "https://океанельзи.укр/": "https://xn--80ajbifhkof0m.xn--j1amh/",
    "https://a.com/a b": "https://a.com/a%20b",
    "https://a.com/^x": "https://a.com/%5Ex",
    "https://a.com/x|y": "https://a.com/x%7Cy",
    "https://a.com/?q={x}": "https://a.com/?q=%7Bx%7D",
    'https://a.com/`"<>': "https://a.com/%60%22%3C%3E",
    "https://a.com/%41^%7C": "https://a.com/%41%5E%7C",
  };
  /** Refused by the JDK even after `new URL().href`. */
  const REFUSED = ["https://my_band.example.com/", "https://a.com/%zz", "https://a.1com/^x"];

  it("isWireUrl refuses the raw forms and accepts the normalized ones", () => {
    for (const [raw, href] of Object.entries(NORMALIZED)) {
      expect(isWireUrl(raw), raw).toBe(false);
      expect(wireUrl(raw)).toEqual({ url: href, unsafe: false });
      expect(isWireUrl(href), href).toBe(true);
    }
    for (const raw of REFUSED) {
      expect(isWireUrl(raw), raw).toBe(false);
      expect(wireUrl(raw), raw).toEqual({ url: null, unsafe: true });
    }
    for (const bad of ["https://a.com/[x]", "https://a.com/#a#b", "https://-a.com/", "https://a.1com/", "https:a.com", "https:///a.com", " https://a.com/"]) expect(isWireUrl(bad), bad).toBe(false);
    for (const ok of ["https://a.com/?q=[1]", "https://a1.bandcamp.com", "http://127.0.0.1:8080/x", "https://user@a.com:443/шлях?q=a%20b#frag", "https://a.com./"]) expect(isWireUrl(ok), ok).toBe(true);
    expect(isWireUrl("http://a.com/", true)).toBe(false);
    expect(isWireUrl(`https://a.com/${"x".repeat(2048)}`)).toBe(false);
  });

  it("assemble sends the normalized form and drops what the server would still refuse, saying why", () => {
    const b = makeBundle("a1");
    const raws = [...Object.keys(NORMALIZED), ...REFUSED];
    b.candidates.links = raws.map((url, i) => ({ id: `l${i}`, platform: "WEBSITE" as const, url, sourceId: "mb" }));
    b.candidates.photos[0] = { ...b.candidates.photos[0]!, url: "https://upload.wikimedia.org/a/Band live.jpg", thumbUrl: "https://my_cdn.wikimedia.org/x.jpg" };
    b.documents.push({
      id: "research", kind: "RESEARCH", title: "Дослідження", url: "https://a1.example.com/", lang: "uk", license: null, text: "-",
      sources: [{ title: "Сайт", url: "https://океанельзи.укр/" }, { title: "Погане", url: "https://my_band.example.com/" }],
    });
    const d = draftWith({
      sourceChecks: [...validDraft().sourceChecks, { documentId: "research", verdict: "SAME" }],
      biography: { paragraphs: [{ text: "Текст.", documentIds: ["research"] }], usesWikipediaText: false },
      links: raws.map((_, i) => ({ candidateId: `l${i}` })),
    });
    const r = run(b, d);
    expect(r.input.links.map((l) => l.url)).toEqual(Object.values(NORMALIZED));
    expect(r.dropped.filter((x) => x.kind === "links")).toEqual(REFUSED.map(() => ({ kind: "links", reason: UNSAFE_URL })));
    expect(r.input.biography?.sources).toEqual([{ title: "Сайт", url: "https://xn--80ajbifhkof0m.xn--j1amh/" }]);
    expect(r.dropped).toContainEqual({ kind: "biography", reason: UNSAFE_URL });
    expect(r.input.images[0]).toMatchObject({ url: "https://upload.wikimedia.org/a/Band%20live.jpg", thumbUrl: null });
    expect(r.dropped).toContainEqual({ kind: "photos", reason: `${UNSAFE_URL} (замінено на null)` });
    expect(validateEnrichmentInput(r.input)).toBeNull();
  });

  it("the schema rejects every raw form, so such a profile is never sent", () => {
    for (const raw of [...Object.keys(NORMALIZED), ...REFUSED]) {
      const i = run(makeBundle("a1"), validDraft()).input;
      i.links[0]!.url = raw;
      i.images[0]!.url = raw;
      expect(validateEnrichmentInput(i)?.map((p) => p.field), raw).toEqual(["images[0].url", "links[0].url"]);
    }
  });
});

describe("runAssemble: which drafts are used", () => {
  let dir = "";
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "scraper-assemble-"));
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  async function seed(over: { status?: string; promptVersion?: string; bundleHashOf?: ArtistBundle } = {}): Promise<ArtistBundle> {
    const b = makeBundle("a1");
    await writeJsonAtomic(bundlePath(dir, "a1"), b);
    await recordOutcome(dir, {
      artist: { id: "a1", slug: "slug-a1" },
      status: over.status ?? "OK",
      draft: validDraft(),
      servedBy: "claude-opus-4-8",
      bundleHash: bundleHash(over.bundleHashOf ?? b),
      promptVersion: over.promptVersion ?? PROMPT_VERSION,
      requestedModel: MODEL,
      effort: "medium",
      mode: "direct",
      usage: [],
      at: "2026-11-28T10:00:00.000Z",
    });
    return b;
  }

  it("writes out/<id>.json with aiModel = the serving model, and is idempotent", async () => {
    await seed();
    const s = await runAssemble({ dataDir: dir });
    expect(s).toMatchObject({ assembled: 1, withoutDraft: 0 });
    const out = JSON.parse(await readFile(outPath(dir, "a1"), "utf8")) as EnrichmentInput;
    expect(out.aiModel).toBe("claude-opus-4-8");
    expect(validateEnrichmentInput(out)).toBeNull();
    expect((await readState("a1", dir))?.assemble?.contentHash).toBe(out.contentHash);
    expect(await runAssemble({ dataDir: dir })).toMatchObject({ assembled: 0, unchanged: 1 });
  });

  it("ignores a stale draft: the bundle changed after it was made", async () => {
    const b = await seed();
    await runAssemble({ dataDir: dir });
    const changed = { ...b, documents: [...b.documents, { id: "x", kind: "WEBSITE", title: "t", url: "https://x.example.com/", lang: null, license: null, text: "new" } satisfies SourceDocument] };
    await writeJsonAtomic(bundlePath(dir, "a1"), changed);
    expect(await runAssemble({ dataDir: dir })).toMatchObject({ assembled: 0, withoutDraft: 1 });
    await expect(stat(outPath(dir, "a1"))).rejects.toThrow(); // the old profile is not left for export
    expect((await readState("a1", dir))?.assemble).toBeUndefined();
  });

  it("ignores the draft file when the last synthesis failed (status is not done)", async () => {
    await seed();
    const s = (await readState("a1", dir))!;
    s.synthesize = { ...s.synthesize!, status: "REFUSED" };
    await writeState(s, dir);
    expect(await runAssemble({ dataDir: dir })).toMatchObject({ assembled: 0, withoutDraft: 1 });
  });

  it("ignores a draft whose promptVersion differs from the one in the state", async () => {
    await seed();
    const d = JSON.parse(await readFile(draftPath(dir, "a1"), "utf8"));
    await writeJsonAtomic(draftPath(dir, "a1"), { ...d, promptVersion: "old" });
    expect(await runAssemble({ dataDir: dir })).toMatchObject({ assembled: 0, withoutDraft: 1 });
  });

  it("keeps using the draft when the re-collected bundle differs only in the server stamp", async () => {
    const b = await seed();
    const stamped = { ...b, collectedAt: "2026-12-06T10:00:00.000Z", artist: { ...b.artist, enrichment: { contentHash: "a".repeat(64), updatedAt: "2026-12-01T10:00:00Z" } } };
    await writeJsonAtomic(bundlePath(dir, "a1"), stamped);
    expect(await runAssemble({ dataDir: dir })).toMatchObject({ assembled: 1, withoutDraft: 0 });
  });

  it("ignores a draft made for another bundle hash", async () => {
    const other = makeBundle("a1", { name: "Інший" });
    await seed({ bundleHashOf: other });
    expect(await runAssemble({ dataDir: dir })).toMatchObject({ assembled: 0, withoutDraft: 1 });
  });
});
