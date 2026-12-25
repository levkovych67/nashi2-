package com.nashi.seo;

import static org.assertj.core.api.Assertions.assertThat;

import com.nashi.artist.Artist;
import com.nashi.artist.ArtistRepository;
import com.nashi.artist.ArtistStatus;
import com.nashi.artist.MusicianKind;
import com.nashi.support.MongoIT;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.test.web.servlet.client.EntityExchangeResult;
import org.springframework.test.web.servlet.client.RestTestClient;

class SitemapControllerIT extends MongoIT {

    private static final String SITEMAP = "/sitemap.xml";

    @Autowired
    private RestTestClient http;

    @Autowired
    private ArtistRepository artists;

    @Autowired
    private MongoTemplate mongo;

    @BeforeEach
    void seed() {
        artists.deleteAll();
        save("band-a", ArtistStatus.PUBLISHED);
        save("band-b", ArtistStatus.PUBLISHED);
        save("band-c", ArtistStatus.PUBLISHED);
        save("hidden", ArtistStatus.HIDDEN);
        setUpdatedAt("band-a", Instant.parse("2026-11-28T11:55:56Z"));
        mongo.updateFirst(Query.query(Criteria.where("slug").is("band-b")), new Update().unset("updatedAt"),
                Artist.class);
    }

    @AfterEach
    void clear() {
        artists.deleteAll();
    }

    private void save(String slug, ArtistStatus status) {
        artists.save(Artist.builder().slug(slug).name(slug).kind(MusicianKind.BAND).status(status).build());
    }

    private void setUpdatedAt(String slug, Instant updatedAt) {
        mongo.updateFirst(Query.query(Criteria.where("slug").is(slug)), new Update().set("updatedAt", updatedAt),
                Artist.class);
    }

    private EntityExchangeResult<byte[]> fetch(String accept, String ifNoneMatch) {
        RestTestClient.RequestHeadersSpec<?> request = http.get().uri(SITEMAP);
        if (accept != null) {
            request = request.header("Accept", accept);
        }
        if (ifNoneMatch != null) {
            request = request.header("If-None-Match", ifNoneMatch);
        }
        return request.exchange().expectBody().returnResult();
    }

    private static String body(EntityExchangeResult<byte[]> result) {
        return new String(result.getResponseBody(), StandardCharsets.UTF_8);
    }

    private String etag() {
        return fetch(null, null).getResponseHeaders().getETag();
    }

    @Test
    void listsHomeAboutAndEveryPublishedMusicianInSlugOrder() {
        EntityExchangeResult<byte[]> result = fetch(null, null);
        String xml = body(result);

        assertThat(result.getStatus().value()).isEqualTo(200);
        assertThat(result.getResponseHeaders().getContentType().toString()).startsWith("application/xml");
        assertThat(xml).startsWith("<?xml version=\"1.0\" encoding=\"UTF-8\"?>")
                .contains("<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">");
        Matcher loc = Pattern.compile("<loc>([^<]*)</loc>").matcher(xml);
        List<String> locs = new ArrayList<>();
        while (loc.find()) {
            locs.add(loc.group(1));
        }
        assertThat(locs).containsExactly("http://localhost:5173/", "http://localhost:5173/about",
                "http://localhost:5173/m/band-a", "http://localhost:5173/m/band-b", "http://localhost:5173/m/band-c");
        assertThat(xml).doesNotContain("hidden");
    }

    @Test
    void lastmodIsTheUtcDateAndAbsentWithoutUpdatedAt() {
        String xml = body(fetch(null, null));

        assertThat(xml).contains("<url><loc>http://localhost:5173/m/band-a</loc><lastmod>2026-11-28</lastmod></url>")
                .contains("<url><loc>http://localhost:5173/m/band-b</loc></url>");
        // band-a (set above) and band-c (set by auditing); band-b has none
        assertThat(Pattern.compile("<lastmod>").matcher(xml).results().count()).isEqualTo(2L);
    }

    @Test
    void matchingIfNoneMatchGivesNotModifiedWithoutBody() {
        String etag = etag();

        EntityExchangeResult<byte[]> result = fetch(null, etag);

        assertThat(result.getStatus().value()).isEqualTo(304);
        assertThat(result.getResponseBody()).isNullOrEmpty();
    }

    @Test
    void publishingAnotherMusicianChangesTheEtag() {
        String before = etag();

        save("band-d", ArtistStatus.PUBLISHED);

        assertThat(etag()).isNotEqualTo(before);
    }

    @Test
    void changingUpdatedAtChangesTheEtag() {
        String before = etag();

        setUpdatedAt("band-c", Instant.parse("2026-12-01T00:00:00Z"));

        assertThat(etag()).isNotEqualTo(before);
    }

    @Test
    void answersWithXmlEvenWhenTheClientAsksForHtml() {
        EntityExchangeResult<byte[]> result = fetch("text/html", null);

        assertThat(result.getStatus().value()).isEqualTo(200);
        assertThat(result.getResponseHeaders().getContentType().toString()).startsWith("application/xml");
    }

    @Test
    void endpointIsNotDescribedByApiDocs() {
        http.get().uri("/v3/api-docs").exchange()
                .expectStatus().isOk()
                .expectBody(String.class)
                .value(json -> assertThat(json).doesNotContain("/sitemap.xml"));
    }
}
