package com.nashi.enrichment;

import com.nashi.artist.Artist;
import com.nashi.artist.ArtistRepository;
import com.nashi.artist.ArtistSource;
import com.nashi.artist.ArtistStatus;
import com.nashi.artist.MusicianKind;
import com.nashi.support.MongoIT;
import com.nashi.support.OpenApiContract;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.test.web.servlet.client.EntityExchangeResult;
import org.springframework.test.web.servlet.client.RestTestClient;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The shared test context has no {@code nashi.admin.api-token}: the admin API is off and every operation answers 404
 * as if it did not exist, whatever the request carries (D-74).
 */
class EnrichmentAdminDisabledIT extends MongoIT {

    private static final String BASE = "/api/v2/admin/enrichment/artists";
    private static final String ANY_TOKEN = "Bearer any-token-0123456789abcdef-0123456789";

    @LocalServerPort
    private int port;
    @Autowired
    private ArtistRepository artists;

    @AfterEach
    void clear() {
        artists.deleteAll();
    }

    @Test
    void everyAdminOperationIs404() {
        RestTestClient http = RestTestClient.bindToServer(new JdkClientHttpRequestFactory())
                .baseUrl("http://localhost:" + port).build();
        String id = artists.save(Artist.builder().slug("hurt").name("Гурт").kind(MusicianKind.BAND)
                .status(ArtistStatus.PUBLISHED).source(ArtistSource.WIKIPEDIA).build()).getId();
        String body = JsonMapper.builder().build().writeValueAsString(EnrichmentValidatorTest.valid().build());

        for (String authorization : new String[] {ANY_TOKEN, null}) {
            RestTestClient.RequestHeadersSpec<?> list = http.get().uri(BASE);
            RestTestClient.RequestBodySpec put = http.put().uri(BASE + "/" + id)
                    .contentType(MediaType.APPLICATION_JSON);
            RestTestClient.RequestHeadersSpec<?> delete = http.delete().uri(BASE + "/" + id);
            if (authorization != null) {
                list = list.header("Authorization", authorization);
                put = put.header("Authorization", authorization);
                delete = delete.header("Authorization", authorization);
            }
            expectNotFound("listEnrichmentTargets", list.exchange().returnResult(byte[].class));
            expectNotFound("putArtistEnrichment", put.body(body).exchange().returnResult(byte[].class));
            expectNotFound("deleteArtistEnrichment", delete.exchange().returnResult(byte[].class));
        }
        assertThat(artists.findById(id).orElseThrow().getEnrichment()).isNull();
    }

    private static void expectNotFound(String operationId, EntityExchangeResult<byte[]> result) {
        assertThat(result.getStatus()).as(operationId).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(new String(result.getResponseBody())).contains("\"code\":\"NOT_FOUND\"");
        OpenApiContract.assertResponse(operationId, result);
    }
}
