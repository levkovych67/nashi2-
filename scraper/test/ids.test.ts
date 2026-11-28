import { describe, expect, it } from "vitest";
import { idsFromLinks, platformOfUrl } from "../src/sources/ids.ts";
import { isFreeLicense } from "../src/sources/license.ts";

const l = (platform: string, url: string) => ({ platform, url });

describe("idsFromLinks", () => {
  it("parses Spotify artist URLs, including locale prefix and query", () => {
    expect(idsFromLinks([l("SPOTIFY", "https://open.spotify.com/artist/6NTzEgUmN1PIBIYEHhf1kS?si=abc")])).toEqual({ spotify: "6NTzEgUmN1PIBIYEHhf1kS" });
    expect(idsFromLinks([l("SPOTIFY", "https://open.spotify.com/intl-uk/artist/6NTzEgUmN1PIBIYEHhf1kS")])).toEqual({ spotify: "6NTzEgUmN1PIBIYEHhf1kS" });
  });
  it("ignores Spotify album and track URLs", () => {
    expect(idsFromLinks([l("SPOTIFY", "https://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy")])).toEqual({});
  });
  it("parses YouTube channel ids only", () => {
    expect(idsFromLinks([l("YOUTUBE", "https://www.youtube.com/channel/UCjJ-oj2aJTINILYLDv2MFEQ")])).toEqual({ youtubeChannel: "UCjJ-oj2aJTINILYLDv2MFEQ" });
    expect(idsFromLinks([l("YOUTUBE", "https://www.youtube.com/@okeanelzy")])).toEqual({});
    expect(idsFromLinks([l("YOUTUBE", "https://www.youtube.com/watch?v=dQw4w9WgXcQ")])).toEqual({});
  });
  it("parses SoundCloud users and skips reserved paths", () => {
    expect(idsFromLinks([l("SOUNDCLOUD", "https://soundcloud.com/okean-elzy")])).toEqual({ soundcloud: "okean-elzy" });
    expect(idsFromLinks([l("SOUNDCLOUD", "https://soundcloud.com/okean-elzy/sets/album")])).toEqual({ soundcloud: "okean-elzy" });
    expect(idsFromLinks([l("SOUNDCLOUD", "https://soundcloud.com/discover")])).toEqual({});
  });
  it("parses Deezer artist URLs", () => {
    expect(idsFromLinks([l("DEEZER", "https://www.deezer.com/en/artist/796042")])).toEqual({ deezer: "796042" });
    expect(idsFromLinks([l("DEEZER", "https://www.deezer.com/artist/796042")])).toEqual({ deezer: "796042" });
    expect(idsFromLinks([l("DEEZER", "https://www.deezer.com/album/796042")])).toEqual({});
  });
  it("parses Apple Music artist URLs", () => {
    expect(idsFromLinks([l("APPLE_MUSIC", "https://music.apple.com/ua/artist/%D0%BE%D0%BA%D0%B5%D0%B0%D0%BD-%D0%B5%D0%BB%D1%8C%D0%B7%D0%B8/362306254")])).toEqual({ apple: "362306254" });
    expect(idsFromLinks([l("APPLE_MUSIC", "https://music.apple.com/us/artist/362306254")])).toEqual({ apple: "362306254" });
    expect(idsFromLinks([l("APPLE_MUSIC", "https://music.apple.com/us/album/x/12345")])).toEqual({});
  });
  it("parses Bandcamp subdomains but not the root or www", () => {
    expect(idsFromLinks([l("BANDCAMP", "https://okeanelzy.bandcamp.com/")])).toEqual({ bandcamp: "okeanelzy" });
    expect(idsFromLinks([l("BANDCAMP", "https://bandcamp.com/")])).toEqual({});
    expect(idsFromLinks([l("BANDCAMP", "https://www.bandcamp.com/")])).toEqual({});
  });
  it("parses MusicBrainz artist, Wikidata, Discogs and website links", () => {
    expect(
      idsFromLinks([
        l("OTHER", "https://musicbrainz.org/artist/87a417d3-f118-43e0-bece-3de1bd90fce0"),
        l("OTHER", "https://www.wikidata.org/wiki/Q1008489"),
        l("OTHER", "https://www.discogs.com/artist/125748-Okean-Elzy"),
        l("WEBSITE", "https://okeanelzy.com/"),
      ]),
    ).toEqual({ musicbrainz: "87a417d3-f118-43e0-bece-3de1bd90fce0", wikidata: "Q1008489", discogs: "125748", website: "https://okeanelzy.com/" });
  });
  it("keeps the first id per platform", () => {
    expect(idsFromLinks([l("DEEZER", "https://www.deezer.com/artist/1"), l("DEEZER", "https://www.deezer.com/artist/2")])).toEqual({ deezer: "1" });
  });
  it("yields no id for short-link and embed URLs", () => {
    expect(idsFromLinks([l("SOUNDCLOUD", "https://on.soundcloud.com/abc123")])).toEqual({});
    expect(idsFromLinks([l("SOUNDCLOUD", "https://w.soundcloud.com/player/?url=https%3A%2F%2Fapi.soundcloud.com%2Ftracks%2F1")])).toEqual({});
    expect(idsFromLinks([l("SOUNDCLOUD", "https://soundcloud.com/player")])).toEqual({});
    expect(idsFromLinks([l("SOUNDCLOUD", "https://www.soundcloud.com/okean-elzy"), l("SOUNDCLOUD", "https://m.soundcloud.com/x")])).toEqual({ soundcloud: "okean-elzy" });
    expect(idsFromLinks([l("YOUTUBE", "https://youtu.be/UCjJ-oj2aJTINILYLDv2MFEQ")])).toEqual({});
    expect(idsFromLinks([l("YOUTUBE", "https://www.youtube.com/embed/UCjJ-oj2aJTINILYLDv2MFEQ")])).toEqual({});
    expect(idsFromLinks([l("SPOTIFY", "https://open.spotify.com/embed/artist/6NTzEgUmN1PIBIYEHhf1kS")])).toEqual({});
    expect(idsFromLinks([l("APPLE_MUSIC", "https://embed.music.apple.com/us/artist/okean/362306254")])).toEqual({});
    expect(idsFromLinks([l("DEEZER", "https://widget.deezer.com/widget/dark/artist/796042")])).toEqual({});
    expect(idsFromLinks([l("DEEZER", "https://dzr.page.link/artist/796042")])).toEqual({});
    expect(idsFromLinks([l("OTHER", "https://evil.musicbrainz.org.example.com/artist/87a417d3-f118-43e0-bece-3de1bd90fce0")])).toEqual({});
  });
  it("ignores garbage without throwing", () => {
    expect(idsFromLinks([l("SPOTIFY", "not a url"), l("OTHER", ""), l("DEEZER", "javascript:alert(1)"), l("X", "https://example.com/artist/5")])).toEqual({});
    expect(idsFromLinks([])).toEqual({});
  });
});

describe("isFreeLicense (mirrors FreeLicenseTest.java)", () => {
  it.each([
    "CC0", "CC0 1.0", "cc0-1.0", "Public domain", "public-domain", "PUBLIC DOMAIN", "PD", "PD-old", "PD-US", "pd-old-70",
    "CC BY 4.0", "CC-BY-4.0", "cc by 2.0", "CC BY 2.5", "CC BY-SA 3.0", "CC BY-SA 4.0", "cc-by-sa-2.0", "CC BY SA 4.0", " CC BY-SA 3.0 ",
  ])("free: %s", (license) => expect(isFreeLicense(license)).toBe(true));
  it.each([
    "CC BY-NC 4.0", "CC BY-NC-SA 4.0", "CC BY-NC-ND 3.0", "cc-by-nc-2.0", "CC BY-ND 4.0", "CC BY-ND-2.0", "All rights reserved", "", "  ", "Copyrighted", "CC BY-SA 4.0 NC",
  ])("not free: %j", (license) => expect(isFreeLicense(license)).toBe(false));
  it("null and undefined are not free", () => {
    expect(isFreeLicense(null)).toBe(false);
    expect(isFreeLicense(undefined)).toBe(false);
  });
});

describe("platformOfUrl", () => {
  it.each(["https://x.com/a", "https://mobile.twitter.com/a", "https://m.x.com/a", "https://mobile.x.com/a", "https://twitter.com/a"])("X: %s", (u) => expect(platformOfUrl(u)).toBe("X"));
  it("returns null for unknown hosts", () => expect(platformOfUrl("https://example.com/")).toBeNull());
});
