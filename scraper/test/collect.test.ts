import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { EnrichmentTarget } from "../src/backend/types.ts";
import { bundleHash, collect, runCollect } from "../src/collect/collect.ts";
import { resetRobotsCache } from "../src/http/robots.ts";
import { resetPoliteState } from "../src/http/polite.ts";
import { readState, writeState } from "../src/store/state.ts";
import { fakeFetch, fixture, fixtureJson, MBID_BAND, WIKIDATA_BAND, type Responder } from "./helpers/fixtures.ts";

let dir = "";
beforeEach(async () => {
  resetPoliteState();
  resetRobotsCache();
  dir = await mkdtemp(join(tmpdir(), "scraper-collect-"));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const src = (fetchImpl: typeof fetch, extra: object = {}) => ({ dataDir: dir, fetchImpl, sleep: async () => {}, ...extra });

function target(id: string, over: Partial<EnrichmentTarget> = {}): EnrichmentTarget {
  return {
    id, slug: `slug-${id}`, name: `Artist ${id}`, kind: "BAND", status: "PUBLISHED", source: "WIKIPEDIA", wikidataId: null, wikiTitle: null,
    dates: { birth: null, death: null, activeFrom: null, activeTo: null }, placeName: null, links: [], youtubeChannelUrl: null, enrichment: null, ...over,
  } as EnrichmentTarget;
}

const wikidata: Responder = async (u) => {
  if (u.hostname !== "www.wikidata.org") return null;
  const m = u.pathname.match(/Special:EntityData\/(Q\d+)\.json/);
  if (m) return { body: await fixture(`wikidata/${m[1]}.json`) };
  if (u.searchParams.get("action") === "wbgetentities") return { body: await fixture("wikidata/labels-oel-members.json") };
  return null;
};
const wikipedia: Responder = async (u) => (u.hostname.endsWith(".wikipedia.org") ? { body: await fixture("wikipedia/uk-Okean-Elzy.json") } : null);
const musicbrainz: Responder = async (u) => {
  if (u.hostname !== "musicbrainz.org") return null;
  if (u.pathname === `/ws/2/artist/${MBID_BAND}`) return { body: await fixture("musicbrainz/artist.json") };
  if (u.pathname === "/ws/2/release-group") return { body: await fixture(u.searchParams.get("type") === "single" ? "musicbrainz/rg-single.json" : "musicbrainz/rg-album.json") };
  return null;
};
const commons: Responder = async (u) => {
  if (u.hostname !== "commons.wikimedia.org") return null;
  if (u.searchParams.get("list") === "categorymembers") return { body: await fixture("commons/category-members.json") };
  if (u.searchParams.get("prop") === "imageinfo") return { body: JSON.stringify(await fixtureJson(`commons/imageinfo-${u.searchParams.get("iiurlwidth")}.json`)) };
  return null;
};
const deezer: Responder = async (u) => {
  if (u.hostname !== "api.deezer.com") return null;
  const f: Record<string, string> = { "/artist/796042": "artist", "/artist/796042/top": "top", "/artist/796042/albums": "albums" };
  return f[u.pathname] ? { body: await fixture(`deezer/${f[u.pathname]}.json`) } : null;
};
const itunes: Responder = async (u) => {
  if (u.hostname !== "itunes.apple.com" || u.searchParams.get("country") !== "ua") return null;
  return { body: await fixture(`itunes/${u.searchParams.get("entity") === "song" ? "songs" : "albums"}-ua.json`) };
};
const youtube: Responder = async (u) => (u.hostname === "www.youtube.com" ? { body: await fixture("youtube/feed.xml") } : null);
const soundcloud: Responder = async (u) => (u.hostname === "soundcloud.com" ? { body: await fixture("soundcloud/oembed.json") } : null);
const website: Responder = async (u) => {
  if (u.hostname !== "okeanelzy.com") return null;
  return { body: await fixture(u.pathname === "/robots.txt" ? "website/robots.txt" : "website/home.html") };
};
const all = [wikidata, wikipedia, musicbrainz, commons, deezer, itunes, youtube, soundcloud, website];

const band = () => target("band", { wikidataId: WIKIDATA_BAND, name: "Океан Ельзи" });
const NOW = () => Date.parse("2026-11-28T10:00:00Z");

describe("collect", () => {
  it("gathers ids and candidates for a band with every id", async () => {
    const { fetchImpl } = fakeFetch(all);
    const b = await collect(band(), src(fetchImpl, { now: NOW }));
    expect(b.errors).toEqual([]);
    expect(b.collectedAt).toBe("2026-11-28T10:00:00.000Z");
    expect(b.externalIds).toMatchObject({ wikidata: WIKIDATA_BAND, musicbrainz: MBID_BAND, deezer: "796042", apple: "362306254", spotify: "6NTzEgUmN1PIBIYEHhf1kS", youtubeChannel: "UCjJ-oj2aJTINILYLDv2MFEQ", soundcloud: "okean-elzy" });
    expect(b.documents.map((d) => d.id)).toEqual(expect.arrayContaining(["wp-uk", "site"]));
    const providers = new Set(b.candidates.music.map((m) => m.provider));
    expect(providers).toEqual(new Set(["DEEZER", "APPLE_MUSIC", "SPOTIFY", "SOUNDCLOUD"]));
    expect(b.candidates.videos.length).toBeGreaterThan(0);
    expect(b.candidates.photos.map((p) => p.origin)).toEqual(expect.arrayContaining(["COMMONS", "DEEZER", "WEBSITE"]));
    expect(b.candidates.works.length).toBeGreaterThan(0);
    expect(b.candidates.projects.length).toBeGreaterThan(0);
    for (const key of ["photos", "works", "music", "videos", "projects", "links"] as const) {
      const ids = b.candidates[key].map((c) => c.id);
      expect(new Set(ids).size, key).toBe(ids.length);
    }
    const urls = b.candidates.photos.map((p) => p.url);
    expect(new Set(urls).size).toBe(urls.length);
  });

  it("uses only the artist's own links when there is no Wikidata id (no name search)", async () => {
    const t = target("solo", {
      name: "Solo",
      links: [
        { platform: "DEEZER", url: "https://www.deezer.com/artist/796042" },
        { platform: "SPOTIFY", url: "https://open.spotify.com/artist/6NTzEgUmN1PIBIYEHhf1kS" },
        { platform: "YOUTUBE", url: "https://www.youtube.com/channel/UCjJ-oj2aJTINILYLDv2MFEQ" },
      ],
    } as Partial<EnrichmentTarget>);
    const { fetchImpl, requests } = fakeFetch(all);
    const b = await collect(t, src(fetchImpl, { now: NOW }));
    expect(b.externalIds).toEqual({ deezer: "796042", spotify: "6NTzEgUmN1PIBIYEHhf1kS", youtubeChannel: "UCjJ-oj2aJTINILYLDv2MFEQ" });
    expect(requests.some((r) => r.includes("wikidata") || r.includes("musicbrainz"))).toBe(false);
    expect(requests.some((r) => /search|query=/i.test(r))).toBe(false);
    expect(b.candidates.music.map((m) => m.id)).toEqual(expect.arrayContaining(["dz-artist-796042", "sp-artist-6NTzEgUmN1PIBIYEHhf1kS"]));
    expect(b.candidates.videos.length).toBeGreaterThan(0);
  });

  it("prefers Wikidata over the artist's links on conflict and lets MusicBrainz fill gaps", async () => {
    const t = target("band", { wikidataId: WIKIDATA_BAND, links: [{ platform: "DEEZER", url: "https://www.deezer.com/artist/111" }, { platform: "BANDCAMP", url: "https://someone.bandcamp.com/" }] } as Partial<EnrichmentTarget>);
    const { fetchImpl } = fakeFetch(all);
    const b = await collect(t, src(fetchImpl));
    expect(b.externalIds.deezer).toBe("796042");
    expect(b.externalIds.bandcamp).toBe("someone");
  });

  it("takes ids missing from the links from MusicBrainz url-rels", async () => {
    const t = target("mbonly", { links: [{ platform: "OTHER", url: `https://musicbrainz.org/artist/${MBID_BAND}` }] } as Partial<EnrichmentTarget>);
    const { fetchImpl } = fakeFetch(all);
    const b = await collect(t, src(fetchImpl));
    expect(b.externalIds).toMatchObject({ musicbrainz: MBID_BAND, spotify: "6NTzEgUmN1PIBIYEHhf1kS", soundcloud: "okean-elzy" });
    expect(b.candidates.links.length).toBeGreaterThan(0);
  });

  it("keeps the other sources when one fails", async () => {
    const broken: Responder = (u) => (u.hostname === "api.deezer.com" ? { status: 500, body: "boom" } : null);
    const { fetchImpl } = fakeFetch([broken, ...all]);
    const b = await collect(band(), src(fetchImpl));
    expect(b.errors.some((e) => e.source === "deezer")).toBe(true);
    expect(b.candidates.music.some((m) => m.provider === "DEEZER")).toBe(false);
    expect(b.candidates.music.some((m) => m.provider === "APPLE_MUSIC")).toBe(true);
    expect(b.candidates.videos.length).toBeGreaterThan(0);
    expect(b.documents.length).toBeGreaterThan(0);
  });

  it("survives an adapter that throws", async () => {
    const fetchImpl = (async (input: string | URL | Request) => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
      if (url.hostname === "soundcloud.com") throw new TypeError("offline");
      return fakeFetch(all).fetchImpl(input);
    }) as typeof fetch;
    const b = await collect(band(), src(fetchImpl));
    expect(b.errors.some((e) => e.source === "soundcloud")).toBe(true);
    expect(b.candidates.music.some((m) => m.provider === "DEEZER")).toBe(true);
  });

  it("sets musicianSlug on projects whose Wikidata id is an artist on the site", async () => {
    const vakarchuk = target("vak", { slug: "svyatoslav-vakarchuk", wikidataId: "Q2622781" });
    const { fetchImpl } = fakeFetch(all);
    const b = await collect(band(), src(fetchImpl, { targets: [band(), vakarchuk] }));
    const p = b.candidates.projects.filter((x) => x.wikidataId === "Q2622781");
    expect(p).toHaveLength(1);
    expect(p[0]!.musicianSlug).toBe("svyatoslav-vakarchuk");
    expect(b.candidates.projects.filter((x) => x.wikidataId && x.wikidataId !== "Q2622781").every((x) => x.musicianSlug === null)).toBe(true);
  });

  it("gives the same bundleHash for the same input regardless of collectedAt", async () => {
    const run = async (now: number) => {
      const { fetchImpl } = fakeFetch(all);
      return collect(band(), src(fetchImpl, { now: () => now }));
    };
    const a = await run(1_000_000_000_000);
    const b = await run(1_800_000_000_000);
    expect(a.collectedAt).not.toBe(b.collectedAt);
    expect(bundleHash(a)).toBe(bundleHash(b));
    expect(bundleHash(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(bundleHash({ ...a, externalIds: { ...a.externalIds, deezer: "1" } })).not.toBe(bundleHash(a));
    // key order does not matter
    const reordered = JSON.parse(JSON.stringify({ ...a, externalIds: Object.fromEntries(Object.entries(a.externalIds).reverse()) }));
    expect(bundleHash(reordered)).toBe(bundleHash(a));
  });

  it("gives the same bundleHash when only the server stamp, the status or error wording changed", async () => {
    const { fetchImpl } = fakeFetch(all);
    const a = await collect(band(), src(fetchImpl));
    const stamped = { ...a, artist: { ...a.artist, enrichment: { contentHash: "f".repeat(64), updatedAt: "2026-11-29T10:00:00Z" } } };
    expect(bundleHash(stamped)).toBe(bundleHash(a));
    const restamped = { ...stamped, artist: { ...stamped.artist, enrichment: { contentHash: "e".repeat(64), updatedAt: "2026-12-06T10:00:00Z" } } };
    expect(bundleHash(restamped)).toBe(bundleHash(a));
    expect(bundleHash({ ...a, artist: { ...a.artist, status: "HIDDEN" as const } })).toBe(bundleHash(a));
    const withError = { ...a, errors: [{ source: "deezer", message: "HTTP 503 at 10:00" }] };
    expect(bundleHash({ ...withError, errors: [{ source: "deezer", message: "HTTP 503 at 11:00" }] })).toBe(bundleHash(withError));
    // what the synthesis reads still counts
    expect(bundleHash(withError)).not.toBe(bundleHash(a));
    const doc = a.documents[0]!;
    expect(bundleHash({ ...a, documents: [{ ...doc, text: `${doc.text} more` }, ...a.documents.slice(1)] })).not.toBe(bundleHash(a));
    expect(bundleHash({ ...a, artist: { ...a.artist, name: "Інша назва" } })).not.toBe(bundleHash(a));
  });
});

describe("runCollect", () => {
  const DAY = 86_400_000;
  const noNetwork = () => fakeFetch([]).fetchImpl;
  const targets = [target("a"), target("b"), target("c")];

  it("writes bundles and state for targets without a bundle", async () => {
    const lines: string[] = [];
    const s = await runCollect(targets, { ...src(noNetwork(), { now: NOW }), log: (m: string) => lines.push(m) });
    expect(s).toMatchObject({ processed: 3, skipped: 0 });
    for (const id of ["a", "b", "c"]) {
      const bundle = JSON.parse(await readFile(join(dir, "bundles", `${id}.json`), "utf8"));
      expect(bundle.artist.id).toBe(id);
      const st = await readState(id, dir);
      expect(st?.collect).toMatchObject({ at: "2026-11-28T10:00:00.000Z", errors: [] });
      expect(st?.collect?.bundleHash).toBe(bundleHash(bundle));
      expect(st?.slug).toBe(`slug-${id}`);
    }
    expect(lines.length).toBeGreaterThan(0);
  });

  it("skips fresh bundles, redoes old ones and honours --force, --ids and --limit", async () => {
    await runCollect(targets, src(noNetwork(), { now: NOW }));
    const again = await runCollect(targets, src(noNetwork(), { now: () => NOW() + 10 * DAY }));
    expect(again).toMatchObject({ processed: 0, skipped: 3 });
    const old = await runCollect(targets, src(noNetwork(), { now: () => NOW() + 31 * DAY }));
    expect(old).toMatchObject({ processed: 3, skipped: 0 });
    const forced = await runCollect(targets, { ...src(noNetwork(), { now: () => NOW() + 32 * DAY }), force: true, ids: ["b"] });
    expect(forced.processed).toBe(1);
    const limited = await runCollect(targets, { ...src(noNetwork(), { now: () => NOW() + 100 * DAY }), limit: 2 });
    expect(limited.processed).toBe(2);
  });

  it("collects a target whose state exists but whose bundle file is missing", async () => {
    await writeState({ id: "a", slug: "slug-a", collect: { at: "2026-11-28T10:00:00.000Z", bundleHash: "x", errors: [] } }, dir);
    const s = await runCollect([target("a")], src(noNetwork(), { now: NOW }));
    expect(s.processed).toBe(1);
    await expect(stat(join(dir, "bundles", "a.json"))).resolves.toBeDefined();
  });

  it("reports --ids that match nothing", async () => {
    const s = await runCollect(targets, { ...src(noNetwork(), { now: NOW }), ids: ["a", "slug-b", "ghost"] });
    expect(s.processed).toBe(2);
    expect(s.notFound).toEqual(["ghost"]);
  });

  it("counts targets with source errors and keeps going", async () => {
    const t = target("x", { links: [{ platform: "DEEZER", url: "https://www.deezer.com/artist/796042" }] } as Partial<EnrichmentTarget>);
    const s = await runCollect([t, target("y")], src(noNetwork(), { now: NOW }));
    expect(s).toMatchObject({ processed: 2, withErrors: 1 });
    expect((await readState("x", dir))?.collect?.errors.length).toBeGreaterThan(0);
  });
});
