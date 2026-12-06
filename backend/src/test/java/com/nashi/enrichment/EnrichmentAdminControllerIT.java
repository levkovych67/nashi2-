package com.nashi.enrichment;

import com.nashi.artist.Artist;
import com.nashi.artist.ArtistRepository;
import com.nashi.artist.ArtistSource;
import com.nashi.artist.ArtistStatus;
import com.nashi.artist.AudioClip;
import com.nashi.artist.AudioSource;
import com.nashi.artist.ImageAsset;
import com.nashi.artist.ImageCredit;
import com.nashi.artist.LifeDates;
import com.nashi.artist.Link;
import com.nashi.artist.LinkPlatform;
import com.nashi.artist.MusicianKind;
import com.nashi.artist.Origin;
import com.nashi.artist.OriginBasis;
import com.nashi.artist.PinPrecision;
import com.nashi.artist.Work;
import com.nashi.artist.WorkType;
import com.nashi.enrichment.EnrichmentInput.ImageInput;
import com.nashi.geo.Region;
import com.nashi.support.MongoIT;
import com.nashi.support.OpenApiContract;
import org.bson.types.ObjectId;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.geo.GeoJsonPoint;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.client.EntityExchangeResult;
import org.springframework.test.web.servlet.client.RestTestClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.io.ByteArrayInputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

/**
 * The admin API with a token configured (D-74). {@link EnrichmentAdminDisabledIT} covers the API without one.
 * {@code MongoTemplate} is a spy so a test can change the artist between the service's read and its write.
 */
@TestPropertySource(properties = "nashi.admin.api-token=" + EnrichmentAdminControllerIT.TOKEN)
class EnrichmentAdminControllerIT extends MongoIT {

    static final String TOKEN = "it-admin-token-0123456789abcdef-0123456789";
    private static final String BASE = "/api/v2/admin/enrichment/artists";
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final String HASH = "0123456789abcdef".repeat(4);

    @LocalServerPort
    private int port;
    private RestTestClient http;
    @Autowired
    private ArtistRepository artists;
    @MockitoSpyBean
    private MongoTemplate mongo;

    @BeforeEach
    void setUp() {
        // The JDK client never answers a 401 by itself (Apache HC5 knows the Bearer scheme)
        http = RestTestClient.bindToServer(new JdkClientHttpRequestFactory())
                .baseUrl("http://localhost:" + port).build();
        artists.deleteAll();
    }

    @AfterEach
    void clear() {
        artists.deleteAll();
    }

    // -- fixtures -----------------------------------------------------------------------------------------------

    private static final ImageAsset WIKI_PHOTO = new ImageAsset(null, "https://upload.wikimedia.org/wiki.jpg", null,
            "https://upload.wikimedia.org/400px-wiki.jpg", "Портрет",
            new ImageCredit("Автор", "CC BY-SA 4.0", null, "https://commons.wikimedia.org/wiki/File:Wiki.jpg"));
    private static final AudioClip CLIP = new AudioClip("c1", AudioSource.UPLOAD, null, "k", "https://play", "Пісня",
            10, "Автор", null);

    /** {@code wikidataId} is unique among artists. */
    private static final AtomicInteger WIKIDATA_SEQ = new AtomicInteger(9000);

    private Artist save(String slug, ArtistStatus status) {
        return artists.save(Artist.builder().id(new ObjectId().toHexString()).slug(slug).name("Гурт " + slug)
                .kind(MusicianKind.BAND).status(status).source(ArtistSource.WIKIPEDIA)
                .wikidataId("Q9" + WIKIDATA_SEQ.incrementAndGet())
                .wikiTitle("Гурт (" + slug + ")").summary("Опис з Вікіпедії")
                .dates(new LifeDates(null, null, "2001", null))
                .origin(new Origin("Q36036", "Львів", Region.LVIV, OriginBasis.FORMATION, PinPrecision.CITY,
                        new GeoJsonPoint(24.03, 49.84)))
                .pin(new GeoJsonPoint(24.01, 49.83))
                .images(List.of(WIKI_PHOTO))
                .works(List.of(new Work("Вікі-альбом", 2003, WorkType.ALBUM, null)))
                .links(List.of(new Link(LinkPlatform.WEBSITE, "https://hurt.example")))
                .youtubeChannelUrl("https://www.youtube.com/channel/UCabc")
                .audio(List.of(CLIP)).likesCount(5)
                .publishedAt(Instant.parse("2026-01-01T00:00:00Z"))
                .build());
    }

    private static EnrichmentInput input() {
        return EnrichmentValidatorTest.valid().contentHash(HASH).build();
    }

    // -- requests -----------------------------------------------------------------------------------------------

    private EntityExchangeResult<byte[]> list(String query, String authorization) {
        RestTestClient.RequestHeadersSpec<?> spec = http.get().uri(BASE + query);
        if (authorization != null) {
            spec = spec.header("Authorization", authorization);
        }
        return spec.exchange().returnResult(byte[].class);
    }

    private EntityExchangeResult<byte[]> list(String query) {
        return list(query, "Bearer " + TOKEN);
    }

    private EntityExchangeResult<byte[]> put(String id, String body, String authorization) {
        RestTestClient.RequestBodySpec spec = http.put().uri(BASE + "/" + id).contentType(MediaType.APPLICATION_JSON);
        if (authorization != null) {
            spec = spec.header("Authorization", authorization);
        }
        return spec.body(body).exchange().returnResult(byte[].class);
    }

    private EntityExchangeResult<byte[]> put(String id, EnrichmentInput input) {
        return put(id, JSON.writeValueAsString(input), "Bearer " + TOKEN);
    }

    private EntityExchangeResult<byte[]> delete(String id, String authorization) {
        RestTestClient.RequestHeadersSpec<?> spec = http.delete().uri(BASE + "/" + id);
        if (authorization != null) {
            spec = spec.header("Authorization", authorization);
        }
        return spec.exchange().returnResult(byte[].class);
    }

    private EntityExchangeResult<byte[]> publicDetails(String slug) {
        return http.get().uri("/api/v2/musicians/" + slug).exchange().returnResult(byte[].class);
    }

    private static JsonNode body(EntityExchangeResult<byte[]> result) {
        return JSON.readTree(result.getResponseBody());
    }

    private static void assertProblem(EntityExchangeResult<byte[]> result, HttpStatus status, String code) {
        assertThat(result.getStatus()).isEqualTo(status);
        assertThat(result.getResponseHeaders().getContentType()).isEqualTo(MediaType.APPLICATION_PROBLEM_JSON);
        assertThat(body(result).get("code").asString()).isEqualTo(code);
    }

    // -- authorization ------------------------------------------------------------------------------------------

    @Test
    void missingOrWrongTokenIs401OnEveryOperation() {
        String id = save("hurt", ArtistStatus.PUBLISHED).getId();
        String valid = JSON.writeValueAsString(input());
        for (String authorization : new String[] {null, "Bearer wrong-token-0123456789abcdef-0123456789",
                "Bearer " + TOKEN + "x", "Bearer", "Basic " + TOKEN, TOKEN}) {
            var listed = list("", authorization);
            assertProblem(listed, HttpStatus.UNAUTHORIZED, "UNAUTHORIZED");
            assertThat(listed.getResponseHeaders().getFirst("WWW-Authenticate")).isEqualTo("Bearer");
            OpenApiContract.assertResponse("listEnrichmentTargets", listed);

            var put = put(id, valid, authorization);
            assertProblem(put, HttpStatus.UNAUTHORIZED, "UNAUTHORIZED");
            OpenApiContract.assertResponse("putArtistEnrichment", put);

            var deleted = delete(id, authorization);
            assertProblem(deleted, HttpStatus.UNAUTHORIZED, "UNAUTHORIZED");
            OpenApiContract.assertResponse("deleteArtistEnrichment", deleted);
        }
        assertThat(artists.findById(id).orElseThrow().getEnrichment()).isNull();
    }

    @Test
    void bearerSchemeIsCaseInsensitive() {
        save("hurt", ArtistStatus.PUBLISHED);

        assertThat(list("", "bearer " + TOKEN).getStatus()).isEqualTo(HttpStatus.OK);
    }

    // -- list ---------------------------------------------------------------------------------------------------

    @Test
    void listReturnsPublishedAndHiddenArtistsByIdWithTheirEnrichmentStamp() {
        Artist published = save("published", ArtistStatus.PUBLISHED);
        Artist hidden = save("hidden", ArtistStatus.HIDDEN);
        assertThat(put(published.getId(), input()).getStatus()).isEqualTo(HttpStatus.OK);

        var result = list("");

        assertThat(result.getStatus()).isEqualTo(HttpStatus.OK);
        OpenApiContract.assertResponse("listEnrichmentTargets", result);
        JsonNode page = body(result);
        assertThat(page.get("total").asLong()).isEqualTo(2);
        assertThat(page.get("page").asInt()).isZero();
        assertThat(page.get("size").asInt()).isEqualTo(500);
        JsonNode items = page.get("items");
        assertThat(items).hasSize(2);
        // ids are ascending ObjectIds: the published artist was saved first
        JsonNode first = items.get(0);
        assertThat(first.get("id").asString()).isEqualTo(published.getId());
        assertThat(first.get("slug").asString()).isEqualTo("published");
        assertThat(first.get("status").asString()).isEqualTo("PUBLISHED");
        assertThat(first.get("source").asString()).isEqualTo("WIKIPEDIA");
        assertThat(first.get("kind").asString()).isEqualTo("BAND");
        assertThat(first.get("wikiTitle").asString()).isEqualTo("Гурт (published)");
        assertThat(first.get("placeName").asString()).isEqualTo("Львів");
        assertThat(first.get("dates").get("activeFrom").asString()).isEqualTo("2001");
        assertThat(first.get("links").get(0).get("url").asString()).isEqualTo("https://hurt.example");
        assertThat(first.get("links").get(0).get("group").asString()).isEqualTo("REFERENCE");
        assertThat(first.get("youtubeChannelUrl").asString()).isEqualTo("https://www.youtube.com/channel/UCabc");
        assertThat(first.get("enrichment").get("contentHash").asString()).isEqualTo(HASH);
        assertThat(first.get("enrichment").get("updatedAt").asString()).isNotBlank();
        JsonNode second = items.get(1);
        assertThat(second.get("id").asString()).isEqualTo(hidden.getId());
        assertThat(second.get("status").asString()).isEqualTo("HIDDEN");
        assertThat(second.has("enrichment")).isTrue();
        assertThat(second.get("enrichment").isNull()).isTrue();
    }

    @Test
    void listPagesAndValidatesItsParameters() {
        save("a", ArtistStatus.PUBLISHED);
        Artist b = save("b", ArtistStatus.PUBLISHED);
        save("c", ArtistStatus.HIDDEN);

        var second = list("?page=1&size=1");
        assertThat(second.getStatus()).isEqualTo(HttpStatus.OK);
        assertThat(body(second).get("items")).hasSize(1);
        assertThat(body(second).get("items").get(0).get("id").asString()).isEqualTo(b.getId());
        assertThat(body(second).get("total").asLong()).isEqualTo(3);
        assertThat(body(list("?page=3&size=1")).get("items")).isEmpty();
        assertThat(body(list("?size=1000")).get("items")).hasSize(3);

        for (String[] bad : new String[][] {{"?size=0", "size"}, {"?size=1001", "size"}, {"?page=-1", "page"}}) {
            var result = list(bad[0]);
            assertProblem(result, HttpStatus.BAD_REQUEST, "VALIDATION_FAILED");
            assertThat(body(result).get("errors").get(0).get("field").asString()).isEqualTo(bad[1]);
            OpenApiContract.assertResponse("listEnrichmentTargets", result);
        }
    }

    // -- put ----------------------------------------------------------------------------------------------------

    @Test
    void putStoresTheEnrichmentShownInTheListAndOnThePublicPage() {
        Artist artist = save("hurt", ArtistStatus.PUBLISHED);

        var result = put(artist.getId(), input());

        assertThat(result.getStatus()).isEqualTo(HttpStatus.OK);
        OpenApiContract.assertResponse("putArtistEnrichment", result);
        JsonNode json = body(result);
        assertThat(json.get("artistId").asString()).isEqualTo(artist.getId());
        assertThat(json.get("slug").asString()).isEqualTo("hurt");
        // the test profile stores photos from the local server of EnrichmentImagesIT only: this freely licensed
        // Wikimedia photo stays a link and is reported, nothing is downloaded
        assertThat(json.get("storedImages").asInt()).isZero();
        assertThat(json.get("linkedImages").asInt()).isEqualTo(1);
        assertThat(json.get("skippedImages")).hasSize(1);
        assertThat(json.get("skippedImages").get(0).get("url").asString())
                .isEqualTo(EnrichmentValidatorTest.image().url());
        assertThat(json.get("skippedImages").get(0).get("reason").asString()).isEqualTo("HOST_NOT_ALLOWED");
        Instant updatedAt = Instant.parse(json.get("updatedAt").asString());

        JsonNode listed = body(list("")).get("items").get(0);
        assertThat(listed.get("enrichment").get("contentHash").asString()).isEqualTo(HASH);
        assertThat(Instant.parse(listed.get("enrichment").get("updatedAt").asString())).isEqualTo(updatedAt);

        var details = publicDetails("hurt");
        assertThat(details.getStatus()).isEqualTo(HttpStatus.OK);
        OpenApiContract.assertResponse("getMusician", details);
        JsonNode page = body(details);
        assertThat(page.get("biography").get("paragraphs").get(0).asString()).isEqualTo("Перший абзац.");
        assertThat(page.get("biography").get("aiModel").asString()).isEqualTo("claude-opus-5-5");
        assertThat(page.get("biography").get("license").asString()).isEqualTo("CC BY-SA 4.0");
        assertThat(page.get("biography").get("sources").get(0).get("url").asString())
                .isEqualTo("https://uk.wikipedia.org/wiki/Hurt");
        // the Wikipedia photo stays first, the enrichment photo is a link to the original
        assertThat(page.get("images")).hasSize(2);
        assertThat(page.get("images").get(0).get("url").asString()).isEqualTo(WIKI_PHOTO.url());
        ImageInput photo = EnrichmentValidatorTest.image();
        assertThat(page.get("images").get(1).get("url").asString()).isEqualTo(photo.url());
        assertThat(page.get("images").get(1).get("thumbUrl").asString()).isEqualTo(photo.url());
        assertThat(page.get("images").get(1).get("credit").get("sourceUrl").asString())
                .isEqualTo(photo.credit().sourceUrl());
        assertThat(page.get("materials").get("works").get(0).get("title").asString()).isEqualTo("Альбом");
        assertThat(page.get("materials").get("videos").get(0).get("youtubeId").asString()).isEqualTo("dQw4w9WgXcQ");
        assertThat(page.get("materials").get("music").get(0).get("provider").asString()).isEqualTo("SPOTIFY");
        assertThat(page.get("projects").get(0).get("name").asString()).isEqualTo("Інший гурт");
        assertThat(page.get("products").get(0).get("kind").asString()).isEqualTo("RELEASE");
        assertThat(page.get("links")).extracting(l -> l.get("url").asString())
                .contains("https://hurt.example", "https://hurt.bandcamp.com");

        // D-70: the Wikipedia fields are untouched
        Artist stored = artists.findById(artist.getId()).orElseThrow();
        assertThat(stored.getSummary()).isEqualTo("Опис з Вікіпедії");
        assertThat(stored.getImages()).containsExactly(WIKI_PHOTO);
        assertThat(stored.getWorks()).containsExactly(new Work("Вікі-альбом", 2003, WorkType.ALBUM, null));
        assertThat(stored.getLinks()).containsExactly(new Link(LinkPlatform.WEBSITE, "https://hurt.example"));
        assertThat(stored.getUpdatedAt()).isEqualTo(artist.getUpdatedAt().truncatedTo(ChronoUnit.MILLIS));
    }

    @Test
    void theScraperCannotSetATrackOrStoredKeysOfAWork() {
        Artist artist = save("hurt", ArtistStatus.PUBLISHED);
        String works = """
                "works":[{"title":"Картина","year":1905,"type":"PAINTING","url":null,"clipId":"c1",
                 "image":{"url":"https://upload.wikimedia.org/w.jpg","thumbUrl":null,"key":"artists/x/w.jpg",
                 "thumbKey":"artists/x/w-thumb.jpg","uploaded":true,"credit":{"author":"Автор","license":"CC0",
                 "licenseUrl":null,"sourceUrl":"https://commons.wikimedia.org/wiki/File:W.jpg"}}}]""";
        String body = JSON.writeValueAsString(input()).replaceFirst("\"works\":\\[[^\\]]*\\]",
                java.util.regex.Matcher.quoteReplacement(works.strip()));
        assertThat(body).contains("\"clipId\":\"c1\"").contains("artists/x/w.jpg");

        var result = put(artist.getId(), body, "Bearer " + TOKEN);

        assertThat(result.getStatus()).as(new String(result.getResponseBody())).isEqualTo(HttpStatus.OK);
        List<Work> stored = artists.findById(artist.getId()).orElseThrow().getEnrichment().works();
        assertThat(stored).singleElement().satisfies(w -> {
            assertThat(w.clipId()).isNull();
            assertThat(w.image().key()).isNull();
            assertThat(w.image().thumbKey()).isNull();
            assertThat(w.image().url()).isEqualTo("https://upload.wikimedia.org/w.jpg");
        });
    }

    @Test
    void putReplacesTheWholeEnrichment() {
        Artist artist = save("hurt", ArtistStatus.PUBLISHED);
        put(artist.getId(), input());

        EnrichmentInput smaller = EnrichmentValidatorTest.valid().contentHash("f".repeat(64)).biography(b -> null)
                .images(List.of()).music(List.of()).build();
        assertThat(put(artist.getId(), smaller).getStatus()).isEqualTo(HttpStatus.OK);

        ArtistEnrichment stored = artists.findById(artist.getId()).orElseThrow().getEnrichment();
        assertThat(stored.contentHash()).isEqualTo("f".repeat(64));
        assertThat(stored.biography()).isNull();
        assertThat(stored.images()).isEmpty();
        assertThat(stored.music()).isEmpty();
        assertThat(stored.works()).hasSize(1);
    }

    @Test
    void putKeepsAudioAndLikesWrittenBetweenItsReadAndItsWrite() {
        Artist artist = save("hurt", ArtistStatus.PUBLISHED);
        String id = artist.getId();
        AudioClip resolved = new AudioClip("c2", AudioSource.DEEZER, "3135556", null, null, "Нова", 30, "Deezer",
                "https://www.deezer.com/track/3135556");
        AtomicBoolean raced = new AtomicBoolean();
        doAnswer(call -> {
            Object found = call.callRealMethod();
            if (raced.compareAndSet(false, true)) {
                // the nightly audio_resolve and a like land after the service has read the artist
                mongo.updateFirst(Query.query(Criteria.where("_id").is(id)),
                        new Update().set("audio", List.of(resolved)).inc("likesCount", 7), Artist.class);
            }
            return found;
        }).when(mongo).findById(eq(id), eq(Artist.class));

        var result = put(id, input());

        assertThat(result.getStatus()).isEqualTo(HttpStatus.OK);
        Artist stored = artists.findById(id).orElseThrow();
        assertThat(stored.getAudio()).containsExactly(resolved);
        assertThat(stored.getLikesCount()).isEqualTo(12);
        assertThat(stored.getEnrichment().contentHash()).isEqualTo(HASH);
        // the first write missed the bumped version and was applied again to the fresh artist
        verify(mongo, times(2)).findById(id, Artist.class);
        assertThat(stored.getVersion()).isEqualTo(artist.getVersion() + 2);
    }

    @Test
    void putOnAHiddenArtistIsStoredButNotShown() {
        Artist hidden = save("hidden", ArtistStatus.HIDDEN);

        assertThat(put(hidden.getId(), input()).getStatus()).isEqualTo(HttpStatus.OK);

        assertThat(artists.findById(hidden.getId()).orElseThrow().getEnrichment().contentHash()).isEqualTo(HASH);
        assertThat(publicDetails("hidden").getStatus()).isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    void putOnAMissingArtistIs404() {
        var result = put(new ObjectId().toHexString(), input());

        assertProblem(result, HttpStatus.NOT_FOUND, "NOT_FOUND");
        OpenApiContract.assertResponse("putArtistEnrichment", result);
        assertThat(put("not-an-object-id", input()).getStatus()).isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    void invalidInputIs400WithFieldErrorsAndChangesNothing() {
        Artist artist = save("hurt", ArtistStatus.PUBLISHED);
        ImageInput http = new ImageInput("http://upload.wikimedia.org/a.jpg", null, "Фото",
                EnrichmentValidatorTest.image().credit(), true);

        var result = put(artist.getId(), EnrichmentValidatorTest.valid().images(List.of(http)).build());

        assertProblem(result, HttpStatus.BAD_REQUEST, "VALIDATION_FAILED");
        OpenApiContract.assertResponse("putArtistEnrichment", result);
        assertThat(body(result).get("errors").get(0).get("field").asString()).isEqualTo("images[0].url");
        assertThat(artists.findById(artist.getId()).orElseThrow().getEnrichment()).isNull();

        var malformed = put(artist.getId(), "{\"contentHash\":", "Bearer " + TOKEN);
        assertProblem(malformed, HttpStatus.BAD_REQUEST, "VALIDATION_FAILED");
        OpenApiContract.assertResponse("putArtistEnrichment", malformed);
    }

    @Test
    void bodyOver512KbIs400() {
        Artist artist = save("hurt", ArtistStatus.PUBLISHED);
        String big = "{\"contentHash\":\"" + HASH + "\",\"aiModel\":\"" + "x".repeat(512 * 1024) + "\"}";

        var result = put(artist.getId(), big, "Bearer " + TOKEN);

        assertProblem(result, HttpStatus.BAD_REQUEST, "VALIDATION_FAILED");
        OpenApiContract.assertResponse("putArtistEnrichment", result);
        assertThat(body(result).get("errors").get(0).get("field").asString()).isEqualTo("body");
        assertThat(artists.findById(artist.getId()).orElseThrow().getEnrichment()).isNull();
    }

    @Test
    void bodyWithoutContentLengthIs400() throws Exception {
        Artist artist = save("hurt", ArtistStatus.PUBLISHED);
        byte[] json = JSON.writeValueAsString(input()).getBytes(StandardCharsets.UTF_8);
        // a body from a stream goes out chunked: its size is not known up front
        URI uri = URI.create("http://localhost:" + port + BASE + "/" + artist.getId());
        HttpRequest request = HttpRequest.newBuilder(uri)
                .header("Authorization", "Bearer " + TOKEN)
                .header("Content-Type", "application/json")
                .PUT(HttpRequest.BodyPublishers.ofInputStream(() -> new ByteArrayInputStream(json)))
                .build();

        try (HttpClient client = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build()) {
            HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());

            assertThat(response.statusCode()).isEqualTo(400);
            JsonNode problem = JSON.readTree(response.body());
            assertThat(problem.get("code").asString()).isEqualTo("VALIDATION_FAILED");
            assertThat(problem.get("errors").get(0).get("field").asString()).isEqualTo("body");
        }
        assertThat(artists.findById(artist.getId()).orElseThrow().getEnrichment()).isNull();
    }

    // -- delete -------------------------------------------------------------------------------------------------

    @Test
    void deleteRemovesTheEnrichmentFromThePublicPage() {
        Artist artist = save("hurt", ArtistStatus.PUBLISHED);
        put(artist.getId(), input());
        assertThat(body(publicDetails("hurt")).get("biography").isNull()).isFalse();

        var result = delete(artist.getId(), "Bearer " + TOKEN);

        assertThat(result.getStatus()).isEqualTo(HttpStatus.NO_CONTENT);
        OpenApiContract.assertResponse("deleteArtistEnrichment", result);
        Artist stored = artists.findById(artist.getId()).orElseThrow();
        assertThat(stored.getEnrichment()).isNull();
        assertThat(stored.getAudio()).containsExactly(CLIP);
        assertThat(stored.getLikesCount()).isEqualTo(5);
        var details = publicDetails("hurt");
        OpenApiContract.assertResponse("getMusician", details);
        JsonNode page = body(details);
        assertThat(page.get("biography").isNull()).isTrue();
        assertThat(page.get("images")).hasSize(1);
        assertThat(page.get("materials").get("music")).isEmpty();
        assertThat(body(list("")).get("items").get(0).get("enrichment").isNull()).isTrue();
        // deleting again is fine: there is nothing to remove
        assertThat(delete(artist.getId(), "Bearer " + TOKEN).getStatus()).isEqualTo(HttpStatus.NO_CONTENT);
    }

    @Test
    void deleteOnAMissingArtistIs404() {
        var result = delete(new ObjectId().toHexString(), "Bearer " + TOKEN);

        assertProblem(result, HttpStatus.NOT_FOUND, "NOT_FOUND");
        OpenApiContract.assertResponse("deleteArtistEnrichment", result);
    }
}
