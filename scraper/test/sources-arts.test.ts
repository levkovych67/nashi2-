import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { collect } from "../src/collect/collect.ts";
import { MUSIC_ONLY_SOURCES, sourcePlan } from "../src/collect/plan.ts";
import { resetPoliteState } from "../src/http/polite.ts";
import { resetRobotsCache } from "../src/http/robots.ts";
import { commonsArtistPhotos, commonsDepicts, notAPortrait } from "../src/sources/commons.ts";
import { PORTRAIT_RANK } from "../src/sources/types.ts";
import { chooseWorks, commonsFileName, parseWorks, wikidataWorks, workTypeOf, worksQuery, type WikidataWork } from "../src/sources/wikidataWorks.ts";
import { wikipediaDocuments } from "../src/sources/wikipedia.ts";
import { artsResponders, painter, PAINTER_QID } from "./helpers/arts.ts";
import { fakeFetch } from "./helpers/fixtures.ts";

let dir = "";
beforeEach(async () => {
  resetPoliteState();
  resetRobotsCache();
  dir = await mkdtemp(join(tmpdir(), "scraper-arts-"));
});
afterEach(() => rm(dir, { recursive: true, force: true }));
const src = (fetchImpl: typeof fetch) => ({ dataDir: dir, fetchImpl, sleep: async () => {}, now: () => Date.parse("2026-12-01T10:00:00Z") });

describe("sourcePlan (D-141)", () => {
  it("a musician keeps exactly the musicians' sources: no works query, no infobox, one Wikipedia article", () => {
    const p = sourcePlan(["MUSIC"]);
    expect(p.profile).toBe("music");
    expect([...p.sources].sort()).toEqual(["commons", "deezer", "itunes", "musicbrainz", "soundcloud", "spotify", "website", "wikidata", "wikipedia", "youtube"]);
    expect(p.wikipediaBoth).toBe(false);
    expect(p.workRelations).toEqual([]);
  });

  it("a painter gets no music catalogues, both articles, the infobox and works by creator (P170) after notable works (P800)", () => {
    const p = sourcePlan(["PAINTING"]);
    expect(p.profile).toBe("arts");
    for (const s of MUSIC_ONLY_SOURCES) expect(p.sources.has(s), s).toBe(false);
    expect(p.sources.has("works") && p.sources.has("infobox") && p.sources.has("youtube") && p.sources.has("website")).toBe(true);
    expect(p.wikipediaBoth).toBe(true);
    expect(p.workRelations).toEqual(["P800", "P170"]);
  });

  it("picks the relations of every discipline, primary first, and music catalogues only with MUSIC", () => {
    expect(sourcePlan(["LITERATURE"]).workRelations).toEqual(["P800", "P50"]);
    expect(sourcePlan(["ACTING", "DIRECTING"]).workRelations).toEqual(["P800", "P161", "P57"]);
    expect(sourcePlan(["ARCHITECTURE_DESIGN"]).workRelations).toEqual(["P800", "P84", "P287"]);
    expect(sourcePlan(["SCULPTURE"]).workRelations).toEqual(["P800", "P170"]);
    expect(sourcePlan(["DIGITAL_MEDIA"]).workRelations).toEqual(["P800", "P170"]);
    const poetSinger = sourcePlan(["LITERATURE", "MUSIC"]);
    expect(poetSinger.profile).toBe("arts");
    for (const s of MUSIC_ONLY_SOURCES) expect(poetSinger.sources.has(s), s).toBe(true);
  });
});

describe("Wikidata works (D-140)", () => {
  it("types a work by role, class, relation, then discipline", () => {
    expect(workTypeOf(["P161"], ["Q11424"], "ACTING")).toBe("ROLE");
    expect(workTypeOf(["P161", "P57"], ["Q11424"], "ACTING")).toBe("FILM"); // the actor directed it too
    expect(workTypeOf(["P50"], ["Q5185279"], "LITERATURE")).toBe("POETRY");
    expect(workTypeOf(["P50"], ["Q25379"], "LITERATURE")).toBe("PLAY");
    expect(workTypeOf(["P50"], [], "LITERATURE")).toBe("BOOK");
    // Wikidata types Ukrainian classics as "literary work" and puts the poem or the drama in form/genre (P7937/P136)
    expect(workTypeOf(["P50"], ["Q7725634", "Q5185279"], "LITERATURE")).toBe("POETRY");
    expect(workTypeOf(["P800", "P50"], ["Q7725634", "Q25372"], "LITERATURE")).toBe("PLAY");
    expect(workTypeOf(["P50"], ["Q7725634"], "LITERATURE")).toBe("BOOK");
    expect(workTypeOf(["P84"], ["Q16970"], "ARCHITECTURE_DESIGN")).toBe("BUILDING");
    expect(workTypeOf(["P170"], ["Q860861"], "PAINTING")).toBe("SCULPTURE");
    expect(workTypeOf(["P170"], ["Q838948"], "PAINTING")).toBe("PAINTING");
    expect(workTypeOf(["P800"], ["Q667276"], "PAINTING")).toBe("EXHIBITION");
    expect(workTypeOf(["P170"], [], "DIGITAL_MEDIA")).toBe("MEDIA_WORK");
    expect(workTypeOf(["P800"], [], "DIRECTING")).toBe("FILM");
  });

  it("asks for P800 forward and every other relation in reverse, by the artist's own id only", () => {
    const q = worksQuery("Q7", ["P800", "P50"]);
    expect(q).toContain("wd:Q7 wdt:P800 ?work");
    expect(q).toContain("?work wdt:P50 wd:Q7");
    expect(q).toContain("wdt:P31|wdt:P7937|wdt:P136");
    expect(q).toMatch(/LIMIT 200$/);
  });

  it("rejects a malformed id without a request", async () => {
    const { fetchImpl, requests } = fakeFetch([]);
    const r = await wikidataWorks("Q1 } DROP", ["P800"], "PAINTING", src(fetchImpl));
    expect(r.errors[0]!.message).toMatch(/Некоректний Wikidata ID/);
    expect(requests).toEqual([]);
  });

  it("parses the query service answer: titles uk → en, years, image files, YouTube ids; untitled works dropped", async () => {
    const { fetchImpl, requests } = fakeFetch(artsResponders);
    const r = await wikidataWorks(PAINTER_QID, ["P800", "P170"], "PAINTING", src(fetchImpl));
    expect(requests[0]).toMatch(/^https:\/\/query\.wikidata\.org\/sparql\?/);
    expect(r.works.map((w) => [w.qid, w.title, w.year, w.type])).toEqual([
      ["Q201", "Звірі", 1936, "PAINTING"],
      ["Q202", "Flowers", 1950, "PAINTING"],
      ["Q203", "Фільм про звірів", null, "FILM"],
    ]);
    expect(r.works[0]!.url).toBe("https://uk.wikipedia.org/wiki/%D0%97%D0%B2%D1%96%D1%80%D1%96_(%D0%BA%D0%B0%D1%80%D1%82%D0%B8%D0%BD%D0%B0)");
    expect(r.works[1]!.url).toBe("https://www.wikidata.org/wiki/Q202");
    expect(r.works[0]!.image).toBe("Beasts 1936.jpg");
    expect(r.works[2]!.youtubeId).toBe("dA9bVDdNaj4");
    expect(commonsFileName("http://commons.wikimedia.org/wiki/Special:FilePath/A_b%20c.jpg")).toBe("A b c.jpg");
    expect(parseWorks({}, "PAINTING")).toEqual([]);
  });

  it("chooses notable works (P800) first, then by sitelinks, and lists them by year", () => {
    const w = (qid: string, year: number | null, sitelinks: number, rel = "P170"): WikidataWork => ({ qid, title: qid, year, type: "PAINTING", url: "https://x", relations: [rel], sitelinks, image: null, youtubeId: null });
    const chosen = chooseWorks([w("Q1", 1990, 50), w("Q2", 1950, 1, "P800"), w("Q3", null, 40), w("Q4", 1900, 2)], 3);
    expect(chosen.map((x) => x.qid)).toEqual(["Q2", "Q1", "Q3"]);
  });
});

describe("Commons portraits and depicts (D-142)", () => {
  it("ranks P18, then category files depicting the artist, then the infobox; others unranked; undecided = depict nobody", async () => {
    const { fetchImpl } = fakeFetch(artsResponders);
    const r = await commonsArtistPhotos(PAINTER_QID, { p18: "Malyarka portrait.jpg", infobox: "Malyarka_infobox.jpg", category: "Mariia Maliarka" }, src(fetchImpl));
    expect(r.errors).toEqual([]);
    expect(r.photos.map((p) => [p.id, p.rank ?? null])).toEqual([
      ["photo-commons-1", PORTRAIT_RANK.P18],
      ["photo-commons-3", PORTRAIT_RANK.COMMONS_DEPICTS],
      ["photo-commons-2", PORTRAIT_RANK.INFOBOX],
      ["photo-commons-4", null],
      ["photo-commons-5", null],
    ]);
    expect(r.photos.find((p) => p.id === "photo-commons-4")!.depicts).toEqual(["Q999"]);
    expect(r.undecided.map((p) => p.id)).toEqual(["photo-commons-5"]);
    expect(r.photos.find((p) => p.id === "photo-commons-2")!.storeAllowed).toBe(true); // public domain
  });

  it("a grave, plaque or building is no portrait: by the file's Commons categories or its name; it stays undecided, P18 is trusted", async () => {
    const { fetchImpl } = fakeFetch(artsResponders);
    const byCategory = await commonsArtistPhotos(PAINTER_QID, { infobox: "Malyarka grave.jpg" }, src(fetchImpl));
    expect(byCategory.photos.map((p) => [p.id, p.rank ?? null])).toEqual([["photo-commons-8", null]]);
    expect(byCategory.undecided.map((p) => p.id)).toEqual(["photo-commons-8"]);
    const byName = await commonsArtistPhotos(PAINTER_QID, { infobox: "Надгробок Малярки.jpg" }, src(fetchImpl));
    expect(byName.photos[0]!.rank).toBeUndefined();
    const asP18 = await commonsArtistPhotos(PAINTER_QID, { p18: "Malyarka grave.jpg" }, src(fetchImpl));
    expect(asP18.photos[0]!.rank).toBe(PORTRAIT_RANK.P18);
  });

  it("tells portraits from graves, memorials and places by words in many languages", () => {
    for (const t of ["File:Grabmal Goldstein.JPG", "File:Надгробок на могилі Смекаліна.jpg", "File:Гробівець родини.jpg", "File:Memorial plaque Kyiv.jpg", "Graves at Baikove Cemetery", "Меморіальні дошки Львова", "Пам'ятники Києва", "File:Lipek, pisanka.jpg", "Cmentarz Łyczakowski"])
      expect(notAPortrait(t), t).toBe(true);
    for (const t of ["File:Malyarka portrait.jpg", "File:Сергій Жадан 2019.jpg", "Musicians from Kharkiv", "File:Bustamante.jpg", "Portraits of Ukrainian painters"])
      expect(notAPortrait(t), t).toBe(false);
  });

  it("depicts: a failed request is an error entry, not an exception", async () => {
    const { fetchImpl } = fakeFetch([]);
    const r = await commonsDepicts([3], src(fetchImpl));
    expect(r.depicts.size).toBe(0);
    expect(r.errors).toHaveLength(1);
  });
});

describe("Wikipedia for the arts profile", () => {
  it("takes both full articles", async () => {
    const { fetchImpl } = fakeFetch(artsResponders);
    const r = await wikipediaDocuments({ uk: "Марія Малярка", en: "Mariia Maliarka" }, src(fetchImpl), { both: true });
    expect(r.documents.map((d) => d.id)).toEqual(["wp-uk", "wp-en"]);
  });

  it("musicians still get the uk article alone", async () => {
    const { fetchImpl } = fakeFetch(artsResponders);
    const r = await wikipediaDocuments({ uk: "Марія Малярка", en: "Mariia Maliarka" }, src(fetchImpl));
    expect(r.documents.map((d) => d.id)).toEqual(["wp-uk"]);
  });
});

describe("collect for a painter", () => {
  it("uses the arts sources only: no music catalogue is asked even when Wikidata has their ids", async () => {
    const { fetchImpl, requests } = fakeFetch(artsResponders);
    const b = await collect(painter(), src(fetchImpl));
    const hosts = new Set(requests.map((r) => new URL(r).hostname));
    for (const h of ["api.deezer.com", "itunes.apple.com", "musicbrainz.org", "soundcloud.com", "open.spotify.com"]) expect(hosts.has(h), h).toBe(false);
    expect(b.candidates.music).toEqual([]);
    expect(b.documents.map((d) => d.id)).toEqual(["wp-uk", "wp-en", "site"]);
    expect(b.errors).toEqual([]);
  });

  it("brings works with their types, free images of works and films with a YouTube id", async () => {
    const { fetchImpl } = fakeFetch(artsResponders);
    const b = await collect(painter(), src(fetchImpl));
    expect(b.candidates.works.map((w) => [w.id, w.type, w.year])).toEqual([
      ["work-wd-Q201", "PAINTING", 1936],
      ["work-wd-Q202", "PAINTING", 1950],
      ["work-wd-Q203", "FILM", null],
    ]);
    expect(b.candidates.works[0]!.relations).toEqual(["P800", "P170"]);
    const workImages = b.candidates.photos.filter((p) => p.role === "WORK");
    expect(workImages.map((p) => [p.workId, p.storeAllowed])).toEqual([
      ["work-wd-Q201", true],
      ["work-wd-Q202", false], // CC BY-NC: shown as a link only
    ]);
    expect(b.candidates.videos.map((v) => [v.youtubeId, v.title, v.sourceId])).toEqual([["dA9bVDdNaj4", "Фільм про звірів", "wikidata"]]);
  });

  it("orders photos by D-142: P18, category depicting the artist, infobox, site, then the rest, then works", async () => {
    const { fetchImpl } = fakeFetch(artsResponders);
    const b = await collect(painter(), src(fetchImpl));
    expect(b.candidates.photos.map((p) => [p.id, p.rank ?? null, p.role ?? null])).toEqual([
      ["photo-commons-1", 1, null],
      ["photo-commons-3", 2, null],
      ["photo-commons-2", 3, null],
      ["photo-site-og", 4, null],
      ["photo-commons-4", null, null],
      ["photo-commons-5", null, null],
      ["photo-commons-6", null, "WORK"],
      ["photo-commons-7", null, "WORK"],
    ]);
  });

  it("a painter who is also a musician gets the music catalogues too", async () => {
    const { fetchImpl, requests } = fakeFetch(artsResponders);
    await collect(painter({ disciplines: ["PAINTING", "MUSIC"] }), src(fetchImpl));
    expect(requests.some((r) => r.startsWith("https://api.deezer.com/artist/12345"))).toBe(true);
    expect(requests.some((r) => r.startsWith("https://musicbrainz.org/"))).toBe(true);
  });

  it("a musician makes no works query and no infobox lookup", async () => {
    const { fetchImpl, requests } = fakeFetch(artsResponders);
    const b = await collect(painter({ disciplines: undefined }), src(fetchImpl));
    expect(requests.some((r) => r.includes("query.wikidata.org"))).toBe(false);
    expect(requests.some((r) => r.includes("pageimages"))).toBe(false);
    expect(b.documents.map((d) => d.id)).toEqual(["wp-uk", "site"]);
    expect(b.candidates.photos.every((p) => p.rank === undefined && p.role === undefined)).toBe(true);
  });
});
