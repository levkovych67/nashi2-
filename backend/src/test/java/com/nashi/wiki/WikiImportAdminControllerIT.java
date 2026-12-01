package com.nashi.wiki;

import com.nashi.artist.Artist;
import com.nashi.artist.ArtistRepository;
import com.nashi.artist.ArtistSource;
import com.nashi.artist.ArtistStatus;
import com.nashi.artist.Discipline;
import com.nashi.jobs.JobRun;
import com.nashi.support.MongoIT;
import com.nashi.support.OpenApiContract;
import org.bson.types.ObjectId;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.client.EntityExchangeResult;
import org.springframework.test.web.servlet.client.RestTestClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

/**
 * {@code /api/v2/admin/wiki-import} (D-150) end to end: the token, a start, the run on the jobs executor against the
 * real store (Wikimedia is a fake source), and its report. An artist already in the database found by the painting
 * query gets painting added after music (D-137).
 */
@TestPropertySource(properties = "nashi.admin.api-token=" + WikiImportAdminControllerIT.TOKEN)
class WikiImportAdminControllerIT extends MongoIT {

    static final String TOKEN = "it-admin-token-wiki-0123456789abcdef-0123";
    private static final String BASE = "/api/v2/admin/wiki-import";
    private static final JsonMapper JSON = JsonMapper.builder().build();

    @LocalServerPort
    private int port;
    private RestTestClient http;
    @Autowired
    private ArtistRepository artists;
    @Autowired
    private MongoTemplate mongo;
    @MockitoBean
    private CandidateSourceFactory sources;

    /** Finds one painter, who is in the database as a musician already. */
    private final ArtistCandidateSource painters = new ArtistCandidateSource() {
        @Override
        public List<WikiCandidate> listCandidates(Set<Discipline> disciplines) {
            return disciplines.contains(Discipline.PAINTING)
                    ? List.of(new WikiCandidate("Q880001", "Співак і художник", CandidateGroup.PAINTING))
                    : List.of();
        }

        @Override
        public List<WikiArtistData> fetchDetails(List<WikiCandidate> candidates) {
            return List.of();
        }
    };

    @BeforeEach
    void setUp() {
        http = RestTestClient.bindToServer(new JdkClientHttpRequestFactory()).baseUrl("http://localhost:" + port).build();
        artists.deleteAll();
        mongo.remove(new Query(), JobRun.class);
        when(sources.create()).thenReturn(painters);
    }

    @AfterEach
    void clear() {
        artists.deleteAll();
    }

    private EntityExchangeResult<byte[]> post(String body, String authorization) {
        RestTestClient.RequestBodySpec spec = http.post().uri(BASE).contentType(MediaType.APPLICATION_JSON);
        if (authorization != null) {
            spec = spec.header("Authorization", authorization);
        }
        return spec.body(body).exchange().returnResult(byte[].class);
    }

    private EntityExchangeResult<byte[]> status() {
        return http.get().uri(BASE).header("Authorization", "Bearer " + TOKEN).exchange().returnResult(byte[].class);
    }

    @Test
    void needsTheToken() {
        assertThat(post("{\"disciplines\":[\"PAINTING\"]}", null).getStatus()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(post("{\"disciplines\":[\"PAINTING\"]}", "Bearer wrong-0123456789abcdef-0123456789abcdef")
                .getStatus()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(http.get().uri(BASE).exchange().returnResult(byte[].class).getStatus())
                .isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void anUnknownOrMissingDisciplineIsAFieldError() throws Exception {
        var unknown = post("{\"disciplines\":[\"PAINTING\",\"JUGGLING\"]}", "Bearer " + TOKEN);
        var empty = post("{\"disciplines\":[]}", "Bearer " + TOKEN);

        assertThat(unknown.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
        OpenApiContract.assertResponse("startWikiImport", unknown);
        assertThat(JSON.readTree(unknown.getResponseBody()).get("errors").get(0).get("field").asString())
                .isEqualTo("disciplines[1]");
        assertThat(empty.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(JSON.readTree(empty.getResponseBody()).get("errors").get(0).get("field").asString())
                .isEqualTo("disciplines");
    }

    @Test
    void startsAnImportOfTheDisciplineAndReportsIt() throws Exception {
        Artist singer = artists.save(Artist.builder().id(new ObjectId().toHexString()).name("Співак і художник")
                .slug("spivak-i-khudozhnyk").source(ArtistSource.WIKIPEDIA).status(ArtistStatus.PUBLISHED)
                .wikidataId("Q880001").disciplines(List.of(Discipline.MUSIC)).build());
        var before = status();
        OpenApiContract.assertResponse("getWikiImport", before);
        assertThat(JSON.readTree(before.getResponseBody()).get("lastRun").isNull()).isTrue();

        var started = post("{\"disciplines\":[\"painting\"]}", "Bearer " + TOKEN);

        assertThat(started.getStatus()).isEqualTo(HttpStatus.ACCEPTED);
        OpenApiContract.assertResponse("startWikiImport", started);
        JsonNode body = JSON.readTree(started.getResponseBody());
        assertThat(body.get("started").asBoolean()).isTrue();
        assertThat(body.get("disciplines").toString()).isEqualTo("[\"PAINTING\"]");

        JsonNode last = null;
        for (int i = 0; i < 100; i++) {
            JsonNode status = JSON.readTree(status().getResponseBody());
            last = status.get("lastRun");
            if (!status.get("running").asBoolean() && last != null && !last.isNull()
                    && !"RUNNING".equals(last.get("status").asString())) {
                break;
            }
            Thread.sleep(100);
        }
        OpenApiContract.assertResponse("getWikiImport", status());
        assertThat(last.get("status").asString()).isEqualTo("OK");
        assertThat(last.get("summary").asString())
                .startsWith("Імпорт з Вікіпедії (Живопис і графіка): знайдено 1, уже були 1, додано 0")
                .contains("дописано дисципліну 1");
        assertThat(last.get("report").get("disciplineAdded").asInt()).isEqualTo(1);
        assertThat(artists.findById(singer.getId()).orElseThrow().getDisciplines())
                .containsExactly(Discipline.MUSIC, Discipline.PAINTING);
    }
}
