import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { assemble, contentHashOf, outPath } from "../src/assemble/assemble.ts";
import { validateEnrichmentInput } from "../src/assemble/schema.ts";
import type { EnrichmentInput, EnrichmentResult, EnrichmentTarget, ImageInput } from "../src/backend/types.ts";
import { readSpend } from "../src/claude/spend.ts";
import { estimatePortraits, renderPortraitEstimate } from "../src/estimate.ts";
import { exportProfiles, type AdminClient } from "../src/export/export.ts";
import { resetPoliteState } from "../src/http/polite.ts";
import { resetRobotsCache } from "../src/http/robots.ts";
import { findPortraitAndWorks, mentionsArtist } from "../src/portraits/find.ts";
import { mergeOverlay, readOverlay, writeOverlay, type PortraitOverlay } from "../src/portraits/overlay.ts";
import { runPortraits } from "../src/portraits/run.ts";
import { writeJsonAtomic } from "../src/store/files.ts";
import { readState, writeState } from "../src/store/state.ts";
import { hiddenTargetsPath, targetsPath } from "../src/sync.ts";
import { artsResponders, painter } from "./helpers/arts.ts";
import { FakeClaude, fakeMessage, makeBundle, validDraft } from "./helpers/claude.ts";
import { fakeFetch, type Responder } from "./helpers/fixtures.ts";

let dir = "";
beforeEach(async () => {
  resetPoliteState();
  resetRobotsCache();
  dir = await mkdtemp(join(tmpdir(), "scraper-portraits-"));
});
afterEach(() => rm(dir, { recursive: true, force: true }));
const NOW = () => Date.parse("2026-12-01T10:00:00Z");
const src = (fetchImpl: typeof fetch) => ({ dataDir: dir, fetchImpl, sleep: async () => {}, now: NOW });

const json = (body: unknown) => ({ body: JSON.stringify(body) });
const DEEZER_PIC = "https://cdn-images.dzcdn.net/images/artist/abc123/1000x1000-000000-80-0-0.jpg";

function musician(over: Partial<EnrichmentTarget> = {}): EnrichmentTarget {
  return {
    id: "m1", slug: "dj-test", name: "DJ Тест", kind: "PERSON", status: "HIDDEN", source: "WIKIPEDIA", wikidataId: "Q200", wikiTitle: "DJ Тест",
    dates: { birth: null, death: null, activeFrom: null, activeTo: null }, placeName: null, links: [{ platform: "WEBSITE", group: "REFERENCE", url: "https://djtest.example.com/" }], youtubeChannelUrl: null, enrichment: null,
    ...over,
  } as EnrichmentTarget;
}

/** A musician Wikidata knows with catalogue ids but no image; options switch the later sources on and off. */
function musicianSources(o: { deezerPicture?: boolean; spotify?: boolean; siteAllowed?: boolean; siteSpam?: boolean } = {}): Responder[] {
  return [
    (u) => {
      if (u.hostname !== "www.wikidata.org") return null;
      const str = (v: string) => [{ mainsnak: { datavalue: { value: v } }, rank: "normal" }];
      if (u.pathname.endsWith("/Special:EntityData/Q200.json")) return json({ entities: { Q200: { claims: { P2722: str("555"), P1902: str("6NTzEgUmN1PIBIYEHhf1kS"), P2397: str("UCjJ-oj2aJTINILYLDv2MFEQ") }, sitelinks: { ukwiki: { title: "DJ Тест" } } } } });
      return json({ entities: {} });
    },
    (u) => (u.hostname === "uk.wikipedia.org" ? json({ query: { pages: [{ title: "DJ Тест" }] } }) : null),
    (u) => {
      if (u.hostname !== "djtest.example.com") return null;
      if (u.pathname === "/robots.txt") return { body: o.siteAllowed ? "User-agent: *\nAllow: /\n" : "User-agent: *\nDisallow: /\n" };
      if (o.siteSpam) return { body: `<html><head><title>TOGEL MACAU — bandar togel online</title><meta property="og:image" content="https://djtest.example.com/og.jpg"></head><body>Daftar sekarang</body></html>` };
      return { body: `<html><head><title>Офіційний сайт</title><meta property="og:image" content="https://djtest.example.com/og.jpg"></head><body>Новий альбом DJ Теста вже вийшов</body></html>` };
    },
    (u) => {
      if (u.hostname !== "api.deezer.com") return null;
      if (u.pathname === "/artist/555") return json({ id: 555, name: "DJ Test", picture_xl: o.deezerPicture ? DEEZER_PIC : "https://cdn-images.dzcdn.net/images/artist//1000x1000-000000-80-0-0.jpg" });
      if (u.pathname === "/artist/555/albums") return json({ data: [{ id: 9, title: "Перший", release_date: "2019-05-01", record_type: "album", link: "https://www.deezer.com/album/9" }] });
      return json({ data: [] });
    },
    (u) => (u.hostname === "open.spotify.com" && o.spotify ? json({ thumbnail_url: "https://i.scdn.co/image/ab67616100005174", title: "DJ Test" }) : null),
    (u) => (u.hostname === "query.wikidata.org" ? json({ results: { bindings: [] } }) : null),
  ];
}

describe("findPortraitAndWorks (no Claude)", () => {
  it("a painter: the Wikidata P18 portrait first, works by discipline, free images of works only", async () => {
    const { fetchImpl } = fakeFetch(artsResponders);
    const o = await findPortraitAndWorks(painter(), src(fetchImpl));
    expect(o.portrait).toEqual({ source: "P18", url: expect.stringContaining("Malyarka%20portrait.jpg") });
    expect(o.images.map((i) => [i.alt, i.store])).toEqual([
      ["Марія Малярка", true],
      ["«Звірі», 1936", true], // public domain; the CC BY-NC «Flowers» is not added
    ]);
    expect(o.works.map((w) => [w.title, w.type, w.year])).toEqual([["Звірі", "PAINTING", 1936], ["Flowers", "PAINTING", 1950], ["Фільм про звірів", "FILM", null]]);
    expect(o.images[0]!.credit).toMatchObject({ author: "Фотограф", license: "CC BY-SA 4.0" });
    expect(o.status).toBe("PUBLISHED");
    for (const i of o.images) expect(validateEnrichmentInput({ ...mergeOverlay(null, o), images: [i] })).toBeNull();
  });

  it("a musician without Commons or infobox photos: the site's og:image only if robots.txt allows it, then Deezer, with Deezer albums as works", async () => {
    const { fetchImpl, requests } = fakeFetch(musicianSources({ deezerPicture: true }));
    const o = await findPortraitAndWorks(musician(), src(fetchImpl));
    expect(requests.some((r) => r === "https://djtest.example.com/")).toBe(false); // robots.txt: Disallow
    expect(o.portrait).toEqual({ source: "DEEZER", url: DEEZER_PIC });
    expect(o.images[0]).toMatchObject({ store: false, credit: { author: "Deezer", sourceUrl: "https://www.deezer.com/artist/555" } });
    expect(o.works).toEqual([{ title: "Перший", year: 2019, type: "ALBUM", url: "https://www.deezer.com/album/9" }]);
    expect(requests.some((r) => r.includes("open.spotify.com"))).toBe(false); // stopped at the first portrait
    expect(o.status).toBe("HIDDEN");
  });

  it("the site comes before Deezer when robots.txt allows it", async () => {
    const { fetchImpl } = fakeFetch(musicianSources({ deezerPicture: true, siteAllowed: true }));
    const o = await findPortraitAndWorks(musician(), src(fetchImpl));
    expect(o.portrait).toEqual({ source: "WEBSITE", url: "https://djtest.example.com/og.jpg" });
  });

  it("a site that never names the artist (a lapsed domain selling something else) gives no portrait: its og:image waits for Claude", async () => {
    const { fetchImpl } = fakeFetch(musicianSources({ deezerPicture: true, siteAllowed: true, siteSpam: true }));
    const o = await findPortraitAndWorks(musician(), src(fetchImpl));
    expect(o.portrait?.source).toBe("DEEZER");
    expect(o.undecided.map((p) => p.url)).toContain("https://djtest.example.com/og.jpg");
    expect(o.steps.find((s) => s.step.startsWith("офіційний сайт"))?.result).toMatch(/не згадує/);
  });

  it("the artist's name counts in any case form and in the slug's Latin spelling", () => {
    const t = musician({ name: "Марія Малярка", slug: "mariia-maliarka" });
    expect(mentionsArtist("Музей Марії Малярки", t)).toBe(true);
    expect(mentionsArtist("Maliarka studio — paintings", t)).toBe(true);
    expect(mentionsArtist("Black Friday: 10% off flights", t)).toBe(false);
    expect(mentionsArtist("", t)).toBe(false);
  });

  it("Deezer without a real picture: Spotify's artist picture", async () => {
    const { fetchImpl } = fakeFetch(musicianSources({ spotify: true }));
    const o = await findPortraitAndWorks(musician(), src(fetchImpl));
    expect(o.portrait?.source).toBe("SPOTIFY");
    expect(o.images[0]).toMatchObject({ url: "https://i.scdn.co/image/ab67616100005174", store: false, credit: { author: "Spotify" } });
  });

  it("the YouTube channel picture only with YOUTUBE_API_KEY, the key in a header and never in the URL", async () => {
    const seen: { url: string; key: string | null }[] = [];
    const base = fakeFetch([
      ...musicianSources(),
      (u) => (u.hostname === "www.googleapis.com" ? json({ items: [{ snippet: { thumbnails: { high: { url: "https://yt3.ggpht.com/high.jpg" }, medium: { url: "https://yt3.ggpht.com/m.jpg" } } } }] }) : null),
    ]).fetchImpl;
    const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
      seen.push({ url: String(input), key: new Headers(init?.headers).get("x-goog-api-key") });
      return base(input, init);
    }) as typeof fetch;
    const without = await findPortraitAndWorks(musician(), src(fetchImpl));
    expect(without.portrait).toBeNull();
    expect(seen.some((s) => s.url.includes("googleapis"))).toBe(false);
    resetPoliteState();
    const withKey = await findPortraitAndWorks(musician(), { ...src(fetchImpl), youtubeApiKey: "secret-key" });
    expect(withKey.portrait?.source).toBe("YOUTUBE");
    const call = seen.find((s) => s.url.includes("googleapis"))!;
    expect(call.key).toBe("secret-key");
    expect(call.url).not.toContain("secret-key");
  });

  it("takes collected catalogue works too, without repeats, by year", async () => {
    const { fetchImpl } = fakeFetch(musicianSources({ deezerPicture: true }));
    const o = await findPortraitAndWorks(musician(), {
      ...src(fetchImpl),
      bundleWorks: [
        { id: "w1", title: "Перший", year: 2019, type: "ALBUM", url: null, sourceId: "mb" },
        { id: "w2", title: "Ранній", year: 2001, type: "SINGLE", url: null, sourceId: "mb" },
      ],
    });
    expect(o.works.map((w) => w.title)).toEqual(["Ранній", "Перший"]);
  });
});

describe("mergeOverlay: the portrait mode only adds", () => {
  const img = (n: number): ImageInput => ({ url: `https://upload.wikimedia.org/${n}.jpg`, thumbUrl: null, alt: `${n}`, credit: { author: null, license: "CC0", licenseUrl: null, sourceUrl: `https://commons.wikimedia.org/wiki/File:${n}.jpg` }, store: true });
  const overlay = (images: ImageInput[], works: EnrichmentInput["works"] = []) => ({ images, works });

  it("keeps the profile and its order, appends new images and works, skips repeats, caps at 20", () => {
    const base = assemble(makeBundle("a1"), validDraft(), "claude-opus-5-5").input;
    const merged = mergeOverlay(base, overlay([img(1), { ...img(1), alt: "дубль" }, ...Array.from({ length: 30 }, (_, i) => img(i + 2))], [{ title: "Там, | де нас нема", year: 1998, type: "ALBUM", url: null }, { title: "Новий", year: 2020, type: "ALBUM", url: null }]));
    expect(merged.biography).toEqual(base.biography);
    expect(merged.images[0]).toEqual(base.images[0]);
    expect(merged.images).toHaveLength(20);
    expect(merged.images.filter((i) => i.url.endsWith("/1.jpg"))).toHaveLength(1);
    expect(merged.works.map((w) => w.title)).toEqual(["Там, | де нас нема", "Новий"]);
    expect(merged.contentHash).not.toBe(base.contentHash);
    expect(validateEnrichmentInput(merged)).toBeNull();
    expect(mergeOverlay(base, overlay([]))).toEqual(base);
  });

  it("alone it is a profile of images and works only, without a biography", () => {
    const only = mergeOverlay(null, overlay([img(1)], [{ title: "Звірі", year: 1936, type: "PAINTING", url: null }]));
    expect(only).toMatchObject({ aiModel: null, biography: null, videos: [], music: [], projects: [], products: [], links: [] });
    expect(validateEnrichmentInput(only)).toBeNull();
  });
});

/** In-memory admin API. */
class FakeServer implements AdminClient {
  puts: { id: string; input: EnrichmentInput }[] = [];
  listTargets = async () => [];
  putEnrichment = async (id: string, input: EnrichmentInput): Promise<EnrichmentResult> => {
    this.puts.push({ id, input });
    return { artistId: id, slug: id, storedImages: 1, linkedImages: 0, skippedImages: [], updatedAt: new Date(NOW()).toISOString() };
  };
  deleteEnrichment = async () => {};
}

describe("runPortraits and its export (D-143)", () => {
  const portraitOverlay = (t: EnrichmentTarget, extra: Partial<PortraitOverlay> = {}): PortraitOverlay => ({
    artistId: t.id, slug: t.slug, name: t.name, status: t.status === "HIDDEN" ? "HIDDEN" : "PUBLISHED", disciplines: ["MUSIC"], at: new Date(NOW()).toISOString(),
    portrait: { source: "DEEZER", url: DEEZER_PIC },
    images: [{ url: DEEZER_PIC, thumbUrl: null, alt: t.name, credit: { author: "Deezer", license: null, licenseUrl: null, sourceUrl: "https://www.deezer.com/artist/555" }, store: false }],
    works: [{ title: "Перший", year: 2019, type: "ALBUM", url: null }], steps: [], undecided: [], errors: [], ...extra,
  });

  async function setup(list: EnrichmentTarget[]) {
    await writeJsonAtomic(targetsPath(dir), list.filter((t) => t.status !== "HIDDEN"));
    await writeJsonAtomic(hiddenTargetsPath(dir), list.filter((t) => t.status === "HIDDEN"));
  }
  const cfg = (confirmUsd = 5) => ({ dataDir: dir, model: "claude-opus-5-5", confirmUsd, youtubeApiKey: null });
  const noNetwork = { fetchImpl: (async () => { throw new Error("no network in this test"); }) as typeof fetch, sleep: async () => {}, now: NOW };

  it("needs an explicit list of artists", async () => {
    await setup([]);
    await expect(runPortraits(cfg(), {}, { ids: [] })).rejects.toThrow(/--ids-file/);
  });

  it("adds the portrait and works to a hidden musician's exported profile, keeps its biography and lists it for un-hiding", async () => {
    // a musician whose exported profile has no photo; the profile on the site is exactly the one this data dir sent
    const { contentHash: _h, ...body } = { ...assemble(makeBundle("m1"), validDraft(), "claude-opus-5-5").input, images: [] };
    const sent: EnrichmentInput = { contentHash: contentHashOf(body), ...body };
    await writeJsonAtomic(outPath(dir, "m1"), sent);
    const t = musician({ enrichment: { contentHash: sent.contentHash, updatedAt: "2026-11-29T00:00:00Z" } });
    await setup([t]);
    await writeState({ id: "m1", slug: t.slug, export: { at: "x", contentHash: sent.contentHash, status: "done", errors: [] } }, dir);
    await writeOverlay(dir, portraitOverlay(t));
    const server = new FakeServer();

    const s = await runPortraits(cfg(), { admin: server, source: noNetwork }, { ids: ["dj-test"], export: true });
    expect(s).toMatchObject({ selected: 1, reused: 1, looked: 0, withPortrait: 1, withWorks: 1, picks: 0 });
    expect(server.puts).toHaveLength(1);
    const put = server.puts[0]!.input;
    expect(put.biography).toEqual(sent.biography);
    expect(put.images[0]!.url).toBe(DEEZER_PIC);
    expect(put.works.map((w) => w.title)).toContain("Перший");
    expect(s.export).toMatchObject({ exported: 1, unhide: [{ id: "m1", slug: "dj-test", added: "портрет/фото, роботи" }] });
    expect(await readFile(join(dir, "out", "portraits-unhide.txt"), "utf8")).toBe("m1\n");
    expect((await readState("m1", dir))?.export).toMatchObject({ status: "done", kind: "full", contentHash: put.contentHash });
    expect(JSON.parse(await readFile(hiddenTargetsPath(dir), "utf8"))[0].enrichment.contentHash).toBe(put.contentHash);

    // the normal export now sees the same merged profile: nothing is sent again, nothing is lost
    await writeJsonAtomic(targetsPath(dir), [{ ...t, status: "PUBLISHED", enrichment: { contentHash: put.contentHash, updatedAt: "x" } }]);
    const again = await exportProfiles({ dataDir: dir }, server, {});
    expect(again).toMatchObject({ exported: 0, unchanged: 1 });
  });

  it("a flagged profile not on the site gets the portrait alone, never the held-back biography", async () => {
    const t = musician();
    await setup([t]);
    await writeJsonAtomic(outPath(dir, "m1"), assemble(makeBundle("m1"), validDraft(), "claude-opus-5-5").input);
    await writeState({ id: "m1", slug: t.slug, synthesize: { at: "x", bundleHash: "h", promptVersion: "v", model: "m", status: "done", needsReview: true } }, dir);
    await writeOverlay(dir, portraitOverlay(t));
    const server = new FakeServer();
    await runPortraits(cfg(), { admin: server, source: noNetwork }, { ids: ["m1"], export: true });
    expect(server.puts[0]!.input).toMatchObject({ biography: null, aiModel: null });
    expect((await readState("m1", dir))?.export?.kind).toBe("portrait");
  });

  it("never replaces a profile on the site this data dir does not know, nor one taken off with remove; --dry-run sends nothing", async () => {
    const unknown = musician({ id: "u1", slug: "u1", enrichment: { contentHash: "f".repeat(64), updatedAt: "x" } });
    const removed = musician({ id: "r1", slug: "r1" });
    const removedOutside = musician({ id: "s1", slug: "s1" }); // we sent it, someone deleted it on the server
    const fresh = musician({ id: "n1", slug: "n1" });
    await setup([unknown, removed, removedOutside, fresh]);
    for (const t of [unknown, removed, removedOutside, fresh]) await writeOverlay(dir, portraitOverlay(t));
    await writeState({ id: "r1", slug: "r1", export: { at: "x", contentHash: "", status: "removed", reason: "remove", errors: [] } }, dir);
    await writeState({ id: "s1", slug: "s1", export: { at: "x", contentHash: "a".repeat(64), status: "done", errors: [] } }, dir);
    const server = new FakeServer();
    const ids = ["u1", "r1", "s1", "n1"];
    const dry = await runPortraits(cfg(), { admin: server, source: noNetwork }, { ids, export: true, dryRun: true });
    expect(dry.export).toMatchObject({ wouldExport: 1, unknownOnServer: 1, removed: 2, exported: 0 });
    expect(server.puts).toEqual([]);
    const real = await runPortraits(cfg(), { admin: server, source: noNetwork }, { ids, export: true });
    expect(server.puts.map((p) => p.id)).toEqual(["n1"]);
    expect(real.export?.unknownOnServer).toBe(1);
  });

  it("--claude-pick asks Claude only about undecided Commons files, records the spend and stays off by default", async () => {
    const undecided = [{ id: "photo-commons-5", url: "https://upload.wikimedia.org/x/Unknown_scan.jpg", thumbUrl: "https://upload.wikimedia.org/x/400px-Unknown_scan.jpg", credit: { author: "A", license: "CC BY-SA 4.0", licenseUrl: null, sourceUrl: "https://commons.wikimedia.org/wiki/File:Unknown_scan.jpg" }, storeAllowed: true, origin: "COMMONS" as const, sourceId: "commons" }];
    const t = musician({ status: "PUBLISHED" });
    await setup([t]);
    await writeOverlay(dir, portraitOverlay(t, { portrait: null, images: [], undecided }));
    const claude = new FakeClaude();
    claude.directReply = () => fakeMessage({ text: JSON.stringify({ candidateId: "photo-commons-5", confident: true, reason: "Портретне фото однієї людини." }), usage: { input_tokens: 2500, output_tokens: 300, cache_read_input_tokens: 0 } });

    const off = await runPortraits(cfg(), { claude: () => claude, source: noNetwork }, { ids: ["m1"] });
    expect(off.picks).toBe(0);
    const dry = await runPortraits(cfg(), { claude: () => claude, source: noNetwork }, { ids: ["m1"], claudePick: true, dryRun: true });
    expect(dry.pickWaiting).toBe(1);
    expect(claude.calls).toEqual([]);

    const on = await runPortraits(cfg(), { claude: () => claude, source: noNetwork }, { ids: ["m1"], claudePick: true });
    expect(on).toMatchObject({ picks: 1, picked: 1, withPortrait: 1, bySource: { CLAUDE: 1 } });
    const params = claude.direct[0]!.params;
    expect(params.model).toBe("claude-opus-5-5");
    expect(JSON.stringify(params.messages)).toContain("400px-Unknown_scan.jpg");
    expect((params as { output_config?: { effort?: string } }).output_config?.effort).toBe("low");
    const o = (await readOverlay(dir, "m1"))!;
    expect(o.portrait).toEqual({ source: "CLAUDE", url: "https://upload.wikimedia.org/x/Unknown_scan.jpg" });
    expect(o.images[0]!.store).toBe(true);
    expect((await readSpend(dir)).map((e) => [e.kind, e.budget, e.artistId])).toEqual([["portrait", "music", "m1"]]);
    // asked once: a second run does not pay again
    await runPortraits(cfg(), { claude: () => claude, source: noNetwork }, { ids: ["m1"], claudePick: true });
    expect(claude.direct).toHaveLength(1);
  });

  it("an unsure or invented answer is no pick; the cost guard holds picks above SCRAPER_CONFIRM_USD", async () => {
    const undecided = [{ id: "photo-commons-5", url: "https://upload.wikimedia.org/x/a.jpg", thumbUrl: null, credit: { author: null, license: "CC0", licenseUrl: null, sourceUrl: "https://commons.wikimedia.org/wiki/File:a.jpg" }, storeAllowed: true, origin: "COMMONS" as const, sourceId: "commons" }];
    const a = musician({ id: "a1", slug: "a1", status: "PUBLISHED" });
    const b = musician({ id: "b1", slug: "b1", status: "PUBLISHED" });
    await setup([a, b]);
    for (const t of [a, b]) await writeOverlay(dir, portraitOverlay(t, { portrait: null, images: [], undecided }));
    const claude = new FakeClaude();
    claude.directReply = () => fakeMessage({ text: JSON.stringify({ candidateId: "photo-commons-404", confident: true, reason: "?" }) });
    const s = await runPortraits(cfg(0.0001), { claude: () => claude, source: noNetwork }, { ids: ["a1", "b1"], claudePick: true });
    expect(claude.direct).toHaveLength(0); // even one pick is above the guard
    expect(s.pickWaiting).toBe(2);
    const y = await runPortraits(cfg(0.0001), { claude: () => claude, source: noNetwork }, { ids: ["a1"], claudePick: true, yes: true });
    expect(y).toMatchObject({ picks: 1, picked: 0, withPortrait: 0 });
  });

  it("report --estimate --portraits: $0 without --claude-pick, a bound with it", async () => {
    const a = musician({ id: "a1", slug: "a1" });
    const b = musician({ id: "b1", slug: "b1" });
    await setup([a, b]);
    await writeOverlay(dir, portraitOverlay(a, { portrait: null, images: [], undecided: [{ id: "x", url: "https://u/x.jpg", thumbUrl: null, credit: { author: null, license: null, licenseUrl: null, sourceUrl: "https://c/x" }, storeAllowed: false, origin: "COMMONS", sourceId: "commons" }] }));
    const free = await estimatePortraits({ dataDir: dir, model: "claude-opus-5-5" }, { ids: ["a1", "b1"] });
    expect(free).toMatchObject({ selected: 2, hidden: 2, looked: 1, needPick: 1, notLooked: 1, pickUsd: 0, pickUsdMax: 0 });
    expect(renderPortraitEstimate(free, false).join("\n")).toMatch(/Claude: \$0.00/);
    const pick = await estimatePortraits({ dataDir: dir, model: "claude-opus-5-5" }, { ids: ["a1", "b1"], claudePick: true });
    expect(pick.pickUsd).toBeGreaterThan(0);
    expect(pick.pickUsdMax).toBeCloseTo(pick.pickUsd * 2, 9);
  });
});
