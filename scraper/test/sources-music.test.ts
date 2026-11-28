import { beforeEach, describe, expect, it } from "vitest";
import { deezerData } from "../src/sources/deezer.ts";
import { isValidEmbed } from "../src/sources/embedIds.ts";
import { itunesData } from "../src/sources/itunes.ts";
import { soundcloudData } from "../src/sources/soundcloud.ts";
import { spotifyData } from "../src/sources/spotify.ts";
import { decodeXmlEntities, parseFeedEntries, youtubeData } from "../src/sources/youtube.ts";
import { websiteData } from "../src/sources/website.ts";
import { resetRobotsCache } from "../src/http/robots.ts";
import { MAX_DOCUMENT_CHARS } from "../src/sources/types.ts";
import { fakeFetch, fixture, useSourceEnv, type Responder } from "./helpers/fixtures.ts";

const opts = useSourceEnv();
beforeEach(() => resetRobotsCache());

const deezer: Responder = async (u) => {
  if (u.hostname !== "api.deezer.com") return null;
  if (u.pathname === "/artist/796042") return { body: await fixture("deezer/artist.json") };
  if (u.pathname === "/artist/796042/top") return { body: await fixture("deezer/top.json") };
  if (u.pathname === "/artist/796042/albums") return { body: await fixture("deezer/albums.json") };
  return null;
};

describe("isValidEmbed", () => {
  it("follows the shared id formats", () => {
    expect(isValidEmbed("SPOTIFY", "ARTIST", "6NTzEgUmN1PIBIYEHhf1kS")).toBe(true);
    expect(isValidEmbed("SPOTIFY", "ARTIST", "short")).toBe(false);
    expect(isValidEmbed("DEEZER", "TRACK", "1484237702")).toBe(true);
    expect(isValidEmbed("DEEZER", "TRACK", "1234567890123")).toBe(false);
    expect(isValidEmbed("APPLE_MUSIC", "ALBUM", "1114507048")).toBe(true);
    expect(isValidEmbed("APPLE_MUSIC", "TRACK", "1033595599:1033595614")).toBe(true);
    expect(isValidEmbed("APPLE_MUSIC", "TRACK", "1033595599")).toBe(false);
    expect(isValidEmbed("APPLE_MUSIC", "ARTIST", "362306254")).toBe(false);
    expect(isValidEmbed("SOUNDCLOUD", "ARTIST", "okean-elzy")).toBe(true);
    expect(isValidEmbed("SOUNDCLOUD", "ARTIST", "Okean Elzy")).toBe(false);
    expect(isValidEmbed("SOUNDCLOUD", "TRACK", "okean-elzy")).toBe(false);
    expect(isValidEmbed("BANDCAMP", "ALBUM", "12345")).toBe(true);
    expect(isValidEmbed("BANDCAMP", "ALBUM", "abc")).toBe(false);
  });
});

describe("deezerData", () => {
  it("returns the artist, top tracks, albums as music and works, and the picture", async () => {
    const { fetchImpl, requests } = fakeFetch([deezer]);
    const r = await deezerData("796042", opts(fetchImpl));
    expect(r.errors).toEqual([]);
    expect(requests).toEqual([
      "https://api.deezer.com/artist/796042",
      "https://api.deezer.com/artist/796042/top?limit=20",
      "https://api.deezer.com/artist/796042/albums?limit=20",
    ]);
    expect(r.music.find((m) => m.kind === "ARTIST")).toEqual({
      id: "dz-artist-796042", provider: "DEEZER", kind: "ARTIST", externalId: "796042", title: "Okean Elzy", url: "https://www.deezer.com/artist/796042", sourceId: "deezer",
    });
    const tracks = r.music.filter((m) => m.kind === "TRACK");
    const albums = r.music.filter((m) => m.kind === "ALBUM");
    expect(tracks).toHaveLength(20);
    expect(albums).toHaveLength(20);
    expect(tracks[0]).toMatchObject({ id: "dz-track-1484237702", externalId: "1484237702", title: "Місто весни", url: "https://www.deezer.com/track/1484237702" });
    expect(albums[0]).toMatchObject({ id: "dz-album-648160621", externalId: "648160621", title: "Lighthouse" });
    expect(r.works).toHaveLength(20);
    expect(r.works[0]).toMatchObject({ id: "work-dz-648160621", title: "Lighthouse", year: 2024, url: "https://www.deezer.com/album/648160621", sourceId: "deezer" });
    expect(r.works.every((w) => ["ALBUM", "SINGLE"].includes(w.type))).toBe(true);
    expect(new Set(r.music.map((m) => m.id)).size).toBe(r.music.length);
    expect(r.photos).toEqual([
      {
        id: "photo-dz-796042",
        url: "https://cdn-images.dzcdn.net/images/artist/74cd2b569722b663ad2bb2156ca299b7/1000x1000-000000-80-0-0.jpg",
        thumbUrl: "https://cdn-images.dzcdn.net/images/artist/74cd2b569722b663ad2bb2156ca299b7/250x250-000000-80-0-0.jpg",
        credit: { author: "Deezer", license: null, licenseUrl: null, sourceUrl: "https://www.deezer.com/artist/796042" },
        storeAllowed: false,
        origin: "DEEZER",
        sourceId: "deezer",
      },
    ]);
  });

  it("records an API error body and keeps the other requests going", async () => {
    const { fetchImpl } = fakeFetch([
      (u) => (u.pathname === "/artist/1" ? { body: JSON.stringify({ error: { type: "DataException", message: "no data", code: 800 } }) } : null),
      (u) => (u.pathname === "/artist/1/top" ? { body: JSON.stringify({ data: [{ id: 5, title: "Song", link: "https://www.deezer.com/track/5" }] }) } : null),
    ]);
    const r = await deezerData("1", opts(fetchImpl));
    expect(r.errors).toHaveLength(2); // artist error + albums 404
    expect(r.music.map((m) => m.id)).toEqual(["dz-track-5"]);
  });

  it("drops candidates with invalid ids and never throws on a network failure", async () => {
    const bad = await deezerData("abc", opts(fakeFetch([]).fetchImpl));
    expect(bad.music).toEqual([]);
    expect(bad.errors.length).toBeGreaterThan(0);
    const boom = (async () => { throw new TypeError("offline"); }) as typeof fetch;
    const r = await deezerData("796042", { ...opts(boom), sleep: async () => {} });
    expect(r.music).toEqual([]);
    expect(r.errors.length).toBeGreaterThan(0);
  });
});

const itunes = (country: string, albums: unknown, songs: unknown): Responder => async (u) => {
  if (u.hostname !== "itunes.apple.com" || u.searchParams.get("country") !== country) return null;
  return { body: JSON.stringify(u.searchParams.get("entity") === "song" ? songs : albums) };
};

describe("itunesData", () => {
  it("returns albums and tracks with collectionId and collectionId:trackId", async () => {
    const { fetchImpl, requests } = fakeFetch([itunes("ua", JSON.parse(await fixture("itunes/albums-ua.json")), JSON.parse(await fixture("itunes/songs-ua.json")))]);
    const r = await itunesData("362306254", opts(fetchImpl));
    expect(r.errors).toEqual([]);
    expect(requests).toEqual([
      "https://itunes.apple.com/lookup?id=362306254&entity=album&limit=20&country=ua",
      "https://itunes.apple.com/lookup?id=362306254&entity=song&limit=20&country=ua",
    ]);
    const albums = r.music.filter((m) => m.kind === "ALBUM");
    const tracks = r.music.filter((m) => m.kind === "TRACK");
    expect(albums).toHaveLength(20);
    expect(tracks).toHaveLength(20);
    expect(albums[0]).toEqual({
      id: "it-album-1114507048", provider: "APPLE_MUSIC", kind: "ALBUM", externalId: "1114507048", title: "Без меж",
      url: "https://music.apple.com/ua/album/%D0%B1%D0%B5%D0%B7-%D0%BC%D0%B5%D0%B6/1114507048", sourceId: "itunes",
    });
    expect(tracks[0]).toMatchObject({ id: "it-track-1033595599-1033595614", externalId: "1033595599:1033595614", title: "Обійми" });
    expect(tracks[0]!.url).not.toContain("uo=4");
    expect(tracks[0]!.url).toContain("i=1033595614");
    expect(r.music.every((m) => m.kind !== "ARTIST")).toBe(true);
    expect(r.works).toHaveLength(20);
    expect(r.works[0]).toMatchObject({ id: "work-it-1114507048", title: "Без меж", year: 2016, type: "ALBUM", sourceId: "itunes" });
  });

  it("falls back to the us storefront when ua has no results", async () => {
    const empty = { resultCount: 0, results: [] };
    const us = { resultCount: 2, results: [{ wrapperType: "artist" }, { wrapperType: "collection", collectionType: "Album", collectionId: 7, collectionName: "X - Single", collectionViewUrl: "https://music.apple.com/us/album/x/7?uo=4", releaseDate: "2020-01-02T00:00:00Z" }] };
    const { fetchImpl, requests } = fakeFetch([itunes("ua", empty, empty), itunes("us", us, empty)]);
    const r = await itunesData("362306254", opts(fetchImpl));
    expect(requests.filter((x) => x.includes("country=us"))).toHaveLength(2);
    expect(r.works).toEqual([{ id: "work-it-7", title: "X - Single", year: 2020, type: "SINGLE", url: "https://music.apple.com/us/album/x/7", sourceId: "itunes" }]);
    expect(r.music[0]).toMatchObject({ id: "it-album-7", externalId: "7" });
  });

  it("never throws", async () => {
    const r = await itunesData("362306254", opts(fakeFetch([]).fetchImpl));
    expect(r.music).toEqual([]);
    expect(r.errors.length).toBeGreaterThan(0);
  });
});

describe("youtube", () => {
  it("decodes XML entities including numeric ones", () => {
    expect(decodeXmlEntities("A &amp; B &quot;q&quot; &#39;x&#39; &#x41; &lt;i&gt; &unknown;")).toBe(`A & B "q" 'x' A <i> &unknown;`);
  });

  it("parses feed entries", () => {
    const xml = `<feed><title>Chan</title><entry><yt:videoId>abcdefghijk</yt:videoId><title>One &amp; two</title><published>2020-01-01T00:00:00+00:00</published></entry><entry><yt:videoId>bad</yt:videoId><title>Bad</title></entry></feed>`;
    expect(parseFeedEntries(xml)).toEqual([
      { videoId: "abcdefghijk", title: "One & two", publishedAt: "2020-01-01T00:00:00+00:00" },
      { videoId: "bad", title: "Bad", publishedAt: null },
    ]);
  });

  it("returns at most 15 videos, skipping #shorts and invalid ids", async () => {
    const xml = await fixture("youtube/feed.xml");
    const { fetchImpl, requests } = fakeFetch([(u) => (u.hostname === "www.youtube.com" ? { body: xml } : null)]);
    const r = await youtubeData("UCjJ-oj2aJTINILYLDv2MFEQ", opts(fetchImpl));
    expect(requests).toEqual(["https://www.youtube.com/feeds/videos.xml?channel_id=UCjJ-oj2aJTINILYLDv2MFEQ"]);
    expect(r.errors).toEqual([]);
    expect(r.videos.length).toBeGreaterThan(0);
    expect(r.videos.length).toBeLessThanOrEqual(15);
    expect(r.videos.some((v) => /#shorts/i.test(v.title))).toBe(false);
    expect(r.videos.some((v) => v.title.includes("&quot;") || v.title.includes("&amp;"))).toBe(false);
    expect(r.videos.find((v) => v.youtubeId === "S75BHpfNV7I")).toBeUndefined(); // a short
    expect(r.videos[0]).toMatchObject({ id: `yt-${r.videos[0]!.youtubeId}`, sourceId: "youtube" });
    expect(r.videos[0]!.publishedAt).toMatch(/^\d{4}-/);
    expect(r.videos.some((v) => v.title.includes('"'))).toBe(true);
  });

  it("filters #SHORTS case-insensitively, caps at 15 and reports a missing channel", async () => {
    const entries = Array.from({ length: 30 }, (_, i) => `<entry><yt:videoId>${String(i).padStart(11, "v")}</yt:videoId><title>${i === 0 ? "x #SHORTS" : `Video ${i}`}</title></entry>`).join("");
    const { fetchImpl } = fakeFetch([() => ({ body: `<feed>${entries}</feed>` })]);
    const r = await youtubeData("UCjJ-oj2aJTINILYLDv2MFEQ", opts(fetchImpl));
    expect(r.videos).toHaveLength(15);
    expect(r.videos[0]!.title).toBe("Video 1");
    const missing = await youtubeData("UCaaaaaaaaaaaaaaaaaaaaaa", opts(fakeFetch([]).fetchImpl));
    expect(missing.videos).toEqual([]);
    expect(missing.errors).toHaveLength(1);
    const invalid = await youtubeData("nope", opts(fetchImpl));
    expect(invalid.videos).toEqual([]);
    expect(invalid.errors).toHaveLength(1);
  });
});

describe("soundcloudData", () => {
  it("returns an artist candidate from oEmbed on 200", async () => {
    const { fetchImpl, requests } = fakeFetch([async (u) => (u.hostname === "soundcloud.com" ? { body: await fixture("soundcloud/oembed.json") } : null)]);
    const r = await soundcloudData("okean-elzy", opts(fetchImpl));
    expect(requests).toEqual(["https://soundcloud.com/oembed?format=json&url=https%3A%2F%2Fsoundcloud.com%2Fokean-elzy"]);
    expect(r.music).toEqual([
      { id: "sc-artist-okean-elzy", provider: "SOUNDCLOUD", kind: "ARTIST", externalId: "okean-elzy", title: "Океан Ельзи (Okean Elzy official)", url: "https://soundcloud.com/okean-elzy", sourceId: "soundcloud" },
    ]);
  });

  it("returns nothing on 404 and for an invalid user", async () => {
    const r = await soundcloudData("nobody", opts(fakeFetch([]).fetchImpl));
    expect(r.music).toEqual([]);
    const bad = await soundcloudData("Okean Elzy", opts(fakeFetch([]).fetchImpl));
    expect(bad.music).toEqual([]);
  });
});

describe("spotifyData", () => {
  it("makes an artist candidate without network access", () => {
    expect(spotifyData("6NTzEgUmN1PIBIYEHhf1kS").music).toEqual([
      { id: "sp-artist-6NTzEgUmN1PIBIYEHhf1kS", provider: "SPOTIFY", kind: "ARTIST", externalId: "6NTzEgUmN1PIBIYEHhf1kS", title: null, url: "https://open.spotify.com/artist/6NTzEgUmN1PIBIYEHhf1kS", sourceId: "spotify" },
    ]);
    expect(spotifyData("bad").music).toEqual([]);
  });
});

describe("websiteData", () => {
  const site = (robots: string, html: string, extra?: Responder): Responder[] => [
    ...(extra ? [extra] : []),
    (u) => (u.pathname === "/robots.txt" ? { body: robots } : null),
    (u) => (u.pathname === "/" ? { body: html } : null),
  ];

  it("extracts title, description, visible text and og:image", async () => {
    const { fetchImpl } = fakeFetch(site(await fixture("website/robots.txt"), await fixture("website/home.html")));
    const r = await websiteData("https://okeanelzy.com", opts(fetchImpl));
    expect(r.errors).toEqual([]);
    expect(r.documents).toHaveLength(1);
    const doc = r.documents[0]!;
    expect(doc).toMatchObject({ id: "site", kind: "WEBSITE", title: "Океан Ельзи | Офіційний сайт", url: "https://okeanelzy.com", lang: "uk", license: null });
    expect(doc.text).toContain("Офіційний сайт гурту «Океан Ельзи»: новини, концерти, музика & відео.");
    expect(doc.text).toContain("Український рок-гурт, заснований у 1994 році у Львові. Лідер гурту — Святослав Вакарчук.");
    expect(doc.text).toContain("Нові пісні & концерти");
    for (const junk of ["SCRIPT-TEXT", "HEADER-TEXT", "NAV-TEXT", "FOOTER-TEXT", "NOSCRIPT-TEXT", "INLINE-SCRIPT", "color: red", "  "]) expect(doc.text).not.toContain(junk);
    expect(r.photos).toEqual([
      {
        id: "photo-site-og",
        url: "https://okeanelzy.com/wp-content/uploads/og-image.jpg",
        thumbUrl: null,
        credit: { author: "Океан Ельзи", license: null, licenseUrl: null, sourceUrl: "https://okeanelzy.com" },
        storeAllowed: false,
        origin: "WEBSITE",
        sourceId: "site",
      },
    ]);
  });

  it("does not fetch the page when robots.txt disallows everything", async () => {
    const { fetchImpl, requests } = fakeFetch(site("User-agent: *\nDisallow: /\n", "<html><title>x</title></html>"));
    const r = await websiteData("https://example.org/", opts(fetchImpl));
    expect(r.documents).toEqual([]);
    expect(r.photos).toEqual([]);
    expect(r.errors).toHaveLength(1);
    expect(requests.some((x) => x.endsWith("/") && !x.endsWith("robots.txt"))).toBe(false);
  });

  it("caps text at 30000 chars, ignores http og:image and uses the host as site name", async () => {
    const html = `<html><head><title>T</title><meta property="og:image" content="http://insecure.example/a.jpg"></head><body><p>${"слово ".repeat(20_000)}</p></body></html>`;
    const { fetchImpl } = fakeFetch(site("", html));
    const r = await websiteData("https://example.org", opts(fetchImpl));
    expect(r.documents[0]!.text.length).toBeLessThanOrEqual(MAX_DOCUMENT_CHARS);
    expect(r.photos).toEqual([]);
    const withImg = await websiteData("https://example.net", opts(fakeFetch(site("", `<html><head><meta content="//cdn.example.net/i.png" property="og:image"></head><body>hi</body></html>`)).fetchImpl));
    expect(withImg.photos[0]).toMatchObject({ url: "https://cdn.example.net/i.png", credit: { author: "example.net" } });
  });

  it("rejects pages over 2 MB and error responses without throwing", async () => {
    const big = `<html><body>${"a".repeat(2 * 1024 * 1024 + 10)}</body></html>`;
    const r = await websiteData("https://big.example", opts(fakeFetch(site("", big)).fetchImpl));
    expect(r.documents).toEqual([]);
    expect(r.errors).toHaveLength(1);
    const blocked = await websiteData("https://blocked.example", opts(fakeFetch([(u) => (u.pathname === "/" ? { status: 429, body: await_blocked() } : null)]).fetchImpl));
    expect(blocked.documents).toEqual([]);
    expect(blocked.errors).toHaveLength(1);
  });
});

function await_blocked(): string {
  return "<html><title>Перевірка безпеки</title></html>";
}
