package com.nashi.musician;

import com.nashi.artist.Artist;
import com.nashi.artist.ArtistRepository;
import com.nashi.artist.ArtistStatus;
import com.nashi.artist.Discipline;
import com.nashi.artist.Gender;
import com.nashi.artist.AudioClip;
import com.nashi.artist.AudioSource;
import com.nashi.artist.ImageAsset;
import com.nashi.artist.ImageCredit;
import com.nashi.artist.Link;
import com.nashi.artist.LinkPlatform;
import com.nashi.artist.MusicianKind;
import com.nashi.artist.Origin;
import com.nashi.artist.OriginBasis;
import com.nashi.artist.PinPrecision;
import com.nashi.enrichment.*;
import com.nashi.geo.Region;
import com.nashi.support.MongoIT;
import com.nashi.support.OpenApiContract;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.data.mongodb.core.geo.GeoJsonPoint;
import org.springframework.test.web.servlet.client.RestTestClient;

import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class MusicianControllerIT extends MongoIT {

    @Autowired
    private RestTestClient http;

    @Autowired
    private ArtistRepository artists;

    @BeforeEach
    void seed() {
        artists.deleteAll();
        // NAME order: Без піна, Бенд А, Кам’янець-бенд, Київський гурт
        save("band-a", "Бенд А", Region.LVIV, ArtistStatus.PUBLISHED, true, 5, "2026-01-01T00:00:00Z");
        save("kamianets", "Кам’янець-бенд", Region.LVIV, ArtistStatus.PUBLISHED, true, 50, "2026-03-01T00:00:00Z");
        save("kyiv-one", "Київський гурт", Region.KYIV_CITY, ArtistStatus.PUBLISHED, true, 20, "2026-02-01T00:00:00Z");
        save("hidden", "Прихований", Region.LVIV, ArtistStatus.HIDDEN, true, 99, "2026-04-01T00:00:00Z");
        save("no-pin", "Без піна", Region.ODESA, ArtistStatus.PUBLISHED, false, 1, "2025-12-01T00:00:00Z");
    }

    @AfterEach
    void clear() {
        artists.deleteAll();
    }

    private void save(String slug, String name, Region region, ArtistStatus status, boolean pin, long likes,
                      String publishedAt) {
        artists.save(Artist.builder().slug(slug).name(name).kind(MusicianKind.BAND).status(status)
                .summary("Опис").likesCount(likes).publishedAt(Instant.parse(publishedAt))
                .origin(new Origin("Q1", "Місто", region, OriginBasis.FORMATION, PinPrecision.CITY,
                        new GeoJsonPoint(24, 49)))
                .pin(pin ? new GeoJsonPoint(24.1, 49.1) : null)
                .links(List.of(new Link(LinkPlatform.INSTAGRAM, "https://i"), new Link(LinkPlatform.SPOTIFY, "https://s")))
                .audio(List.of(new AudioClip("c1", AudioSource.UPLOAD, null, "k", "https://play", "T", 10, "a", null)))
                .build());
    }

    private RestTestClient.ResponseSpec get(String uri) {
        return http.get().uri("/api/v2/musicians" + uri).exchange();
    }

    private void expect400(String uri, String field) {
        get(uri).expectStatus().isBadRequest()
                .expectHeader().contentType(MediaType.APPLICATION_PROBLEM_JSON)
                .expectBody()
                .jsonPath("$.code").isEqualTo("VALIDATION_FAILED")
                .jsonPath("$.errors[0].field").isEqualTo(field);
    }

    @Test
    void listsOnlyPublished() {
        get("").expectStatus().isOk().expectBody()
                .jsonPath("$.totalItems").isEqualTo(4)
                .jsonPath("$.items.length()").isEqualTo(4)
                .jsonPath("$.page").isEqualTo(0)
                .jsonPath("$.size").isEqualTo(20)
                .jsonPath("$.totalPages").isEqualTo(1)
                .jsonPath("$.items[0].thumbUrl").doesNotExist()
                .jsonPath("$.items[0].hasAudio").isEqualTo(true);
    }

    @Test
    void artistWithoutOriginIsListedWithNullPlaceAndRegion() {
        artists.save(Artist.builder().slug("abroad").name("Аброд").kind(MusicianKind.PERSON)
                .status(ArtistStatus.PUBLISHED).summary("Опис").publishedAt(Instant.parse("2026-05-01T00:00:00Z"))
                .build());

        get("?q=аброд").expectStatus().isOk().expectBody()
                .jsonPath("$.totalItems").isEqualTo(1)
                .jsonPath("$.items[0].slug").isEqualTo("abroad")
                .jsonPath("$.items[0].placeName").value(v -> assertThat(v).isNull())
                .jsonPath("$.items[0].region").value(v -> assertThat(v).isNull());
    }

    @Test
    void filtersByRepeatedRegion() {
        get("?region=LVIV&region=KYIV_CITY").expectStatus().isOk().expectBody()
                .jsonPath("$.totalItems").isEqualTo(3);
    }

    @Test
    void filtersByAnyOfTheRepeatedDisciplinesWherePhaseOneArtistsAreMusic() {
        artists.save(Artist.builder().slug("painter").name("Художниця").kind(MusicianKind.PERSON)
                .disciplines(List.of(Discipline.PAINTING, Discipline.LITERATURE)).gender(Gender.FEMALE)
                .status(ArtistStatus.PUBLISHED).summary("Опис").publishedAt(Instant.parse("2026-06-01T00:00:00Z"))
                .build());
        artists.save(Artist.builder().slug("actor").name("Актор").kind(MusicianKind.PERSON)
                .disciplines(List.of(Discipline.ACTING)).status(ArtistStatus.PUBLISHED).summary("Опис").build());

        get("?discipline=LITERATURE").expectStatus().isOk().expectBody()
                .jsonPath("$.totalItems").isEqualTo(1)
                .jsonPath("$.items[0].slug").isEqualTo("painter")
                .jsonPath("$.items[0].disciplines.length()").isEqualTo(2)
                .jsonPath("$.items[0].disciplines[0]").isEqualTo("PAINTING");
        get("?discipline=ACTING&discipline=PAINTING").expectStatus().isOk().expectBody()
                .jsonPath("$.totalItems").isEqualTo(2);
        get("?discipline=MUSIC").expectStatus().isOk().expectBody()
                .jsonPath("$.totalItems").isEqualTo(4)
                .jsonPath("$.items[0].disciplines[0]").isEqualTo("MUSIC");
        get("?discipline=MUSIC&region=KYIV_CITY").expectStatus().isOk().expectBody()
                .jsonPath("$.totalItems").isEqualTo(1);
        get("/painter").expectStatus().isOk().expectBody()
                .jsonPath("$.disciplines[1]").isEqualTo("LITERATURE")
                .jsonPath("$.gender").isEqualTo("FEMALE");
        get("/kamianets").expectStatus().isOk().expectBody()
                .jsonPath("$.disciplines[0]").isEqualTo("MUSIC")
                .jsonPath("$.gender").value(v -> assertThat(v).isNull());
    }

    @Test
    void unknownDisciplineIs400() {
        expect400("?discipline=JUGGLING", "discipline");
    }

    @Test
    void searchIgnoresCaseApostropheStress() {
        get("?q=КАМЯНЕЦЬ").expectStatus().isOk().expectBody()
                .jsonPath("$.totalItems").isEqualTo(1)
                .jsonPath("$.items[0].slug").isEqualTo("kamianets");
    }

    @Test
    void searchMatchesEveryWordOfTheQueryInAnyOrder() {
        save("taras", "Тарас Шевченко", Region.KYIV_CITY, ArtistStatus.PUBLISHED, true, 0, "2026-01-01T00:00:00Z");
        save("andrii", "Андрій Шевченко", Region.KYIV_CITY, ArtistStatus.PUBLISHED, true, 0, "2026-01-01T00:00:00Z");
        get("?q=шевченко тарас").expectStatus().isOk().expectBody()
                .jsonPath("$.totalItems").isEqualTo(1)
                .jsonPath("$.items[0].slug").isEqualTo("taras");
        get("?q=Шевч Т").expectBody()
                .jsonPath("$.totalItems").isEqualTo(1)
                .jsonPath("$.items[0].slug").isEqualTo("taras");
        // a word that is in no name: nothing, however well the other word matches
        get("?q=шевченко бенд").expectBody().jsonPath("$.totalItems").isEqualTo(0);
        // the hyphen stays in the name; both of its halves are found as words
        get("?q=бенд камянець").expectBody()
                .jsonPath("$.totalItems").isEqualTo(1)
                .jsonPath("$.items[0].slug").isEqualTo("kamianets");
    }

    @Test
    void relevancePutsNameStartThenWordStartsThenTheRestAndTheMoreLikedFirst() {
        save("olesia", "Олеся Бондар", Region.LVIV, ArtistStatus.PUBLISHED, true, 100, "2026-01-01T00:00:00Z");
        save("lesia-u", "Леся Українка", Region.LVIV, ArtistStatus.PUBLISHED, true, 0, "2026-01-01T00:00:00Z");
        save("lesia-d", "Леся Дичко", Region.LVIV, ArtistStatus.PUBLISHED, true, 0, "2026-01-01T00:00:00Z");
        save("maria-lesia", "Марія Леся", Region.LVIV, ArtistStatus.PUBLISHED, true, 3, "2026-01-01T00:00:00Z");
        save("anna-lesia", "Анна-Леся Коваль", Region.LVIV, ArtistStatus.PUBLISHED, true, 7, "2026-01-01T00:00:00Z");
        get("?q=леся&sort=RELEVANCE").expectStatus().isOk().expectBody()
                .jsonPath("$.totalItems").isEqualTo(5)
                // the name starts with the query: by name while nobody is liked more
                .jsonPath("$.items[0].slug").isEqualTo("lesia-d")
                .jsonPath("$.items[1].slug").isEqualTo("lesia-u")
                // a word of the name starts with it (after a hyphen, after a space): the more liked first
                .jsonPath("$.items[2].slug").isEqualTo("anna-lesia")
                .jsonPath("$.items[3].slug").isEqualTo("maria-lesia")
                // only inside a word: last, whatever its likes
                .jsonPath("$.items[4].slug").isEqualTo("olesia");
        // the same words the other way round: every word starts a word, so both are rank 1; the whole query starts
        // the first name only
        get("?q=леся у&sort=RELEVANCE").expectBody()
                .jsonPath("$.totalItems").isEqualTo(1)
                .jsonPath("$.items[0].slug").isEqualTo("lesia-u");
        get("?q=леся&sort=RELEVANCE&size=2&page=1").expectBody()
                .jsonPath("$.totalPages").isEqualTo(3)
                .jsonPath("$.items.length()").isEqualTo(2)
                .jsonPath("$.items[0].slug").isEqualTo("anna-lesia")
                .jsonPath("$.items[1].slug").isEqualTo("maria-lesia");
    }

    @Test
    void relevanceWithoutQueryIsTheNameOrder() {
        get("?sort=RELEVANCE").expectStatus().isOk().expectBody()
                .jsonPath("$.items[0].slug").isEqualTo("no-pin")
                .jsonPath("$.items[3].slug").isEqualTo("kyiv-one");
    }

    @Test
    void searchTakesRegexCharactersAsText() {
        save("dot", "A.B (гурт)", Region.LVIV, ArtistStatus.PUBLISHED, true, 0, "2026-01-01T00:00:00Z");
        get("?q=a.b (&sort=RELEVANCE").expectStatus().isOk().expectBody()
                .jsonPath("$.totalItems").isEqualTo(1)
                .jsonPath("$.items[0].slug").isEqualTo("dot");
        get("?q=.*&sort=RELEVANCE").expectStatus().isOk().expectBody().jsonPath("$.totalItems").isEqualTo(0);
    }

    @Test
    void sortsByLikesDesc() {
        get("?sort=LIKES").expectStatus().isOk().expectBody()
                .jsonPath("$.items[0].slug").isEqualTo("kamianets")
                .jsonPath("$.items[1].slug").isEqualTo("kyiv-one")
                .jsonPath("$.items[3].slug").isEqualTo("no-pin");
    }

    @Test
    void sortsByNameAndRecentAndPages() {
        get("").expectBody().jsonPath("$.items[0].slug").isEqualTo("no-pin")
                .jsonPath("$.items[3].slug").isEqualTo("kyiv-one");
        get("?sort=RECENT").expectBody().jsonPath("$.items[0].slug").isEqualTo("kamianets")
                .jsonPath("$.items[3].slug").isEqualTo("no-pin");
        get("?size=3&page=1").expectBody().jsonPath("$.items.length()").isEqualTo(1)
                .jsonPath("$.totalPages").isEqualTo(2);
    }

    @Test
    void listItemsCarryPublishedAtInIsoUtc() {
        get("?sort=RECENT").expectBody()
                .jsonPath("$.items[0].slug").isEqualTo("kamianets")
                .jsonPath("$.items[0].publishedAt").isEqualTo("2026-03-01T00:00:00Z")
                .jsonPath("$.items[1].publishedAt").isEqualTo("2026-02-01T00:00:00Z");
    }

    @Test
    void recentFallsBackToCreatedAtWhenNotPublishedAt() {
        // createdAt comes from auditing (now), so the artist without publishedAt is the newest
        artists.save(Artist.builder().slug("legacy").name("Старий запис").kind(MusicianKind.PERSON)
                .status(ArtistStatus.PUBLISHED).summary("Опис").build());

        get("?sort=RECENT").expectBody()
                .jsonPath("$.items[0].slug").isEqualTo("legacy")
                .jsonPath("$.items[0].publishedAt").value(v -> assertThat(v).isNotNull())
                .jsonPath("$.items[1].slug").isEqualTo("kamianets")
                .jsonPath("$.items[4].slug").isEqualTo("no-pin");
        get("?sort=RECENT&size=2&page=1").expectBody()
                .jsonPath("$.items[0].slug").isEqualTo("kyiv-one");
    }

    @Test
    void sizeAbove100Is400() {
        expect400("?size=101", "size");
    }

    @Test
    void sizeZeroIs400() {
        expect400("?size=0", "size");
    }

    @Test
    void negativePageIs400() {
        expect400("?page=-1", "page");
    }

    @Test
    void shortQueryIs400() {
        expect400("?q=к", "q");
        expect400("?q=к’", "q");
    }

    @Test
    void unknownRegionIs400() {
        expect400("?region=ATLANTIS", "region");
    }

    @Test
    void unknownSortIs400() {
        expect400("?sort=RANDOM", "sort");
    }

    @Test
    void detailsBySlug() {
        get("/kamianets").expectStatus().isOk().expectBody()
                .jsonPath("$.origin.region").isEqualTo("LVIV")
                .jsonPath("$.origin.regionName").isEqualTo("Львівська область")
                .jsonPath("$.origin.lat").isEqualTo(49.1)
                .jsonPath("$.links[0].group").isEqualTo("MUSIC")
                .jsonPath("$.links[0].platform").isEqualTo("SPOTIFY")
                .jsonPath("$.textSource").value(v -> assertThat(v).isNull())
                .jsonPath("$.materials.clips[0].url").doesNotExist()
                .jsonPath("$.hasAudio").isEqualTo(true);
    }

    @Test
    void hiddenIs404Problem() {
        get("/hidden").expectStatus().isNotFound()
                .expectHeader().contentType(MediaType.APPLICATION_PROBLEM_JSON)
                .expectBody().jsonPath("$.code").isEqualTo("NOT_FOUND");
        get("/missing").expectStatus().isNotFound();
    }

    @Test
    void musicianWithoutPinHasPage() {
        get("/no-pin").expectStatus().isOk().expectBody()
                .jsonPath("$.origin").value(v -> assertThat(v).isNull());
    }

    @Test
    void responsesMatchTheContractIncludingNullSummaryAndCredit() {
        // A Wikipedia article without an intro and a Commons file without author/license metadata (contract 2.6)
        artists.save(Artist.builder().slug("no-intro").name("Без вступу").kind(MusicianKind.PERSON)
                .status(ArtistStatus.PUBLISHED).summary(null).publishedAt(Instant.parse("2026-06-01T00:00:00Z"))
                .origin(new Origin("Q1", "Місто", Region.LVIV, OriginBasis.BIRTH, PinPrecision.SETTLEMENT,
                        new GeoJsonPoint(24, 49)))
                .pin(new GeoJsonPoint(24.1, 49.1))
                .images(List.of(
                        new ImageAsset(null, "https://upload.wikimedia.org/a.jpg", null,
                                "https://upload.wikimedia.org/400px-a.jpg", "Без вступу",
                                new ImageCredit(null, null, null, "https://commons.wikimedia.org/wiki/File:A.jpg")),
                        new ImageAsset(null, "https://img/full.jpg", null, "https://img/thumb.jpg", "Фото", null)))
                .build());

        OpenApiContract.assertResponse("getMusician", get("/no-intro").returnResult(byte[].class));
        OpenApiContract.assertResponse("getMusician", get("/kamianets").returnResult(byte[].class));
        OpenApiContract.assertResponse("getMusician", get("/no-pin").returnResult(byte[].class));
        OpenApiContract.assertResponse("listMusicians", get("").returnResult(byte[].class));
        OpenApiContract.assertResponse("listMusicians", get("?q=без&sort=LIKES").returnResult(byte[].class));
        OpenApiContract.assertResponse("getMusician", get("/hidden").returnResult(byte[].class));
        OpenApiContract.assertResponse("listMusicians", get("?size=101").returnResult(byte[].class));
    }

    @Test
    void detailsIncludeEnrichmentStoredInMongo() {
        Artist a = artists.findAll().stream().filter(x -> "kamianets".equals(x.getSlug())).findFirst().orElseThrow();
        a.setEnrichment(new ArtistEnrichment("hash", "claude-opus-5-5",
                new Biography(List.of("Абзац"), List.of(new BiographySource("Джерело", "https://example.com/s")),
                        "CC BY-SA 4.0", "claude-opus-5-5", Instant.parse("2026-11-28T00:00:00Z")),
                List.of(), List.of(), List.of(),
                List.of(new MusicEmbed(MusicProvider.SPOTIFY, MusicEmbedKind.ALBUM, "4iV5W9uYEdYUVa79Axb7Rh", "Альбом",
                        "https://open.spotify.com/album/4iV5W9uYEdYUVa79Axb7Rh")),
                List.of(new Project("Проєкт", "вокал", "2000-2005", null, null)),
                List.of(new Product("Платівка", ProductKind.RELEASE, 2020, "https://example.com/p")),
                List.of(), Instant.parse("2026-11-28T00:00:00Z")));
        artists.save(a);

        get("/kamianets").expectStatus().isOk().expectBody()
                .jsonPath("$.biography.paragraphs[0]").isEqualTo("Абзац")
                .jsonPath("$.biography.sources[0].url").isEqualTo("https://example.com/s")
                .jsonPath("$.projects[0].name").isEqualTo("Проєкт")
                .jsonPath("$.products[0].kind").isEqualTo("RELEASE")
                .jsonPath("$.materials.music[0].provider").isEqualTo("SPOTIFY");
        OpenApiContract.assertResponse("getMusician", get("/kamianets").returnResult(byte[].class));
    }
}
