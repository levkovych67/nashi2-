package com.nashi.seo;

import static org.assertj.core.api.Assertions.assertThat;

import com.nashi.artist.Artist;
import com.nashi.artist.ArtistRepository;
import com.nashi.artist.ArtistStatus;
import com.nashi.artist.MusicianKind;
import com.nashi.artist.Origin;
import com.nashi.artist.OriginBasis;
import com.nashi.artist.PinPrecision;
import com.nashi.geo.Region;
import com.nashi.support.MongoIT;
import java.time.Instant;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.mongodb.core.geo.GeoJsonPoint;
import org.springframework.test.web.servlet.client.RestTestClient;

class SeoHeadControllerIT extends MongoIT {

    private static final String PATH_HEADER = "X-Seo-Path";

    @Autowired
    private RestTestClient http;

    @Autowired
    private ArtistRepository artists;

    @BeforeEach
    void seed() {
        artists.deleteAll();
        save("band-a", "Бенд А", ArtistStatus.PUBLISHED);
        save("hidden", "Прихований", ArtistStatus.HIDDEN);
    }

    @AfterEach
    void clear() {
        artists.deleteAll();
    }

    private void save(String slug, String name, ArtistStatus status) {
        artists.save(Artist.builder().slug(slug).name(name).kind(MusicianKind.BAND).status(status)
                .summary("Опис").likesCount(1).publishedAt(Instant.parse("2026-01-01T00:00:00Z"))
                .origin(new Origin("Q1", "Місто", Region.LVIV, OriginBasis.FORMATION, PinPrecision.CITY,
                        new GeoJsonPoint(24, 49)))
                .pin(new GeoJsonPoint(24.1, 49.1))
                .build());
    }

    private String fragmentFor(String seoPath) {
        RestTestClient.RequestHeadersSpec<?> request = http.get().uri("/internal/seo/head");
        if (seoPath != null) {
            request = request.header(PATH_HEADER, seoPath);
        }
        byte[] body = request.exchange()
                .expectStatus().isOk()
                .expectHeader().valueEquals("Content-Type", "text/html;charset=UTF-8")
                .expectBody().returnResult().getResponseBody();
        return new String(body, java.nio.charset.StandardCharsets.UTF_8);
    }

    @Test
    void publishedMusicianGetsItsOwnHead() {
        String fragment = fragmentFor("/m/band-a");

        assertThat(fragment)
                .contains("<title data-seo>Бенд А — Наші</title>")
                .contains("http://localhost:5173/m/band-a")
                .doesNotContain("noindex");
    }

    @Test
    void hiddenMusicianLooksLikeAMissingOne() {
        String fragment = fragmentFor("/m/hidden");

        assertThat(fragment)
                .contains("noindex")
                .contains("Сторінку не знайдено — Наші")
                .doesNotContain("Прихований");
    }

    @Test
    void missingHeaderGivesTheNotFoundHead() {
        assertThat(fragmentFor(null)).contains("<title data-seo>Сторінку не знайдено — Наші</title>");
    }

    @Test
    void endpointIsNotDescribedByApiDocs() {
        http.get().uri("/v3/api-docs").exchange()
                .expectStatus().isOk()
                .expectBody(String.class)
                .value(json -> assertThat(json).doesNotContain("/internal/seo/head"));
    }
}
