package com.nashi.moderation;

import com.nashi.artist.Artist;
import com.nashi.artist.ArtistChangedEvent;
import com.nashi.artist.ArtistRepository;
import com.nashi.artist.AudioSource;
import com.nashi.artist.Discipline;
import com.nashi.artist.ImageAsset;
import com.nashi.artist.Work;
import com.nashi.geo.Region;
import com.nashi.media.FileStorage;
import com.nashi.place.Place;
import com.nashi.place.PlaceType;
import com.nashi.submission.ModerationAction;
import com.nashi.submission.Moderator;
import com.nashi.submission.StoredFile;
import com.nashi.submission.Submission;
import com.nashi.submission.SubmissionRelation;
import com.nashi.submission.SubmissionRepository;
import com.nashi.submission.SubmissionStatus;
import com.nashi.support.MongoIT;
import com.nashi.support.OpenApiContract;
import com.nashi.telegram.Verdict;
import com.nashi.upload.Upload;
import com.nashi.upload.UploadKind;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.geo.GeoJsonPoint;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.BufferingClientHttpRequestFactory;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.http.client.MultipartBodyBuilder;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.client.EntityExchangeResult;
import org.springframework.test.web.servlet.client.RestTestClient;
import software.amazon.awssdk.core.exception.SdkClientException;
import software.amazon.awssdk.services.s3.model.NoSuchKeyException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.net.URISyntaxException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doCallRealMethod;

/**
 * The profile form end to end (C1, C3): files through {@code POST /uploads}, the JSON submission, its stored files
 * and claims, then approval into a published artist with uploaded works and a track that plays as a fragment, and a
 * yellow pin. The spies are those of {@link ModerationServiceIT}, so both share one application context.
 */
class ProfileSubmissionIT extends MongoIT {

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final AtomicInteger IP_SEQ = new AtomicInteger();
    private static final Moderator ADMIN = new Moderator(101L, "admin1", "Адмін Один");
    private static final Place LVIV = new Place("Q36036", "Львів", "львів", PlaceType.CITY, Region.LVIV,
            new GeoJsonPoint(24.0315921, 49.841952), 182.0, 717_273L);
    private static final String EMAIL = "maria@example.com";

    @MockitoSpyBean
    private FileStorage storage;
    @MockitoSpyBean
    private ArtistFromSubmission artistFactory;

    @LocalServerPort
    private int port;
    private RestTestClient http;
    @Autowired
    private MongoTemplate mongo;
    @Autowired
    private SubmissionRepository submissions;
    @Autowired
    private ArtistRepository artists;
    @Autowired
    private ModerationService moderation;
    @Autowired
    private ApplicationEventPublisher publisher;

    private final List<String> keys = new ArrayList<>();

    @BeforeEach
    void setUp() {
        http = RestTestClient.bindToServer(new BufferingClientHttpRequestFactory(new JdkClientHttpRequestFactory()))
                .baseUrl("http://localhost:" + port).build();
        submissions.deleteAll();
        artists.deleteAll();
        mongo.remove(new Query(), Upload.class);
        mongo.save(LVIV);
    }

    @AfterEach
    void tearDown() {
        doCallRealMethod().when(storage).copy(anyString(), anyString());
        mongo.findAll(Upload.class).forEach(u -> keys.addAll(u.getKeys()));
        submissions.findAll().forEach(s -> {
            if (s.getFileKeys() != null) {
                keys.addAll(s.getFileKeys());
            }
        });
        for (Artist a : artists.findAll()) {
            if (a.getImages() != null) {
                a.getImages().forEach(i -> keys.addAll(List.of(i.key(), i.thumbKey())));
            }
            if (a.getWorks() != null) {
                a.getWorks().stream().filter(w -> w.image() != null && w.image().key() != null)
                        .forEach(w -> keys.addAll(List.of(w.image().key(), w.image().thumbKey())));
            }
            if (a.getAudio() != null) {
                a.getAudio().forEach(c -> keys.add(c.key()));
            }
        }
        keys.stream().filter(k -> k != null).forEach(storage::delete);
        submissions.deleteAll();
        artists.deleteAll();
        mongo.remove(new Query(), Upload.class);
        mongo.remove(Query.query(Criteria.where("_id").is(LVIV.id())), Place.class);
        publisher.publishEvent(new ArtistChangedEvent("any"));
    }

    private static String freshIp() {
        int n = IP_SEQ.incrementAndGet();
        return "10.31." + (n / 250) + "." + (n % 250 + 1);
    }

    private static byte[] image(String name) throws IOException, URISyntaxException {
        return Files.readAllBytes(Path.of(ProfileSubmissionIT.class.getResource("/images/" + name).toURI()));
    }

    private static byte[] resource(String path) {
        try (var in = ProfileSubmissionIT.class.getResourceAsStream(path)) {
            return in.readAllBytes();
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    private String upload(String purpose, String filename, byte[] bytes) {
        MultipartBodyBuilder body = new MultipartBodyBuilder();
        body.part("file", new ByteArrayResource(bytes) {
            @Override
            public String getFilename() {
                return filename;
            }
        });
        body.part("purpose", purpose);
        EntityExchangeResult<byte[]> res = http.post().uri("/api/v2/uploads").header("X-Forwarded-For", freshIp())
                .contentType(MediaType.MULTIPART_FORM_DATA).body(body.build()).exchange().returnResult(byte[].class);
        assertThat(res.getStatus()).as(new String(res.getResponseBody())).isEqualTo(HttpStatus.CREATED);
        return JSON.readTree(res.getResponseBody()).get("uploadId").asString();
    }

    /** A painter and musician: portrait, a photo, a painting, a song and a link-only exhibition. */
    private Map<String, Object> painter(String portrait, String photo, String painting, String song) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("relation", "SELF");
        body.put("kind", "PERSON");
        body.put("disciplines", List.of("PAINTING", "MUSIC"));
        body.put("name", "Марія Степова");
        body.put("originPlaceId", LVIV.id());
        body.put("birthYear", 1994);
        body.put("summary", "Художниця пише великі полотна про степ і море.");
        body.put("biography", "Народилася у Львові.\n\nВчилася в академії.");
        body.put("genres", List.of("пейзаж"));
        body.put("portraitUploadId", portrait);
        body.put("photoUploadIds", photo == null ? List.of() : List.of(photo));
        List<Map<String, Object>> works = new ArrayList<>();
        works.add(work("PAINTING", "Степ", painting, null));
        if (song != null) {
            works.add(work("SONG", "Колискова", song, null));
        }
        works.add(work("EXHIBITION", "Виставка «Море»", null, "https://gallery.example/sea"));
        body.put("works", works);
        body.put("links", List.of("https://www.instagram.com/maria"));
        body.put("contactEmail", EMAIL);
        body.put("consentPublish", true);
        body.put("rightsConfirmed", true);
        body.put("consentVersion", "2026-12");
        body.put("faxNumber", "");
        return body;
    }

    private static Map<String, Object> work(String type, String title, String uploadId, String url) {
        Map<String, Object> w = new LinkedHashMap<>();
        w.put("type", type);
        w.put("title", title);
        w.put("year", 2021);
        w.put("uploadId", uploadId);
        w.put("url", url);
        return w;
    }

    private EntityExchangeResult<byte[]> submit(String ip, Map<String, Object> body) {
        return http.post().uri("/api/v2/submissions").header("X-Forwarded-For", ip)
                .contentType(MediaType.APPLICATION_JSON).body(JSON.writeValueAsString(body))
                .exchange().returnResult(byte[].class);
    }

    private static List<String> errorFields(EntityExchangeResult<byte[]> res) {
        List<String> fields = new ArrayList<>();
        JSON.readTree(res.getResponseBody()).get("errors").forEach(e -> fields.add(e.get("field").asString()));
        return fields;
    }

    private Map<String, Object> fullPainter() throws Exception {
        return painter(upload("PORTRAIT", "portrait.png", image("photo.png")),
                upload("PHOTO", "photo.webp", image("rotated-gps.jpg")),
                upload("WORK_IMAGE", "step.jpg", image("rotated-gps.jpg")),
                upload("WORK_AUDIO", "kolyskova.mp3", resource("/audio/track-31s.mp3")));
    }

    @Test
    void aProfileSubmissionClaimsItsUploadsAndKeepsTheFilesPrivately() throws Exception {
        Map<String, Object> body = fullPainter();

        var res = submit(freshIp(), body);

        assertThat(res.getStatus()).isEqualTo(HttpStatus.ACCEPTED);
        OpenApiContract.assertResponse("createSubmission", res);
        assertThat(new String(res.getResponseBody())).doesNotContain(EMAIL);
        String sid = JSON.readTree(res.getResponseBody()).get("id").asString();
        Submission s = submissions.findById(sid).orElseThrow();
        assertThat(s.getSchemaVersion()).isEqualTo(2);
        assertThat(s.isProfile()).isTrue();
        assertThat(s.getStatus()).isEqualTo(SubmissionStatus.PENDING);
        assertThat(s.getRelation()).isEqualTo(SubmissionRelation.SELF);
        assertThat(s.getDisciplines()).containsExactly(Discipline.PAINTING, Discipline.MUSIC);
        assertThat(s.getContactEmail()).isEqualTo(EMAIL);
        assertThat(s.toString()).doesNotContain(EMAIL);
        assertThat(s.getConsentAt()).isNotNull();
        assertThat(s.getRightsAt()).isNotNull();
        assertThat(s.getConsentVersion()).isEqualTo("2026-12");
        assertThat(s.getIpHash()).matches("^[0-9a-f]{64}$");
        String portraitId = (String) body.get("portraitUploadId");
        assertThat(s.getPortrait().key()).isEqualTo("submissions/" + sid + "/" + portraitId + ".jpg");
        assertThat(s.getPortrait().thumbKey()).isEqualTo("submissions/" + sid + "/" + portraitId + "-thumb.jpg");
        assertThat(s.getPhotos()).hasSize(1);
        assertThat(s.getWorks()).extracting(w -> w.file() == null ? null : w.file().kind())
                .containsExactly(UploadKind.IMAGE, UploadKind.AUDIO, null);
        StoredFile track = s.getWorks().get(1).file();
        assertThat(track.key()).endsWith(".mp3");
        assertThat(track.durationSec()).isEqualTo(31);
        assertThat(track.originalName()).isEqualTo("kolyskova.mp3");
        assertThat(s.getFileKeys()).hasSize(7).allMatch(k -> k.startsWith("submissions/" + sid + "/"));
        for (String key : s.getFileKeys()) {
            assertThat(storage.get(key)).as(key).isNotEmpty();
        }
        for (Upload u : mongo.findAll(Upload.class)) {
            assertThat(u.getClaimedBy()).isEqualTo(sid);
            for (String key : u.getKeys()) {
                assertThatThrownBy(() -> storage.get(key)).as(key).isInstanceOf(NoSuchKeyException.class);
            }
        }
    }

    @Test
    void anUploadIsTakenOnce() throws Exception {
        Map<String, Object> body = fullPainter();
        assertThat(submit(freshIp(), body).getStatus()).isEqualTo(HttpStatus.ACCEPTED);

        var again = submit(freshIp(), body);

        assertThat(again.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
        OpenApiContract.assertResponse("createSubmission", again);
        assertThat(errorFields(again)).containsExactly("portraitUploadId", "photoUploadIds[0]", "works[0].uploadId",
                "works[1].uploadId");
        assertThat(submissions.count()).isEqualTo(1);
    }

    @Test
    void anExpiredUploadIsAFieldError() throws Exception {
        String portrait = upload("PORTRAIT", "portrait.png", image("photo.png"));
        String painting = upload("WORK_IMAGE", "step.png", image("photo.png"));
        mongo.updateFirst(Query.query(Criteria.where("_id").is(painting)),
                Update.update("createdAt", Instant.now().minus(Duration.ofHours(25))), Upload.class);

        var res = submit(freshIp(), painter(portrait, null, painting, null));

        assertThat(res.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(errorFields(res)).containsExactly("works[0].uploadId");
        assertThat(mongo.findById(portrait, Upload.class).getClaimedBy()).as("nothing claimed").isNull();
    }

    @Test
    void aTrackForAPaintingIsAFieldError() throws Exception {
        String portrait = upload("PORTRAIT", "portrait.png", image("photo.png"));
        String track = upload("WORK_AUDIO", "song.mp3", resource("/audio/track-31s.mp3"));
        Map<String, Object> body = painter(portrait, null, track, null);

        var res = submit(freshIp(), body);

        assertThat(res.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(errorFields(res)).containsExactly("works[0].uploadId");
    }

    @Test
    void theTrapDiscardsTheSubmissionAndDeletesItsUploads() throws Exception {
        String portrait = upload("PORTRAIT", "portrait.png", image("photo.png"));
        String painting = upload("WORK_IMAGE", "step.png", image("photo.png"));
        List<String> uploadKeys = new ArrayList<>();
        mongo.findAll(Upload.class).forEach(u -> uploadKeys.addAll(u.getKeys()));
        Map<String, Object> body = painter(portrait, null, painting, null);
        body.put("faxNumber", "+380441234567");
        body.put("summary", "short");

        var res = submit(freshIp(), body);

        assertThat(res.getStatus()).isEqualTo(HttpStatus.ACCEPTED);
        Submission s = submissions.findById(JSON.readTree(res.getResponseBody()).get("id").asString()).orElseThrow();
        assertThat(s.getStatus()).isEqualTo(SubmissionStatus.DISCARDED);
        assertThat(s.getContactEmail()).isNull();
        assertThat(s.getSummary()).isNull();
        assertThat(mongo.count(new Query(), Upload.class)).isZero();
        for (String key : uploadKeys) {
            assertThatThrownBy(() -> storage.get(key)).as(key).isInstanceOf(NoSuchKeyException.class);
        }
    }

    @Test
    void theSixthSubmissionOfAnHourIs429() throws Exception {
        String ip = freshIp();
        Map<String, Object> invalid = painter("AAAAAAAAAAAAAAAAAAAAAA", null, "BBBBBBBBBBBBBBBBBBBBBB", null);
        for (int i = 0; i < 5; i++) {
            assertThat(submit(ip, invalid).getStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
        }

        var res = submit(ip, invalid);

        assertThat(res.getStatus()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
        assertThat(res.getResponseHeaders().getFirst("Retry-After")).isNotBlank();
    }

    @Test
    void approvalPublishesTheProfileWithUploadedWorksATrackAndAYellowPin() throws Exception {
        String sid = JSON.readTree(submit(freshIp(), fullPainter()).getResponseBody()).get("id").asString();

        DecisionResult result = moderation.decide(sid, Verdict.YES, ADMIN);

        Artist artist = artists.findById(result.artist().getId()).orElseThrow();
        String aid = artist.getId();
        assertThat(artist.getSubmittedBy()).isEqualTo(SubmissionRelation.SELF);
        assertThat(artist.getDisciplines()).containsExactly(Discipline.PAINTING, Discipline.MUSIC);
        assertThat(artist.getImages()).extracting(ImageAsset::key)
                .containsExactly("artists/" + aid + "/0.jpg", "artists/" + aid + "/1.jpg");
        Work painting = artist.getWorks().get(0);
        assertThat(painting.image().key()).matches("artists/" + aid + "/w-[0-9a-f]{8}\\.jpg");
        assertThat(storage.get(painting.image().key())).isNotEmpty();
        Work song = artist.getWorks().get(1);
        assertThat(song.clipId()).matches("up_[0-9a-f]{8}");
        assertThat(artist.getAudio()).singleElement().satisfies(c -> {
            assertThat(c.clipId()).isEqualTo(song.clipId());
            assertThat(c.source()).isEqualTo(AudioSource.UPLOAD);
            assertThat(c.key()).isEqualTo("artists/" + aid + "/audio/" + song.clipId() + ".mp3");
            assertThat(c.attribution()).isEqualTo("Завантажено виконавцем");
            assertThat(c.durationSec()).isEqualTo(31);
        });

        var details = http.get().uri("/api/v2/musicians/" + artist.getSlug()).exchange().returnResult(byte[].class);
        assertThat(details.getStatus()).isEqualTo(HttpStatus.OK);
        OpenApiContract.assertResponse("getMusician", details);
        JsonNode d = JSON.readTree(details.getResponseBody());
        assertThat(d.get("submitted").asBoolean()).isTrue();
        assertThat(d.get("submittedBy").asString()).isEqualTo("SELF");
        assertThat(d.get("hasAudio").asBoolean()).isTrue();
        assertThat(d.get("dates").get("birth").asString()).isEqualTo("1994");
        JsonNode works = d.get("materials").get("works");
        assertThat(works.get(0).get("image").get("uploaded").asBoolean()).isTrue();
        assertThat(works.get(0).get("image").get("url").asString()).endsWith(painting.image().key());
        assertThat(works.get(0).get("image").has("key")).as("keys stay on the server").isFalse();
        assertThat(works.get(1).get("clipId").asString()).isEqualTo(song.clipId());
        assertThat(new String(details.getResponseBody())).doesNotContain(EMAIL);

        var fragment = http.get().uri("/api/v2/musicians/" + aid + "/fragment").exchange().returnResult(byte[].class);
        assertThat(fragment.getStatus()).isEqualTo(HttpStatus.OK);
        OpenApiContract.assertResponse("getFragment", fragment);
        JsonNode f = JSON.readTree(fragment.getResponseBody());
        assertThat(f.get("clipId").asString()).isEqualTo(song.clipId());
        assertThat(f.get("source").asString()).isEqualTo("UPLOAD");
        assertThat(f.get("url").asString()).endsWith("/audio/" + song.clipId() + ".mp3");

        JsonNode pins = JSON.readTree(http.get().uri("/api/v2/map/pins").exchange().returnResult(byte[].class)
                .getResponseBody()).get("pins");
        JsonNode pin = null;
        for (JsonNode p : pins) {
            if (aid.equals(p.get("id").asString())) {
                pin = p;
            }
        }
        assertThat(pin).isNotNull();
        assertThat(pin.get("submitted").asBoolean()).as("a yellow pin").isTrue();
    }

    @Test
    void rejectionPublishesNothing() throws Exception {
        String sid = JSON.readTree(submit(freshIp(), fullPainter()).getResponseBody()).get("id").asString();

        DecisionResult result = moderation.decide(sid, Verdict.NO, ADMIN);

        assertThat(result.artist()).isNull();
        assertThat(submissions.findById(sid).orElseThrow().getStatus()).isEqualTo(SubmissionStatus.REJECTED);
        assertThat(artists.count()).isZero();
    }

    @Test
    void aCopyFailureOnApprovalPutsItBackToPendingAndCleansUp() throws Exception {
        String sid = JSON.readTree(submit(freshIp(), fullPainter()).getResponseBody()).get("id").asString();
        AtomicInteger copies = new AtomicInteger();
        List<String> copiedTo = new ArrayList<>();
        doAnswer(inv -> {
            if (copies.incrementAndGet() == 7) {
                throw SdkClientException.create("S3 unavailable");
            }
            copiedTo.add(inv.getArgument(1));
            return inv.callRealMethod();
        }).when(storage).copy(anyString(), anyString());

        assertThatThrownBy(() -> moderation.decide(sid, Verdict.YES, ADMIN)).isInstanceOf(SdkClientException.class);

        Submission reverted = submissions.findById(sid).orElseThrow();
        assertThat(reverted.getStatus()).isEqualTo(SubmissionStatus.PENDING);
        assertThat(reverted.getModerationLog().getLast().action()).isEqualTo(ModerationAction.FAILED);
        assertThat(artists.count()).isZero();
        assertThat(copiedTo).hasSize(6);
        for (String key : copiedTo) {
            assertThatThrownBy(() -> storage.get(key)).as(key).isInstanceOf(NoSuchKeyException.class);
        }

        doCallRealMethod().when(storage).copy(anyString(), anyString());
        assertThat(moderation.decide(sid, Verdict.YES, ADMIN).artist().getWorks()).hasSize(3);
    }
}
