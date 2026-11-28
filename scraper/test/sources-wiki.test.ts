import { describe, expect, it } from "vitest";
import { commonsPhotos } from "../src/sources/commons.ts";
import { musicbrainzData } from "../src/sources/musicbrainz.ts";
import { wikidataIds, wikidataProjects } from "../src/sources/wikidata.ts";
import { wikipediaDocument, wikipediaDocuments } from "../src/sources/wikipedia.ts";
import { MAX_DOCUMENT_CHARS } from "../src/sources/types.ts";
import { fakeFetch, fixture, fixtureJson, MBID_BAND, useSourceEnv, WIKIDATA_BAND, type Responder } from "./helpers/fixtures.ts";

const opts = useSourceEnv();

const wikidata: Responder = async (u) => {
  if (u.hostname !== "www.wikidata.org") return null;
  const m = u.pathname.match(/Special:EntityData\/(Q\d+)\.json/);
  if (m) {
    try {
      return { body: await fixture(`wikidata/${m[1]}.json`) };
    } catch {
      return { status: 404, body: "{}" };
    }
  }
  if (u.searchParams.get("action") === "wbgetentities") return { body: await fixture("wikidata/labels-oel-members.json") };
  return null;
};

const wikipedia: Responder = async (u) => {
  if (!u.hostname.endsWith(".wikipedia.org")) return null;
  const lang = u.hostname.split(".")[0];
  const title = u.searchParams.get("titles");
  const files: Record<string, string> = { "uk:Океан Ельзи": "uk-Okean-Elzy", "uk:Бобир Андрій Матвійович": "uk-Bobyr", "en:Andriy Matviyevych Bobyr": "en-Bobyr" };
  const file = files[`${lang}:${title}`] ?? "uk-missing";
  return { body: await fixture(`wikipedia/${file}.json`) };
};

const musicbrainz: Responder = async (u) => {
  if (u.hostname !== "musicbrainz.org") return null;
  if (u.pathname === `/ws/2/artist/${MBID_BAND}`) return { body: await fixture("musicbrainz/artist.json") };
  if (u.pathname === "/ws/2/release-group") {
    return { body: await fixture(u.searchParams.get("type") === "single" ? "musicbrainz/rg-single.json" : "musicbrainz/rg-album.json") };
  }
  return null;
};

const commons = (patch?: (json: any) => void): Responder => async (u) => {
  if (u.hostname !== "commons.wikimedia.org") return null;
  if (u.searchParams.get("list") === "categorymembers") return { body: await fixture("commons/category-members.json") };
  if (u.searchParams.get("prop") === "imageinfo") {
    const json = await fixtureJson(`commons/imageinfo-${u.searchParams.get("iiurlwidth")}.json`);
    patch?.(json);
    return { body: JSON.stringify(json) };
  }
  return null;
};

describe("wikidataIds", () => {
  it("collects external ids, image, sitelinks and members of a band", async () => {
    const { fetchImpl } = fakeFetch([wikidata]);
    const r = await wikidataIds(WIKIDATA_BAND, opts(fetchImpl));
    expect(r.errors).toEqual([]);
    expect(r).toMatchObject({
      wikidata: "Q1008489",
      musicbrainz: "87a417d3-f118-43e0-bece-3de1bd90fce0",
      deezer: "796042",
      apple: "362306254",
      spotify: "6NTzEgUmN1PIBIYEHhf1kS",
      youtubeChannel: "UCjJ-oj2aJTINILYLDv2MFEQ",
      soundcloud: "okean-elzy",
      discogs: "125748",
      commonsCategory: "Okean Elzy",
      website: "https://okeanelzy.com",
      image: "OkeanElzi25.jpg",
      sitelinks: { uk: "Океан Ельзи" },
    });
    expect(r.members.map((m) => m.name)).toEqual(["Святослав Вакарчук", "Глінін Денис Володимирович", "Дудко Денис Юрійович", "Мілош Єліч", "Владімір Опсеніца"]);
    expect(r.members[0]).toEqual({ qid: "Q2622781", name: "Святослав Вакарчук" });
    expect(r.memberOf).toEqual([]);
  });

  it("uses only the Wikipedia titles and ids present in Wikidata for a historical performer", async () => {
    const { fetchImpl } = fakeFetch([wikidata]);
    const r = await wikidataIds("Q4759389", opts(fetchImpl));
    expect(r.errors).toEqual([]);
    expect(r.musicbrainz).toBeUndefined();
    expect(r.discogs).toBeDefined();
    expect(r.sitelinks.uk).toBe("Бобир Андрій Матвійович");
    expect(r.sitelinks.en).toBe("Andriy Matviyevych Bobyr");
  });

  it("turns members into project candidates identified by Wikidata id", async () => {
    const { fetchImpl } = fakeFetch([wikidata]);
    const r = await wikidataIds(WIKIDATA_BAND, opts(fetchImpl));
    const projects = wikidataProjects(r);
    expect(projects).toHaveLength(5);
    expect(projects[0]).toEqual({
      id: "project-wd-Q2622781",
      name: "Святослав Вакарчук",
      role: "учасник",
      years: null,
      url: "https://www.wikidata.org/wiki/Q2622781",
      wikidataId: "Q2622781",
      sourceId: "wikidata",
    });
  });

  it("prefers preferred-rank values, skips deprecated ones and takes the first of several", async () => {
    const claim = (value: unknown, rank: string) => ({ mainsnak: { datavalue: { value } }, rank });
    const entity = await fixtureJson(`wikidata/${WIKIDATA_BAND}.json`);
    const e = entity.entities[WIKIDATA_BAND];
    e.claims.P2722 = [claim("111", "deprecated"), claim("222", "normal"), claim("333", "preferred")];
    e.claims.P1902 = [claim("OLDOLDOLDOLDOLDOLDOLD", "deprecated")];
    e.claims.P1953 = [claim("1", "normal"), claim("2", "normal")];
    e.claims.P527 = [{ mainsnak: { datavalue: { value: { id: "Q2622781" } } }, rank: "deprecated" }, { mainsnak: { datavalue: { value: { id: "Q4139748" } } }, rank: "normal" }];
    const { fetchImpl } = fakeFetch([(u) => (u.pathname.includes("Special:EntityData") ? { body: JSON.stringify(entity) } : null), wikidata]);
    const r = await wikidataIds(WIKIDATA_BAND, opts(fetchImpl));
    expect(r.deezer).toBe("333");
    expect(r.spotify).toBeUndefined();
    expect(r.discogs).toBe("1");
    expect(r.members.map((m) => m.qid)).toEqual(["Q4139748"]);
  });

  it("falls back from the uk to the en label and skips unlabelled items", async () => {
    const labels = await fixtureJson(`wikidata/labels-oel-members.json`);
    delete labels.entities.Q2622781.labels.uk; // en only: "Sviatoslav Vakarchuk"
    labels.entities.Q4139748.labels = {}; // no label at all
    const { fetchImpl } = fakeFetch([(u) => (u.searchParams.get("action") === "wbgetentities" ? { body: JSON.stringify(labels) } : null), wikidata]);
    const r = await wikidataIds(WIKIDATA_BAND, opts(fetchImpl));
    expect(r.members[0]).toEqual({ qid: "Q2622781", name: "Sviatoslav Vakarchuk" });
    expect(r.members.map((m) => m.qid)).not.toContain("Q4139748");
  });

  it("records a 404 as an error instead of throwing", async () => {
    const { fetchImpl } = fakeFetch([wikidata]);
    const r = await wikidataIds("Q99999999", opts(fetchImpl));
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0]!.source).toBe("wikidata");
    expect(r.members).toEqual([]);
    expect(r.musicbrainz).toBeUndefined();
  });

  it("records a network failure as an error", async () => {
    const fetchImpl = (async () => {
      throw new Error("offline");
    }) as typeof fetch;
    const r = await wikidataIds(WIKIDATA_BAND, { ...opts(fetchImpl) });
    expect(r.errors[0]!.source).toBe("wikidata");
  });
});

describe("wikipedia", () => {
  it("returns the Ukrainian article with the CC BY-SA license", async () => {
    const { fetchImpl } = fakeFetch([wikipedia]);
    const r = await wikipediaDocument("Океан Ельзи", "uk", opts(fetchImpl));
    expect(r.errors).toEqual([]);
    expect(r.document).toMatchObject({
      id: "wp-uk",
      kind: "WIKIPEDIA",
      title: "Океан Ельзи",
      lang: "uk",
      license: "CC BY-SA 4.0",
      url: "https://uk.wikipedia.org/wiki/%D0%9E%D0%BA%D0%B5%D0%B0%D0%BD_%D0%95%D0%BB%D1%8C%D0%B7%D0%B8",
    });
    expect(r.document!.text).toContain("український рок-гурт");
    expect(r.document!.text.length).toBeLessThanOrEqual(MAX_DOCUMENT_CHARS);
  });

  it("falls back to the English article when the Ukrainian one is missing", async () => {
    const { fetchImpl } = fakeFetch([wikipedia]);
    const r = await wikipediaDocuments({ uk: "Неіснуюча сторінка Наші xyz", en: "Andriy Matviyevych Bobyr" }, opts(fetchImpl));
    expect(r.documents.map((d) => d.id)).toEqual(["wp-en"]);
    expect(r.documents[0]!.lang).toBe("en");
    expect(r.documents[0]!.text).toContain("bandurist");
    expect(r.errors).toEqual([]); // the en fallback succeeded, so the uk "missing" is not an error
  });

  it("reports the uk error when no article is found at all", async () => {
    const { fetchImpl } = fakeFetch([wikipedia]);
    const r = await wikipediaDocuments({ uk: "Неіснуюча сторінка Наші xyz", en: "Неіснуюча en" }, opts(fetchImpl));
    expect(r.documents).toEqual([]);
    expect(r.errors.map((e) => e.source)).toEqual(["wikipedia-uk", "wikipedia-en"]);
  });

  it("does not ask for English when the Ukrainian article exists", async () => {
    const { fetchImpl, requests } = fakeFetch([wikipedia]);
    const r = await wikipediaDocuments({ uk: "Бобир Андрій Матвійович", en: "Andriy Matviyevych Bobyr" }, opts(fetchImpl));
    expect(r.documents.map((d) => d.id)).toEqual(["wp-uk"]);
    expect(requests.some((u) => u.includes("en.wikipedia.org"))).toBe(false);
  });

  it("caps the text at 30 000 characters", async () => {
    const body = JSON.stringify({ query: { pages: [{ pageid: 1, title: "Довга", extract: "а".repeat(80_000) }] } });
    const { fetchImpl } = fakeFetch([() => ({ body })]);
    const r = await wikipediaDocument("Довга", "uk", opts(fetchImpl));
    expect(r.document!.text.length).toBe(MAX_DOCUMENT_CHARS);
  });

  it("reports no document when there are no titles", async () => {
    const { fetchImpl, requests } = fakeFetch([wikipedia]);
    const r = await wikipediaDocuments({}, opts(fetchImpl));
    expect(r.documents).toEqual([]);
    expect(requests).toEqual([]);
  });
});

describe("musicbrainzData", () => {
  it("turns url relations into link candidates and ids", async () => {
    const { fetchImpl } = fakeFetch([musicbrainz]);
    const r = await musicbrainzData(MBID_BAND, opts(fetchImpl));
    expect(r.errors).toEqual([]);
    const byPlatform = Object.fromEntries(r.links.map((l) => [l.platform, l.url]));
    expect(byPlatform).toMatchObject({
      SPOTIFY: "https://open.spotify.com/artist/6NTzEgUmN1PIBIYEHhf1kS",
      BANDCAMP: "https://okeanelzy.bandcamp.com/",
      SOUNDCLOUD: "https://soundcloud.com/okean-elzy",
      INSTAGRAM: "https://www.instagram.com/okeanelzy_official/",
      FACEBOOK: "https://www.facebook.com/okeanelzyofficial",
      YOUTUBE: "https://www.youtube.com/user/okeanelzyofficial",
      WEBSITE: "http://www.okeanelzy.com/",
    });
    expect(r.links.every((l) => l.sourceId === "mb")).toBe(true);
    expect(new Set(r.links.map((l) => l.id)).size).toBe(r.links.length);
    expect(r.externalIds).toMatchObject({ musicbrainz: MBID_BAND, spotify: "6NTzEgUmN1PIBIYEHhf1kS", bandcamp: "okeanelzy", soundcloud: "okean-elzy", wikidata: "Q1008489" });
  });

  it("turns artist relations into de-duplicated project candidates", async () => {
    const { fetchImpl } = fakeFetch([musicbrainz]);
    const r = await musicbrainzData(MBID_BAND, opts(fetchImpl));
    const names = r.projects.map((p) => p.name);
    expect(names).toContain("Святослав Вакарчук");
    expect(names.filter((n) => n.startsWith("Милош"))).toHaveLength(1);
    const vakarchuk = r.projects.find((p) => p.name === "Святослав Вакарчук")!;
    expect(vakarchuk).toMatchObject({ years: "1994–", sourceId: "mb", wikidataId: null });
    expect(r.projects.find((p) => p.name === "Павло Гудімов")!.years).toBe("1994–2005");
  });

  it("turns release groups into works with years, albums first, at most 40", async () => {
    const { fetchImpl } = fakeFetch([musicbrainz]);
    const r = await musicbrainzData(MBID_BAND, opts(fetchImpl));
    expect(r.works).toHaveLength(40);
    expect(r.works.slice(0, 18).every((w) => w.type === "ALBUM")).toBe(true);
    expect(r.works.slice(18).every((w) => w.type === "SINGLE")).toBe(true);
    const years = r.works.slice(0, 18).map((w) => w.year ?? 9999);
    expect(years).toEqual([...years].sort((a, b) => a - b));
    const tviy = r.works.find((w) => w.title === "Tviй формат")!;
    expect(tviy).toMatchObject({ id: "work-mb-07172f10-41fe-3808-b064-f9d784d3322b", year: 2003, sourceId: "mb", url: "https://musicbrainz.org/release-group/07172f10-41fe-3808-b064-f9d784d3322b" });
  });

  it("sorts release groups oldest first with undated last, before the cap", async () => {
    const rg = (id: string, date: string | undefined) => ({ id, title: id, "primary-type": "Album", ...(date ? { "first-release-date": date } : {}) });
    const body = JSON.stringify({ "release-groups": [rg("c", "2010-05"), rg("u", undefined), rg("a", "1999"), rg("b", "2003-01-02")] });
    const { fetchImpl } = fakeFetch([(u) => (u.pathname === "/ws/2/release-group" && u.searchParams.get("type") === "album" ? { body } : null), musicbrainz]);
    const r = await musicbrainzData(MBID_BAND, opts(fetchImpl));
    expect(r.works.slice(0, 4).map((w) => w.title)).toEqual(["a", "b", "c", "u"]);
    expect(r.works[3]!.year).toBeNull();
  });

  it("renders years of an ended relation without an end date as 'YYYY–?'", async () => {
    const artist = await fixtureJson(`musicbrainz/artist.json`);
    artist.relations.push({ type: "member of band", "target-type": "artist", direction: "backward", begin: "1990", end: null, ended: true, artist: { id: "11111111-1111-1111-1111-111111111111", name: "Ex Member" } });
    const { fetchImpl } = fakeFetch([(u) => (u.pathname.startsWith("/ws/2/artist/") ? { body: JSON.stringify(artist) } : null), musicbrainz]);
    const r = await musicbrainzData(MBID_BAND, opts(fetchImpl));
    expect(r.projects.find((p) => p.name === "Ex Member")!.years).toBe("1990–?");
    expect(r.projects.find((p) => p.name === "Святослав Вакарчук")!.years).toBe("1994–");
  });

  it("makes no mb document when annotation and disambiguation are empty", async () => {
    const { fetchImpl } = fakeFetch([musicbrainz]);
    const r = await musicbrainzData(MBID_BAND, opts(fetchImpl));
    expect(r.documents).toEqual([]);
  });

  it("makes an mb document from annotation and disambiguation", async () => {
    const artist = await fixtureJson(`musicbrainz/artist.json`);
    artist.annotation = "Ukrainian rock band from Lviv.";
    artist.disambiguation = "Ukrainian band";
    const { fetchImpl } = fakeFetch([(u) => (u.pathname.startsWith("/ws/2/artist/") ? { body: JSON.stringify(artist) } : null), musicbrainz]);
    const r = await musicbrainzData(MBID_BAND, opts(fetchImpl));
    expect(r.documents).toHaveLength(1);
    expect(r.documents[0]).toMatchObject({ id: "mb", kind: "MUSICBRAINZ", url: `https://musicbrainz.org/artist/${MBID_BAND}` });
    expect(r.documents[0]!.text).toContain("Ukrainian rock band from Lviv.");
    expect(r.documents[0]!.text).toContain("Ukrainian band");
  });

  it("records an unknown MBID as an error without throwing", async () => {
    const { fetchImpl } = fakeFetch([]);
    const r = await musicbrainzData("00000000-0000-0000-0000-000000000000", opts(fetchImpl));
    expect(r.errors.length).toBeGreaterThanOrEqual(1);
    expect(r.errors.every((e) => e.source === "musicbrainz")).toBe(true);
    expect(r.links).toEqual([]);
    expect(r.works).toEqual([]);
  });

  it("keeps links when the release-group browse fails", async () => {
    const { fetchImpl } = fakeFetch([(u) => (u.pathname === "/ws/2/release-group" ? { status: 404, body: "{}" } : null), musicbrainz]);
    const r = await musicbrainzData(MBID_BAND, opts(fetchImpl));
    expect(r.links.length).toBeGreaterThan(0);
    expect(r.works).toEqual([]);
    expect(r.errors).toHaveLength(2);
  });
});

describe("commonsPhotos", () => {
  it("returns free images with author, license, thumbnails and no non-images", async () => {
    const { fetchImpl } = fakeFetch([commons()]);
    const r = await commonsPhotos("Okean Elzy", "OkeanElzi25.jpg", opts(fetchImpl));
    expect(r.errors).toEqual([]);
    expect(r.photos).toHaveLength(23); // 24 category files minus the PDF; P18 is already in the category
    expect(r.photos.every((p) => p.origin === "COMMONS" && p.sourceId === "commons")).toBe(true);
    expect(r.photos.some((p) => p.credit.sourceUrl.endsWith(".pdf"))).toBe(false);
    expect(r.photos[0]!.credit.sourceUrl).toContain("https://commons.wikimedia.org/wiki/File:OkeanElzi25.jpg"); // P18 first
    const p = r.photos.find((x) => x.credit.sourceUrl.endsWith("File:Okean-elzy-2008.jpg"))!;
    expect(p.credit.author).toBe("Alla Rechmedina (uploaded by Narking)");
    expect(p.credit.license).toBe("CC BY 3.0");
    expect(p.credit.licenseUrl).toBe("https://creativecommons.org/licenses/by/3.0");
    expect(p.storeAllowed).toBe(true);
    expect(p.url).toContain("upload.wikimedia.org");
    expect(p.thumbUrl).not.toBeNull();
    expect(new Set(r.photos.map((x) => x.id)).size).toBe(r.photos.length);
  });

  it("marks NonCommercial licenses as not storable", async () => {
    const patch = (json: any) => {
      for (const pg of json.query.pages) {
        if (pg.title === "File:Okean-elzy-2008.jpg") pg.imageinfo[0].extmetadata.LicenseShortName.value = "CC BY-NC 4.0";
      }
    };
    const { fetchImpl } = fakeFetch([commons(patch)]);
    const r = await commonsPhotos("Okean Elzy", null, opts(fetchImpl));
    const nc = r.photos.find((x) => x.credit.sourceUrl.endsWith("File:Okean-elzy-2008.jpg"))!;
    expect(nc.storeAllowed).toBe(false);
    expect(nc.credit.license).toBe("CC BY-NC 4.0");
    expect(r.photos.filter((x) => x.storeAllowed).length).toBe(22);
  });

  it("finds a lowercase-first-letter P18 through the normalized titles, without duplicating the category entry", async () => {
    const patch = (json: any) => {
      json.query.normalized = [{ from: "File:okeanElzi25.jpg", to: "File:OkeanElzi25.jpg" }];
    };
    const { fetchImpl } = fakeFetch([commons(patch)]);
    const r = await commonsPhotos("Okean Elzy", "okeanElzi25.jpg", opts(fetchImpl));
    expect(r.photos).toHaveLength(23);
    expect(r.photos[0]!.credit.sourceUrl).toContain("OkeanElzi25.jpg");
    expect(r.photos[0]!.thumbUrl).not.toBeNull();
  });

  it("handles P18 without a category", async () => {
    const { fetchImpl, requests } = fakeFetch([commons()]);
    const r = await commonsPhotos(null, "OkeanElzi25.jpg", opts(fetchImpl));
    expect(requests.some((u) => u.includes("categorymembers"))).toBe(false);
    expect(r.photos.length).toBeGreaterThanOrEqual(1);
    expect(r.photos[0]!.credit.sourceUrl).toContain("OkeanElzi25.jpg");
  });

  it("returns nothing and no requests without category and P18", async () => {
    const { fetchImpl, requests } = fakeFetch([commons()]);
    const r = await commonsPhotos(null, null, opts(fetchImpl));
    expect(r).toEqual({ photos: [], errors: [] });
    expect(requests).toEqual([]);
  });

  it("records an error when Commons fails", async () => {
    const fetchImpl = (async () => new Response("boom", { status: 500 })) as typeof fetch;
    const r = await commonsPhotos("Okean Elzy", null, opts(fetchImpl));
    expect(r.photos).toEqual([]);
    expect(r.errors[0]!.source).toBe("commons");
  });
});
