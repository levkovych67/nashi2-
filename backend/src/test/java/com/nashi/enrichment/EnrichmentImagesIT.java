package com.nashi.enrichment;

import com.nashi.api.NotFoundException;
import com.nashi.artist.Artist;
import com.nashi.artist.ArtistRepository;
import com.nashi.artist.ArtistSource;
import com.nashi.artist.ArtistStatus;
import com.nashi.artist.ImageAsset;
import com.nashi.artist.ImageCredit;
import com.nashi.artist.LifeDates;
import com.nashi.artist.MusicianKind;
import com.nashi.artist.Origin;
import com.nashi.artist.OriginBasis;
import com.nashi.artist.PinPrecision;
import com.nashi.enrichment.EnrichmentInput.ImageInput;
import com.nashi.enrichment.EnrichmentResult.SkipReason;
import com.nashi.enrichment.EnrichmentResult.SkippedImage;
import com.nashi.geo.Region;
import com.nashi.media.FileStorage;
import com.nashi.media.ImageFormat;
import com.nashi.support.MongoIT;
import com.nashi.support.OpenApiContract;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import org.bson.types.ObjectId;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.mongodb.core.geo.GeoJsonPoint;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.client.EntityExchangeResult;
import org.springframework.test.web.servlet.client.RestTestClient;
import software.amazon.awssdk.services.s3.model.NoSuchKeyException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Freely licensed enrichment photos stored in MinIO, the rest linked (D-72). The photos come from a local HTTP
 * server: the test profile allows storing from {@code 127.0.0.1} only (production: {@code upload.wikimedia.org}), so
 * no test reaches a live host. The admin API takes {@code https} photo URLs only, and the local server speaks plain
 * {@code http}, so these tests call {@link EnrichmentService} itself, as the controller does once the input is valid.
 */
class EnrichmentImagesIT extends MongoIT {

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final long SIXTEEN_MB = 16L * 1024 * 1024;

    @Autowired
    private EnrichmentService service;
    @Autowired
    private ArtistRepository artists;
    @Autowired
    private FileStorage storage;
    @Autowired
    private RestTestClient http;
    @Value("${nashi.http.user-agent}")
    private String userAgent;

    private HttpServer server;
    private ExecutorService serverThreads;
    private final Map<String, AtomicInteger> hits = new ConcurrentHashMap<>();
    private final List<String> userAgents = new CopyOnWriteArrayList<>();
    private final List<String> artistIds = new ArrayList<>();

    @BeforeEach
    void startServer() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        serverThreads = Executors.newCachedThreadPool();
        server.setExecutor(serverThreads);
        server.start();
    }

    @AfterEach
    void stopServer() {
        server.stop(0);
        serverThreads.shutdownNow();
        artistIds.forEach(artists::deleteById);
    }

    // -- the photo server ---------------------------------------------------------------------------------------

    private String url(String path) {
        return "http://127.0.0.1:" + server.getAddress().getPort() + path;
    }

    private int hits(String path) {
        AtomicInteger n = hits.get(path);
        return n == null ? 0 : n.get();
    }

    private void count(HttpExchange exchange) {
        hits.computeIfAbsent(exchange.getRequestURI().getPath(), p -> new AtomicInteger()).incrementAndGet();
        userAgents.add(exchange.getRequestHeaders().getFirst("User-Agent"));
    }

    private void serve(String path, int status, String contentType, byte[] body) {
        server.createContext(path, exchange -> {
            count(exchange);
            exchange.getResponseHeaders().add("Content-Type", contentType);
            exchange.sendResponseHeaders(status, body.length == 0 ? -1 : body.length);
            try (OutputStream out = exchange.getResponseBody()) {
                out.write(body);
            }
        });
    }

    private void servePhoto(String path) {
        serve(path, 200, "image/jpeg", jpeg());
    }

    /** 16 MB that start like a JPEG, sent chunked (no Content-Length) or with its length declared up front. */
    private void serveHuge(String path, boolean declareLength) {
        server.createContext(path, exchange -> {
            count(exchange);
            exchange.getResponseHeaders().add("Content-Type", "image/jpeg");
            exchange.sendResponseHeaders(200, declareLength ? SIXTEEN_MB : 0);
            byte[] chunk = new byte[64 * 1024];
            chunk[0] = (byte) 0xFF;
            chunk[1] = (byte) 0xD8;
            chunk[2] = (byte) 0xFF;
            try (OutputStream out = exchange.getResponseBody()) {
                for (long sent = 0; sent < SIXTEEN_MB; sent += chunk.length) {
                    out.write(chunk);
                    chunk[0] = 0;
                }
            } catch (IOException e) {
                // the client hung up at its limit
            }
        });
    }

    private static byte[] jpeg() {
        try (InputStream in = EnrichmentImagesIT.class.getResourceAsStream("/images/tiny.jpg")) {
            return in.readAllBytes();
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    // -- fixtures -----------------------------------------------------------------------------------------------

    private Artist save() {
        String id = new ObjectId().toHexString();
        artistIds.add(id);
        return artists.save(Artist.builder().id(id).slug("photos-" + id).name("Гурт " + id)
                .kind(MusicianKind.BAND).status(ArtistStatus.PUBLISHED).source(ArtistSource.WIKIPEDIA)
                .summary("Опис з Вікіпедії")
                .dates(new LifeDates(null, null, "2001", null))
                .origin(new Origin("Q36036", "Львів", Region.LVIV, OriginBasis.FORMATION, PinPrecision.CITY,
                        new GeoJsonPoint(24.03, 49.84)))
                .pin(new GeoJsonPoint(24.01, 49.83))
                .publishedAt(Instant.parse("2026-01-01T00:00:00Z"))
                .build());
    }

    private static String sourceUrl(String path) {
        return "https://commons.wikimedia.org/wiki/File:" + path.substring(1);
    }

    private ImageInput photo(String path, String license) {
        return new ImageInput(url(path), null, "Гурт на сцені",
                new ImageCredit("Автор", license, null, sourceUrl(path)), true);
    }

    private ImageInput photo(String path) {
        return photo(path, "CC BY-SA 4.0");
    }

    private EnrichmentResult put(Artist artist, ImageInput... photos) {
        return service.apply(artist.getId(), EnrichmentValidatorTest.valid().images(List.of(photos)).build());
    }

    /** {@code artists/{id}/e-{first 16 hex of sha256(sourceUrl)}.jpg}, computed here independently. */
    private static String key(Artist artist, String path) {
        return "artists/" + artist.getId() + "/e-" + sha256(sourceUrl(path)).substring(0, 16) + ".jpg";
    }

    private static String thumbKey(Artist artist, String path) {
        return key(artist, path).replace(".jpg", "-thumb.jpg");
    }

    private static String sha256(String s) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(s.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private void assertStoredJpeg(String key) {
        assertThat(ImageFormat.sniff(storage.get(key))).contains(ImageFormat.JPEG);
    }

    private void assertMissing(String key) {
        assertThatThrownBy(() -> storage.get(key)).isInstanceOf(NoSuchKeyException.class);
    }

    private List<ImageAsset> storedImages(Artist artist) {
        return artists.findById(artist.getId()).orElseThrow().getEnrichment().images();
    }

    private static ImageAsset link(ImageInput i) {
        return new ImageAsset(null, i.url(), null, i.thumbUrl() != null ? i.thumbUrl() : i.url(), i.alt(), i.credit());
    }

    // -- stored -------------------------------------------------------------------------------------------------

    @Test
    void freelyLicensedPhotoFromAnAllowedHostIsStoredWithItsThumbnail() throws IOException {
        servePhoto("/band.jpg");
        Artist artist = save();
        ImageInput photo = photo("/band.jpg");

        EnrichmentResult result = put(artist, photo);

        assertThat(result.storedImages()).isEqualTo(1);
        assertThat(result.linkedImages()).isZero();
        assertThat(result.skippedImages()).isEmpty();
        String key = key(artist, "/band.jpg");
        String thumbKey = thumbKey(artist, "/band.jpg");
        assertStoredJpeg(key);
        assertStoredJpeg(thumbKey);
        BufferedImage thumb = ImageIO.read(new ByteArrayInputStream(storage.get(thumbKey)));
        assertThat(thumb.getWidth()).isEqualTo(thumb.getHeight()).isEqualTo(200);
        // the credit stays with the stored copy: it is how the next PUT recognises the photo
        assertThat(storedImages(artist)).containsExactly(
                new ImageAsset(key, null, thumbKey, null, photo.alt(), photo.credit()));
        assertThat(userAgents).containsExactly(userAgent);

        EntityExchangeResult<byte[]> details = http.get().uri("/api/v2/musicians/" + artist.getSlug()).exchange()
                .returnResult(byte[].class);
        assertThat(details.getStatus()).isEqualTo(HttpStatus.OK);
        OpenApiContract.assertResponse("getMusician", details);
        JsonNode image = JSON.readTree(details.getResponseBody()).get("images").get(0);
        assertThat(image.get("url").asString()).isEqualTo(storage.publicUrl(key));
        assertThat(image.get("thumbUrl").asString()).isEqualTo(storage.publicUrl(thumbKey));
        assertThat(image.get("credit").get("sourceUrl").asString()).isEqualTo(sourceUrl("/band.jpg"));
    }

    @Test
    void aRepeatedPutReusesTheStoredPhotoWithoutDownloadingItAgain() {
        servePhoto("/band.jpg");
        Artist artist = save();
        put(artist, photo("/band.jpg"));

        // the same photo, its caption corrected
        ImageInput again = new ImageInput(url("/band.jpg"), null, "Гурт на сцені, 2005", photo("/band.jpg").credit(),
                true);
        EnrichmentResult result = put(artist, again);

        assertThat(hits("/band.jpg")).isEqualTo(1);
        assertThat(result.storedImages()).isEqualTo(1);
        assertThat(result.skippedImages()).isEmpty();
        assertThat(storedImages(artist)).containsExactly(new ImageAsset(key(artist, "/band.jpg"), null,
                thumbKey(artist, "/band.jpg"), null, "Гурт на сцені, 2005", again.credit()));
        assertStoredJpeg(key(artist, "/band.jpg"));
        assertStoredJpeg(thumbKey(artist, "/band.jpg"));
    }

    @Test
    void aPutWithoutThePhotoDeletesBothKeys() {
        servePhoto("/old.jpg");
        servePhoto("/new.jpg");
        Artist artist = save();
        put(artist, photo("/old.jpg"));
        assertStoredJpeg(key(artist, "/old.jpg"));

        EnrichmentResult result = put(artist, photo("/new.jpg"));

        assertThat(result.storedImages()).isEqualTo(1);
        assertMissing(key(artist, "/old.jpg"));
        assertMissing(thumbKey(artist, "/old.jpg"));
        assertStoredJpeg(key(artist, "/new.jpg"));
        assertStoredJpeg(thumbKey(artist, "/new.jpg"));

        put(artist);

        assertMissing(key(artist, "/new.jpg"));
        assertMissing(thumbKey(artist, "/new.jpg"));
    }

    @Test
    void deletingTheEnrichmentDeletesItsStoredPhotos() {
        servePhoto("/band.jpg");
        Artist artist = save();
        put(artist, photo("/band.jpg"));
        assertStoredJpeg(key(artist, "/band.jpg"));

        service.remove(artist.getId());

        assertThat(artists.findById(artist.getId()).orElseThrow().getEnrichment()).isNull();
        assertMissing(key(artist, "/band.jpg"));
        assertMissing(thumbKey(artist, "/band.jpg"));
    }

    @Test
    void photosStoredForAWriteThatFailsAreDeletedAndThePreviousOnesKept() {
        servePhoto("/old.jpg");
        Artist artist = save();
        put(artist, photo("/old.jpg"));
        // the artist is deleted while the new photo downloads: the write after the download finds no artist
        server.createContext("/new.jpg", exchange -> {
            artists.deleteById(artist.getId());
            count(exchange);
            byte[] body = jpeg();
            exchange.sendResponseHeaders(200, body.length);
            try (OutputStream out = exchange.getResponseBody()) {
                out.write(body);
            }
        });

        assertThatThrownBy(() -> put(artist, photo("/new.jpg"))).isInstanceOf(NotFoundException.class);

        assertThat(hits("/new.jpg")).isEqualTo(1);
        assertMissing(key(artist, "/new.jpg"));
        assertMissing(thumbKey(artist, "/new.jpg"));
        // nothing was replaced, so nothing of the previous enrichment is deleted
        assertStoredJpeg(key(artist, "/old.jpg"));
        assertStoredJpeg(thumbKey(artist, "/old.jpg"));
        storage.delete(key(artist, "/old.jpg"));
        storage.delete(thumbKey(artist, "/old.jpg"));
    }

    // -- linked -------------------------------------------------------------------------------------------------

    @Test
    void photoNotAskedToBeStoredIsALink() {
        servePhoto("/band.jpg");
        Artist artist = save();
        ImageInput withThumb = new ImageInput(url("/band.jpg"), url("/band-thumb.jpg"), "Гурт",
                photo("/band.jpg").credit(), false);
        ImageInput withoutThumb = new ImageInput("https://band.example/photo.jpg", null, "Гурт",
                new ImageCredit(null, "All rights reserved", null, "https://band.example/press"), false);

        EnrichmentResult result = put(artist, withThumb, withoutThumb);

        assertThat(result.storedImages()).isZero();
        assertThat(result.linkedImages()).isEqualTo(2);
        assertThat(result.skippedImages()).isEmpty();
        assertThat(storedImages(artist)).containsExactly(link(withThumb), link(withoutThumb));
        assertThat(hits).isEmpty();
    }

    @Test
    void nonCommercialLicenseStaysALinkAndIsReported() {
        servePhoto("/band.jpg");
        Artist artist = save();
        ImageInput photo = photo("/band.jpg", "CC BY-NC 4.0");

        EnrichmentResult result = put(artist, photo);

        assertThat(result.storedImages()).isZero();
        assertThat(result.linkedImages()).isEqualTo(1);
        assertThat(result.skippedImages()).containsExactly(
                new SkippedImage(photo.url(), SkipReason.NOT_FREE_LICENSE));
        assertThat(storedImages(artist)).containsExactly(link(photo));
        assertThat(hits).isEmpty();
    }

    @Test
    void photoFromAHostNotAllowedStaysALinkAndIsReported() {
        servePhoto("/band.jpg");
        Artist artist = save();
        // the same server under a name that is not on the list
        ImageInput photo = new ImageInput("http://localhost:" + server.getAddress().getPort() + "/band.jpg", null,
                "Гурт", photo("/band.jpg").credit(), true);

        EnrichmentResult result = put(artist, photo);

        assertThat(result.storedImages()).isZero();
        assertThat(result.linkedImages()).isEqualTo(1);
        assertThat(result.skippedImages()).containsExactly(
                new SkippedImage(photo.url(), SkipReason.HOST_NOT_ALLOWED));
        assertThat(storedImages(artist)).containsExactly(link(photo));
        assertThat(hits).isEmpty();
    }

    // -- skipped ------------------------------------------------------------------------------------------------

    @Test
    void photoOver15MbIsSkippedWhetherItsLengthIsDeclaredOrNot() {
        serveHuge("/chunked.jpg", false);
        serveHuge("/declared.jpg", true);
        Artist artist = save();
        ImageInput chunked = photo("/chunked.jpg");
        ImageInput declared = photo("/declared.jpg");

        EnrichmentResult result = put(artist, chunked, declared);

        assertThat(result.storedImages()).isZero();
        assertThat(result.linkedImages()).isZero();
        assertThat(result.skippedImages()).containsExactly(
                new SkippedImage(chunked.url(), SkipReason.TOO_LARGE),
                new SkippedImage(declared.url(), SkipReason.TOO_LARGE));
        assertThat(storedImages(artist)).isEmpty();
        assertMissing(key(artist, "/chunked.jpg"));
        assertMissing(key(artist, "/declared.jpg"));
    }

    @Test
    void htmlInsteadOfAnImageIsSkippedWhateverItsContentType() {
        // the declared type is not trusted: the bytes are
        serve("/page.jpg", 200, "image/jpeg",
                "<!doctype html><html><body>Not found</body></html>".getBytes(StandardCharsets.UTF_8));
        Artist artist = save();
        ImageInput photo = photo("/page.jpg");

        EnrichmentResult result = put(artist, photo);

        assertThat(result.storedImages()).isZero();
        assertThat(result.skippedImages()).containsExactly(new SkippedImage(photo.url(), SkipReason.NOT_AN_IMAGE));
        assertThat(storedImages(artist)).isEmpty();
        assertMissing(key(artist, "/page.jpg"));
    }

    @Test
    void aMissingPhotoIsSkippedAndTheOthersAreStored() {
        serve("/missing.jpg", 404, "text/plain", "Not Found".getBytes(StandardCharsets.UTF_8));
        servePhoto("/band.jpg");
        Artist artist = save();
        ImageInput missing = photo("/missing.jpg");
        ImageInput band = photo("/band.jpg");
        ImageInput linked = new ImageInput("https://band.example/photo.jpg", null, "Гурт",
                new ImageCredit(null, null, null, "https://band.example/press"), false);

        EnrichmentResult result = put(artist, missing, band, linked);

        assertThat(result.storedImages()).isEqualTo(1);
        assertThat(result.linkedImages()).isEqualTo(1);
        assertThat(result.skippedImages()).containsExactly(
                new SkippedImage(missing.url(), SkipReason.DOWNLOAD_FAILED));
        assertThat(storedImages(artist)).containsExactly(
                new ImageAsset(key(artist, "/band.jpg"), null, thumbKey(artist, "/band.jpg"), null, band.alt(),
                        band.credit()),
                link(linked));
        assertStoredJpeg(key(artist, "/band.jpg"));
        assertMissing(key(artist, "/missing.jpg"));
    }
}
