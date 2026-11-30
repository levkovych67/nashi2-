package com.nashi.media;

import com.mongodb.client.model.Filters;
import com.mongodb.client.model.Updates;
import com.nashi.artist.Artist;
import com.nashi.artist.ArtistChangedEvent;
import com.nashi.artist.ArtistRepository;
import com.nashi.artist.ArtistStatus;
import com.nashi.artist.ImageAsset;
import com.nashi.enrichment.ArtistEnrichment;
import com.nashi.geo.Region;
import com.nashi.map.MapPin;
import com.nashi.map.MapService;
import com.nashi.support.MongoIT;
import com.nashi.support.RecordedEvents;
import org.bson.Document;
import org.bson.types.ObjectId;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationContext;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.scheduling.config.TaskManagementConfigUtils;
import software.amazon.awssdk.services.s3.model.NoSuchKeyException;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;

import static com.nashi.map.MapFixtures.artist;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;

/**
 * {@link AvatarBackfillJob} on MongoDB and MinIO. The database is shared by all ITs, so every test starts without
 * artists; the photos are real JPEGs made by {@link ImageProcessor} like an upload's.
 */
class AvatarBackfillJobIT extends MongoIT {

    private static final Instant LONG_AGO = Instant.parse("2026-01-01T00:00:00Z");

    @Autowired
    private AvatarBackfillJob job;
    @Autowired
    private ArtistRepository artists;
    @Autowired
    private MongoTemplate mongo;
    @Autowired
    private FileStorage storage;
    @Autowired
    private ImageProcessor processor;
    @Autowired
    private MapService map;
    @Autowired
    private RecordedEvents recorded;
    @Autowired
    private ApplicationEventPublisher events;
    @Autowired
    private Clock clock;
    @Autowired
    private ApplicationContext context;

    private final List<String> createdKeys = new ArrayList<>();
    private ProcessedImage photo;

    @BeforeEach
    void setUp() throws IOException {
        artists.deleteAll();
        photo = processor.process(fixture("rotated-gps.jpg"), "images[0]");
        recorded.clear();
    }

    @AfterEach
    void tearDown() {
        createdKeys.forEach(storage::delete);
        artists.deleteAll();
    }

    // -- fixtures -----------------------------------------------------------------------------------------------

    private static byte[] fixture(String name) throws IOException {
        try (InputStream in = AvatarBackfillJobIT.class.getResourceAsStream("/images/" + name)) {
            return in.readAllBytes();
        }
    }

    private void put(String key, byte[] bytes) {
        storage.put(key, bytes, "image/jpeg");
        createdKeys.add(key);
    }

    /** A photo stored as an upload is: the 1600 px JPEG and its 400 px square thumbnail. */
    private ImageAsset stored(String id, String name) {
        String key = "artists/" + id + "/" + name + ".jpg";
        String thumbKey = "artists/" + id + "/" + name + "-thumb.jpg";
        put(key, photo.full());
        put(thumbKey, photo.thumb());
        createdKeys.add(AvatarBackfillJob.avatarKey(thumbKey));
        return new ImageAsset(key, null, thumbKey, null, "Фото", null);
    }

    private static ImageAsset commons() {
        return new ImageAsset(null, "https://upload.wikimedia.org/a.jpg", null,
                "https://upload.wikimedia.org/thumb/a.jpg", "Фото", null);
    }

    private static ArtistEnrichment enrichment(ImageAsset photo) {
        return new ArtistEnrichment(null, null, null, List.of(photo), null, null, null, null, null, null, null);
    }

    /** A published artist on the map; {@code updatedAt} is set back, so a change of it shows. */
    private Artist save(String id, Artist.ArtistBuilder builder) {
        artists.save(builder.id(id).build());
        mongo.getCollection("artists").updateOne(Filters.eq("_id", new ObjectId(id)),
                Updates.set("updatedAt", Date.from(LONG_AGO)));
        return artists.findById(id).orElseThrow();
    }

    private static Artist.ArtistBuilder onMap(String slug) {
        return artist(slug, Region.LVIV, "Q36036", "Львів");
    }

    private static String newId() {
        return new ObjectId().toHexString();
    }

    private Artist reload(String id) {
        return artists.findById(id).orElseThrow();
    }

    private BufferedImage avatarAt(String key) throws IOException {
        byte[] bytes = storage.get(key);
        assertThat(ImageFormat.sniff(bytes)).contains(ImageFormat.JPEG);
        assertThat(bytes.length).isLessThan(8 * 1024);
        return ImageIO.read(new ByteArrayInputStream(bytes));
    }

    private void assertMissing(String key) {
        assertThatThrownBy(() -> storage.get(key)).isInstanceOf(NoSuchKeyException.class);
    }

    /** How many artists the job's query selects (the job also checks each one, so a loose query would hide here). */
    private long selected() {
        return mongo.getCollection("artists").countDocuments(AvatarBackfillJob.NEEDS_AVATAR);
    }

    private List<Object> artistChanges() {
        return recorded.artistEvents().stream().filter(e -> e instanceof ArtistChangedEvent).toList();
    }

    // -- tests --------------------------------------------------------------------------------------------------

    @Test
    void schedulingIsOffInTheTestProfile() {
        assertThat(context.containsBean(TaskManagementConfigUtils.SCHEDULED_ANNOTATION_PROCESSOR_BEAN_NAME)).isFalse();
    }

    @Test
    void wikipediaAndEnrichmentPortraitsGetTheirAvatarAndThePinsShowIt() throws IOException {
        String wikiId = newId();
        String enrichedId = newId();
        String fullOnlyId = newId();
        ImageAsset wikiPhoto = stored(wikiId, "0");
        ImageAsset enrichedPhoto = stored(enrichedId, "e-0123456789abcdef");
        ImageAsset fullOnly = new ImageAsset(stored(fullOnlyId, "0").key(), null, null, null, "Фото", null);
        createdKeys.add("artists/" + fullOnlyId + "/0_a96.jpg");
        Artist wiki = save(wikiId, onMap("wiki").images(List.of(wikiPhoto, commons())));
        save(enrichedId, onMap("enriched").enrichment(enrichment(enrichedPhoto)));
        save(fullOnlyId, onMap("full-only").images(List.of(fullOnly)));
        events.publishEvent(new ArtistChangedEvent("any"));
        String versionBefore = map.snapshot().version();
        recorded.clear();
        assertThat(selected()).isEqualTo(3);

        AvatarBackfillJob.Report report = job.run();

        assertThat(report).isEqualTo(new AvatarBackfillJob.Report(3, 0, 0));
        assertThat(selected()).isZero();
        String wikiAvatar = "artists/" + wikiId + "/0-thumb_a96.jpg";
        String enrichedAvatar = "artists/" + enrichedId + "/e-0123456789abcdef-thumb_a96.jpg";
        String fullOnlyAvatar = "artists/" + fullOnlyId + "/0_a96.jpg";
        Artist wikiAfter = reload(wikiId);
        assertThat(wikiAfter.getImages()).containsExactly(new ImageAsset(wikiPhoto.key(), null, wikiPhoto.thumbKey(),
                null, "Фото", null, wikiAvatar), commons());
        assertThat(wikiAfter.getUpdatedAt()).isAfter(LONG_AGO);
        assertThat(wikiAfter.getVersion()).isEqualTo(wiki.getVersion());
        assertThat(reload(enrichedId).getEnrichment().images()).extracting(ImageAsset::avatarKey)
                .containsExactly(enrichedAvatar);
        assertThat(reload(fullOnlyId).getImages()).extracting(ImageAsset::avatarKey).containsExactly(fullOnlyAvatar);

        BufferedImage square = avatarAt(wikiAvatar);
        assertThat(square.getWidth()).isEqualTo(96);
        assertThat(square.getHeight()).isEqualTo(96);
        assertThat(avatarAt(enrichedAvatar).getWidth()).isEqualTo(96);
        // made from the 1200x1600 photo itself: the shorter side is 96, nothing cropped
        BufferedImage portrait = avatarAt(fullOnlyAvatar);
        assertThat(portrait.getWidth()).isEqualTo(96);
        assertThat(portrait.getHeight()).isEqualTo(128);

        // one batch, one event: the map is rebuilt with the avatars under a new version
        assertThat(artistChanges()).hasSize(1);
        assertThat(map.snapshot().version()).isNotEqualTo(versionBefore);
        assertThat(map.snapshot().pins()).extracting(MapPin::slug, MapPin::thumbUrl).containsExactlyInAnyOrder(
                tuple("wiki", storage.publicUrl(wikiAvatar)),
                tuple("enriched", storage.publicUrl(enrichedAvatar)),
                tuple("full-only", storage.publicUrl(fullOnlyAvatar)));
    }

    @Test
    void externalPortraitsHiddenArtistsAndArtistsWithoutPhotosAreLeftAlone() {
        String externalId = newId();
        String hiddenId = newId();
        ImageAsset enrichedPhoto = stored(externalId, "e-0123456789abcdef");
        // the pin shows the Commons photo, not the stored enrichment one
        save(externalId, onMap("external").images(List.of(commons())).enrichment(enrichment(enrichedPhoto)));
        save(hiddenId, onMap("hidden").status(ArtistStatus.HIDDEN).images(List.of(stored(hiddenId, "0"))));
        save(newId(), onMap("bare"));
        save(newId(), onMap("empty").images(List.of()));

        assertThat(selected()).isZero();
        assertThat(job.run()).isEqualTo(new AvatarBackfillJob.Report(0, 0, 0));

        assertThat(reload(externalId).getImages()).containsExactly(commons());
        assertThat(reload(externalId).getEnrichment().images()).containsExactly(enrichedPhoto);
        assertThat(reload(externalId).getUpdatedAt()).isEqualTo(LONG_AGO);
        assertThat(reload(hiddenId).getImages()).extracting(ImageAsset::avatarKey).containsOnlyNulls();
        assertMissing(AvatarBackfillJob.avatarKey(enrichedPhoto.thumbKey()));
        assertMissing("artists/" + hiddenId + "/0-thumb_a96.jpg");
        assertThat(artistChanges()).isEmpty();
    }

    @Test
    void aPhotoReplacedWhileItsAvatarIsMadeKeepsNoneAndTheNextRunMakesItsOwn() throws IOException {
        String id = newId();
        ImageAsset old = stored(id, "0");
        save(id, onMap("racing").images(List.of(old)));
        ImageAsset replacement = stored(id, "1");
        // a moderator replaces the photo while the job reads the old one
        FileStorage racing = new FileStorage() {
            public void put(String key, byte[] bytes, String contentType) {
                storage.put(key, bytes, contentType);
            }

            public byte[] get(String key) {
                byte[] bytes = storage.get(key);
                mongo.getCollection("artists").updateOne(Filters.eq("_id", new ObjectId(id)),
                        Updates.set("images.0", new Document("key", replacement.key())
                                .append("thumbKey", replacement.thumbKey()).append("alt", "Фото")));
                return bytes;
            }

            public void copy(String fromKey, String toKey) {
                storage.copy(fromKey, toKey);
            }

            public void delete(String key) {
                storage.delete(key);
            }

            public String publicUrl(String key) {
                return storage.publicUrl(key);
            }
        };
        AvatarBackfillJob racingJob = new AvatarBackfillJob(mongo, racing, processor, events, clock, 500);

        assertThat(racingJob.run()).isEqualTo(new AvatarBackfillJob.Report(0, 1, 0));

        assertThat(reload(id).getImages()).containsExactly(replacement);
        assertThat(reload(id).getUpdatedAt()).isEqualTo(LONG_AGO);
        assertMissing("artists/" + id + "/0-thumb_a96.jpg");
        assertThat(artistChanges()).isEmpty();

        assertThat(job.run()).isEqualTo(new AvatarBackfillJob.Report(1, 0, 0));
        assertThat(reload(id).getImages()).extracting(ImageAsset::avatarKey)
                .containsExactly("artists/" + id + "/1-thumb_a96.jpg");
        assertThat(avatarAt("artists/" + id + "/1-thumb_a96.jpg").getWidth()).isEqualTo(96);
    }

    @Test
    void aSecondRunChangesNothing() {
        String id = newId();
        save(id, onMap("twice").images(List.of(stored(id, "0"))));
        assertThat(job.run().made()).isEqualTo(1);
        Artist once = reload(id);
        byte[] avatar = storage.get("artists/" + id + "/0-thumb_a96.jpg");
        recorded.clear();

        assertThat(job.run()).isEqualTo(new AvatarBackfillJob.Report(0, 0, 0));

        Artist twice = reload(id);
        assertThat(twice.getImages()).isEqualTo(once.getImages());
        assertThat(twice.getUpdatedAt()).isEqualTo(once.getUpdatedAt());
        assertThat(storage.get("artists/" + id + "/0-thumb_a96.jpg")).isEqualTo(avatar);
        assertThat(artistChanges()).isEmpty();
    }

    @Test
    void failedPhotosAreCountedOncePerRunAndEachBatchThatMadeAvatarsPublishesOneEvent() {
        String missingId = newId();
        String brokenId = newId();
        String[] goodIds = {newId(), newId(), newId()};
        // the thumbnail object is gone, or is not an image
        save(missingId, onMap("missing").images(List.of(new ImageAsset(null, null,
                "artists/" + missingId + "/0-thumb.jpg", null, "Фото", null))));
        put("artists/" + brokenId + "/0-thumb.jpg", "not an image".getBytes(StandardCharsets.UTF_8));
        save(brokenId, onMap("broken").images(List.of(new ImageAsset(null, null,
                "artists/" + brokenId + "/0-thumb.jpg", null, "Фото", null))));
        for (String id : goodIds) {
            save(id, onMap("good-" + id).images(List.of(stored(id, "0"))));
        }
        AvatarBackfillJob twoPerBatch = new AvatarBackfillJob(mongo, storage, processor, events, clock, 2);

        assertThat(twoPerBatch.run()).isEqualTo(new AvatarBackfillJob.Report(3, 0, 2));

        for (String id : goodIds) {
            assertThat(reload(id).getImages()).extracting(ImageAsset::avatarKey)
                    .containsExactly("artists/" + id + "/0-thumb_a96.jpg");
        }
        assertThat(reload(missingId).getImages()).extracting(ImageAsset::avatarKey).containsOnlyNulls();
        assertThat(reload(brokenId).getImages()).extracting(ImageAsset::avatarKey).containsOnlyNulls();
        // 5 artists in batches of 2; the batches are in id order, so the 3 good ones (created last) fill the
        // second and the third batch and the first batch holds the 2 failures
        assertThat(artistChanges()).hasSize(2);

        recorded.clear();
        assertThat(twoPerBatch.run()).isEqualTo(new AvatarBackfillJob.Report(0, 0, 2));
        assertThat(artistChanges()).isEmpty();
    }

    @Test
    void anAvatarKeyIsTheKeyWithoutItsExtensionAndA96Suffix() {
        assertThat(AvatarBackfillJob.avatarKey("artists/1/0-thumb.jpg")).isEqualTo("artists/1/0-thumb_a96.jpg");
        assertThat(AvatarBackfillJob.avatarKey("artists/1/e-ab.cd/0")).isEqualTo("artists/1/e-ab.cd/0_a96.jpg");
    }
}
