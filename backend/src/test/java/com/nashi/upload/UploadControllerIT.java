package com.nashi.upload;

import com.nashi.jobs.JobKind;
import com.nashi.jobs.JobRun;
import com.nashi.media.FileStorage;
import com.nashi.support.MongoIT;
import com.nashi.support.OpenApiContract;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.BufferingClientHttpRequestFactory;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.http.client.MultipartBodyBuilder;
import org.springframework.test.web.servlet.client.EntityExchangeResult;
import org.springframework.test.web.servlet.client.RestTestClient;
import software.amazon.awssdk.services.s3.model.NoSuchKeyException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URISyntaxException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class UploadControllerIT extends MongoIT {

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final AtomicInteger IP_SEQ = new AtomicInteger();

    @LocalServerPort
    private int port;
    private RestTestClient http;
    @Autowired
    private MongoTemplate mongo;
    @Autowired
    private FileStorage storage;
    @Autowired
    private UploadCleanupJob cleanupJob;

    private final List<String> keys = new ArrayList<>();

    @BeforeEach
    void setUp() {
        // buffered, so every request declares its Content-Length; the JDK client does not re-send a 429
        http = RestTestClient.bindToServer(new BufferingClientHttpRequestFactory(new JdkClientHttpRequestFactory()))
                .baseUrl("http://localhost:" + port).build();
        mongo.remove(new Query(), Upload.class);
    }

    @AfterEach
    void removeFiles() {
        mongo.findAll(Upload.class).forEach(u -> u.getKeys().forEach(keys::add));
        keys.forEach(storage::delete);
        mongo.remove(new Query(), Upload.class);
    }

    private static String freshIp() {
        int n = IP_SEQ.incrementAndGet();
        return "10.21." + (n / 250) + "." + (n % 250 + 1);
    }

    static byte[] image(String name) throws IOException, URISyntaxException {
        return Files.readAllBytes(Path.of(UploadControllerIT.class.getResource("/images/" + name).toURI()));
    }

    private EntityExchangeResult<byte[]> upload(String ip, String purpose, String filename, byte[] bytes) {
        MultipartBodyBuilder body = new MultipartBodyBuilder();
        body.part("file", new ByteArrayResource(bytes) {
            @Override
            public String getFilename() {
                return filename;
            }
        });
        body.part("purpose", purpose);
        return http.post().uri("/api/v2/uploads")
                .header("X-Forwarded-For", ip)
                .contentType(MediaType.MULTIPART_FORM_DATA)
                .body(body.build())
                .exchange().returnResult(byte[].class);
    }

    private static JsonNode body(EntityExchangeResult<byte[]> res) {
        return JSON.readTree(res.getResponseBody());
    }

    private static String field(EntityExchangeResult<byte[]> res) {
        return body(res).get("errors").get(0).get("field").asString();
    }

    @Test
    void storesAReEncodedImagePrivately() throws Exception {
        Instant before = Instant.now();
        var res = upload(freshIp(), "PORTRAIT", "C:\\Users\\me\\портрет.png", image("photo.png"));

        assertThat(res.getStatus()).isEqualTo(HttpStatus.CREATED);
        OpenApiContract.assertResponse("createUpload", res);
        JsonNode b = body(res);
        String id = b.get("uploadId").asString();
        assertThat(id).matches("^[A-Za-z0-9_-]{22}$");
        assertThat(b.get("kind").asString()).isEqualTo("IMAGE");
        assertThat(b.get("bytes").asLong()).isEqualTo(image("photo.png").length);
        assertThat(b.get("width").asInt()).isEqualTo(800);
        assertThat(b.get("height").asInt()).isEqualTo(600);
        assertThat(b.get("durationSec").isNull()).isTrue();
        assertThat(Instant.parse(b.get("expiresAt").asString())).isBetween(before.plus(Duration.ofHours(24)),
                Instant.now().plus(Duration.ofHours(24)));

        Upload stored = mongo.findById(id, Upload.class);
        assertThat(stored.getPurpose()).isEqualTo(UploadPurpose.PORTRAIT);
        assertThat(stored.getKey()).isEqualTo("uploads/" + id + "/image.jpg");
        assertThat(stored.getThumbKey()).isEqualTo("uploads/" + id + "/thumb.jpg");
        assertThat(stored.getKeys()).containsExactly(stored.getKey(), stored.getThumbKey());
        assertThat(stored.getContentType()).isEqualTo("image/jpeg");
        assertThat(stored.getSha256()).matches("^[0-9a-f]{64}$");
        assertThat(stored.getOriginalName()).isEqualTo("портрет.png");
        assertThat(stored.getIpHash()).matches("^[0-9a-f]{64}$");
        assertThat(stored.getClaimedBy()).isNull();
        BufferedImage full = ImageIO.read(new ByteArrayInputStream(storage.get(stored.getKey())));
        assertThat(full.getWidth()).isEqualTo(800);
        assertThat(storage.get(stored.getThumbKey())).startsWith((byte) 0xFF, (byte) 0xD8);
    }

    @Test
    void storesATrackWithoutItsTags() {
        var res = upload(freshIp(), "WORK_AUDIO", "song.mp3", AudioFixtures.resource("track-31s.mp3"));

        assertThat(res.getStatus()).isEqualTo(HttpStatus.CREATED);
        OpenApiContract.assertResponse("createUpload", res);
        JsonNode b = body(res);
        assertThat(b.get("kind").asString()).isEqualTo("AUDIO");
        assertThat(b.get("durationSec").asInt()).isEqualTo(31);
        assertThat(b.get("titleHint").asString()).isEqualTo("Тестовий трек");
        assertThat(b.get("width").isNull()).isTrue();
        Upload stored = mongo.findById(b.get("uploadId").asString(), Upload.class);
        assertThat(stored.getKey()).endsWith("/audio.mp3");
        assertThat(stored.getContentType()).isEqualTo("audio/mpeg");
        assertThat(stored.getThumbKey()).isNull();
        byte[] kept = storage.get(stored.getKey());
        assertThat(kept[0]).isEqualTo((byte) 0xFF);
        assertThat(kept.length).isLessThan(AudioFixtures.resource("track-31s.mp3").length);
    }

    @Test
    void anM4aNamedMp3IsTakenAsM4a() {
        var res = upload(freshIp(), "WORK_AUDIO", "song.mp3", AudioFixtures.resource("track-31s.m4a"));

        assertThat(res.getStatus()).isEqualTo(HttpStatus.CREATED);
        Upload stored = mongo.findById(body(res).get("uploadId").asString(), Upload.class);
        assertThat(stored.getKey()).endsWith("/audio.m4a");
        assertThat(stored.getContentType()).isEqualTo("audio/mp4");
    }

    @Test
    void aFileOfAnotherKindThanItsPurposeIs415() throws Exception {
        var pngAsTrack = upload(freshIp(), "WORK_AUDIO", "song.mp3", image("photo.png"));
        assertThat(pngAsTrack.getStatus()).isEqualTo(HttpStatus.UNSUPPORTED_MEDIA_TYPE);
        OpenApiContract.assertResponse("createUpload", pngAsTrack);
        assertThat(field(pngAsTrack)).isEqualTo("file");

        var trackAsPhoto = upload(freshIp(), "PHOTO", "photo.jpg", AudioFixtures.resource("track-31s.mp3"));
        assertThat(trackAsPhoto.getStatus()).isEqualTo(HttpStatus.UNSUPPORTED_MEDIA_TYPE);

        var pdf = upload(freshIp(), "WORK_IMAGE", "work.jpg", "%PDF-1.7 not an image".getBytes());
        assertThat(pdf.getStatus()).isEqualTo(HttpStatus.UNSUPPORTED_MEDIA_TYPE);
        assertThat(mongo.count(new Query(), Upload.class)).isZero();
    }

    @Test
    void tracksOutsideHalfAMinuteToTwelveMinutesAre400() {
        var shortTrack = upload(freshIp(), "WORK_AUDIO", "short.mp3", AudioFixtures.mp3(10));
        assertThat(shortTrack.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(field(shortTrack)).isEqualTo("file");

        var longTrack = upload(freshIp(), "WORK_AUDIO", "long.mp3", AudioFixtures.mp3(13 * 60));
        assertThat(longTrack.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
        OpenApiContract.assertResponse("createUpload", longTrack);

        var elevenMinutes = upload(freshIp(), "WORK_AUDIO", "ok.mp3", AudioFixtures.mp3(11 * 60));
        assertThat(elevenMinutes.getStatus()).isEqualTo(HttpStatus.CREATED);
    }

    @Test
    void imagesTooSmallOrOver40MegapixelsAreRefused() throws Exception {
        var small = upload(freshIp(), "PHOTO", "tiny.jpg", image("tiny.jpg"));
        assertThat(small.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(body(small).get("errors").get(0).get("message").asString()).contains("300 px");

        var huge = upload(freshIp(), "PHOTO", "huge.png", png(8000, 5001));
        assertThat(huge.getStatus()).isEqualTo(HttpStatus.UNSUPPORTED_MEDIA_TYPE);

        var big = upload(freshIp(), "PHOTO", "big.png", png(5000, 5000));
        assertThat(big.getStatus()).isEqualTo(HttpStatus.CREATED);
    }

    @Test
    void anImageOver10MbIs413() {
        byte[] bytes = new byte[10 * 1024 * 1024 + 1];
        bytes[0] = (byte) 0xFF;
        bytes[1] = (byte) 0xD8;
        bytes[2] = (byte) 0xFF;

        var res = upload(freshIp(), "PORTRAIT", "big.jpg", bytes);

        assertThat(res.getStatus()).isEqualTo(HttpStatus.CONTENT_TOO_LARGE);
        OpenApiContract.assertResponse("createUpload", res);
        assertThat(body(res).get("detail").asString()).isEqualTo("Зображення більше за 10 МБ");
    }

    @Test
    void emptyFilesAndUnknownPurposesAre400() throws Exception {
        var empty = upload(freshIp(), "PHOTO", "empty.jpg", new byte[0]);
        assertThat(empty.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(field(empty)).isEqualTo("file");

        var purpose = upload(freshIp(), "VIDEO", "photo.png", image("photo.png"));
        assertThat(purpose.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(field(purpose)).isEqualTo("purpose");
    }

    @Test
    void theFortyFirstUploadOfAnHourIs429() throws Exception {
        String ip = freshIp();
        for (int i = 0; i < 40; i++) {
            assertThat(upload(ip, "VIDEO", "x.png", new byte[] {1}).getStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
        }

        var res = upload(ip, "PHOTO", "photo.png", image("photo.png"));

        assertThat(res.getStatus()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
        OpenApiContract.assertResponse("createUpload", res);
        assertThat(Long.parseLong(res.getResponseHeaders().getFirst("Retry-After"))).isBetween(1L, 3600L);
    }

    @Test
    void tooManyUnclaimedBytesAre503() throws Exception {
        mongo.insert(Upload.builder().id("ffffffffffffffffffffff").purpose(UploadPurpose.WORK_AUDIO)
                .kind(UploadKind.AUDIO).bytes(5121L * 1024 * 1024).keys(List.of()).createdAt(Instant.now()).build());

        var res = upload(freshIp(), "PHOTO", "photo.png", image("photo.png"));

        assertThat(res.getStatus()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
        OpenApiContract.assertResponse("createUpload", res);
        assertThat(mongo.count(new Query(), Upload.class)).isEqualTo(1);
    }

    @Test
    void deleteRemovesAnUnclaimedUploadAndIsAlways204() throws Exception {
        String id = body(upload(freshIp(), "PHOTO", "photo.png", image("photo.png"))).get("uploadId").asString();
        Upload stored = mongo.findById(id, Upload.class);

        var res = http.delete().uri("/api/v2/uploads/" + id).exchange().returnResult(byte[].class);

        assertThat(res.getStatus()).isEqualTo(HttpStatus.NO_CONTENT);
        OpenApiContract.assertResponse("deleteUpload", res);
        assertThat(mongo.findById(id, Upload.class)).isNull();
        assertThatThrownBy(() -> storage.get(stored.getKey())).isInstanceOf(NoSuchKeyException.class);
        for (String unknown : List.of(id, "AAAAAAAAAAAAAAAAAAAAAA", "not-an-id")) {
            assertThat(http.delete().uri("/api/v2/uploads/" + unknown).exchange().returnResult(byte[].class)
                    .getStatus()).isEqualTo(HttpStatus.NO_CONTENT);
        }
    }

    @Test
    void deleteLeavesAClaimedUpload() throws Exception {
        String id = body(upload(freshIp(), "PHOTO", "photo.png", image("photo.png"))).get("uploadId").asString();
        mongo.updateFirst(Query.query(Criteria.where("_id").is(id)),
                org.springframework.data.mongodb.core.query.Update.update("claimedBy", "sub1"), Upload.class);

        http.delete().uri("/api/v2/uploads/" + id).exchange().expectStatus().isNoContent();

        assertThat(mongo.findById(id, Upload.class)).isNotNull();
    }

    @Test
    void theCleanupRemovesUploadsOlderThanADay() throws Exception {
        String fresh = body(upload(freshIp(), "PHOTO", "photo.png", image("photo.png"))).get("uploadId").asString();
        String orphanKey = "uploads/BBBBBBBBBBBBBBBBBBBBBB/image.jpg";
        storage.put(orphanKey, image("tiny.jpg"), "image/jpeg");
        keys.add(orphanKey);
        mongo.insert(Upload.builder().id("BBBBBBBBBBBBBBBBBBBBBB").purpose(UploadPurpose.PHOTO).kind(UploadKind.IMAGE)
                .key(orphanKey).keys(List.of(orphanKey)).bytes(10)
                .createdAt(Instant.now().minus(Duration.ofHours(25))).build());
        mongo.insert(Upload.builder().id("CCCCCCCCCCCCCCCCCCCCCC").purpose(UploadPurpose.PHOTO).kind(UploadKind.IMAGE)
                .keys(List.of("uploads/CCCCCCCCCCCCCCCCCCCCCC/image.jpg")).bytes(10).claimedBy("sub1")
                .createdAt(Instant.now().minus(Duration.ofHours(30))).build());

        assertThat(cleanupJob.run()).isEqualTo(2);

        assertThat(mongo.findById("BBBBBBBBBBBBBBBBBBBBBB", Upload.class)).isNull();
        assertThat(mongo.findById("CCCCCCCCCCCCCCCCCCCCCC", Upload.class)).isNull();
        assertThatThrownBy(() -> storage.get(orphanKey)).isInstanceOf(NoSuchKeyException.class);
        assertThat(mongo.findById(fresh, Upload.class)).isNotNull();
        JobRun run = mongo.findOne(Query.query(Criteria.where("job").is(JobKind.UPLOAD_CLEANUP))
                .with(org.springframework.data.domain.Sort.by(org.springframework.data.domain.Sort.Direction.DESC,
                        "startedAt")).limit(1), JobRun.class);
        assertThat(run.getReport()).containsEntry("removed", 2).containsEntry("orphans", 1);
        assertThat(cleanupJob.run()).isZero();
    }

    private static byte[] png(int width, int height) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(width, height, BufferedImage.TYPE_BYTE_BINARY), "png", out);
        return out.toByteArray();
    }
}
