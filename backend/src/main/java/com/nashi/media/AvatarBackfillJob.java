package com.nashi.media;

import com.mongodb.client.model.Filters;
import com.mongodb.client.model.Projections;
import com.mongodb.client.model.Sorts;
import com.mongodb.client.model.Updates;
import com.nashi.artist.Artist;
import com.nashi.artist.ArtistChangedEvent;
import com.nashi.artist.ArtistStatus;
import com.nashi.artist.ImageAsset;
import org.bson.BsonType;
import org.bson.Document;
import org.bson.conversions.Bson;
import org.bson.types.ObjectId;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.concurrent.TimeUnit;

/**
 * Every 10 minutes (only when {@code nashi.scheduling.enabled}), gives the portrait of every published artist that is
 * stored in our bucket ({@link ImageUrls#portrait}: the first Wikipedia photo, else the first enrichment photo) its
 * {@value ImageProcessor#AVATAR_SIDE} px avatar ({@link ImageProcessor#avatar}), made from the stored thumbnail
 * ({@code thumbKey}, else the photo's {@code key}) and stored next to it as {@code <that key without extension>}
 * {@value #SUFFIX}. A portrait that is only a link (Commons, Deezer) gets none; {@link ImageUrls#avatar} covers it.
 * <p>
 * A run goes once through the artists that needed an avatar when it started, {@code nashi.avatar-backfill.batch-size}
 * at a time, on the scheduler thread, so a photo that fails (missing object, not decodable, no processing slot) is
 * tried once per run: the run counts the failures, logs them in one line and the next run tries again. The avatar is
 * set with a targeted {@code $set} of the photo's {@code avatarKey} ({@code images.$} or {@code enrichment.images.$})
 * and {@code updatedAt} through the driver (no version increment, as in {@code AudioResolveJob}), only while the list
 * still holds a photo with the {@code key} and {@code thumbKey} it was read with and no avatar: a photo replaced
 * meanwhile gets none (the next run makes the new one's) and the avatar made from it is deleted. After a batch that
 * set any avatar, one {@link ArtistChangedEvent} drops the map snapshot; the new {@code updatedAt} moves its version,
 * so browsers holding the old ETag get the pins with the avatars.
 * <p>
 * Not recorded in {@code jobs_runs}: like {@code NotifyRetryJob} it runs every 10 minutes and almost always finds
 * nothing to do.
 */
@Component
public class AvatarBackfillJob {

    static final String SUFFIX = "_a96.jpg";
    private static final String JPEG = "image/jpeg";
    private static final String ARTISTS = "artists";
    private static final String WIKIPEDIA_PHOTOS = "images";
    private static final String ENRICHMENT_PHOTOS = "enrichment.images";
    /** Failures named in the warning; the rest are only counted. */
    private static final int FAILURES_NAMED = 5;
    private static final int REASON_CHARS = 200;
    private static final Logger log = LoggerFactory.getLogger(AvatarBackfillJob.class);

    /**
     * Published artists whose portrait is stored and has no avatar; the same rule as {@link ImageUrls#portrait}.
     * <p>
     * A path like {@code images.0.thumbKey} also reaches field {@code "0"} of every element (implicit array
     * traversal), which is always missing; so {@code {$ne: null}} would match nothing and {@code null} everything.
     * Only positive tests ({@code $type}, {@code $exists}) and their negation ({@code $not}) read index 0 alone.
     */
    static final Bson NEEDS_AVATAR = Filters.and(
            Filters.eq("status", ArtistStatus.PUBLISHED.name()),
            Filters.or(
                    storedWithoutAvatar(WIKIPEDIA_PHOTOS + ".0"),
                    Filters.and(Filters.exists(WIKIPEDIA_PHOTOS + ".0", false),
                            storedWithoutAvatar(ENRICHMENT_PHOTOS + ".0"))));

    /**
     * What one run did.
     *
     * @param made    avatars stored and set
     * @param changed photos replaced while their avatar was made (left for the next run)
     * @param failed  photos whose avatar could not be made (tried again in the next run)
     */
    public record Report(int made, int changed, int failed) {
    }

    private final MongoTemplate mongo;
    private final FileStorage storage;
    private final ImageProcessor processor;
    private final ApplicationEventPublisher events;
    private final Clock clock;
    private final int batchSize;

    public AvatarBackfillJob(MongoTemplate mongo, FileStorage storage, ImageProcessor processor,
                             ApplicationEventPublisher events, Clock clock,
                             @Value("${nashi.avatar-backfill.batch-size:500}") int batchSize) {
        if (batchSize < 1) {
            throw new IllegalArgumentException("nashi.avatar-backfill.batch-size must be at least 1");
        }
        this.mongo = mongo;
        this.storage = storage;
        this.processor = processor;
        this.events = events;
        this.clock = clock;
        this.batchSize = batchSize;
    }

    @Scheduled(fixedDelay = 10, initialDelay = 1, timeUnit = TimeUnit.MINUTES)
    public void scheduled() {
        try {
            run();
        } catch (RuntimeException e) {
            // the database is unreachable: the next run starts over
            log.warn("[AVATAR] the run stopped: {}", e.toString());
        }
    }

    /** One pass over the artists that need an avatar now, in this thread. */
    public Report run() {
        long start = System.nanoTime();
        List<Object> ids = idsToDo();
        int made = 0;
        int changed = 0;
        int failed = 0;
        List<String> failures = new ArrayList<>();
        for (int from = 0; from < ids.size(); from += batchSize) {
            int madeInBatch = 0;
            for (Artist artist : portraits(ids.subList(from, Math.min(ids.size(), from + batchSize)))) {
                try {
                    if (backfill(artist)) {
                        madeInBatch++;
                    } else {
                        changed++;
                    }
                } catch (RuntimeException e) {
                    failed++;
                    if (failures.size() < FAILURES_NAMED) {
                        failures.add(artist.getId() + " (" + reason(e) + ")");
                    }
                }
            }
            made += madeInBatch;
            if (madeInBatch > 0) {
                events.publishEvent(new ArtistChangedEvent(null));
            }
        }
        if (!ids.isEmpty()) {
            log.info("[AVATAR] {} avatars made, {} photos changed meanwhile, {} failed, in {} ms", made, changed,
                    failed, (System.nanoTime() - start) / 1_000_000);
        }
        if (failed > 0) {
            log.warn("[AVATAR] {} portraits got no avatar (the next run tries again): {}{}", failed,
                    String.join("; ", failures), failed > failures.size() ? "; ..." : "");
        }
        return new Report(made, changed, failed);
    }

    /** {@code <key without extension>_a96.jpg}: {@code artists/1/0-thumb.jpg} -> {@code artists/1/0-thumb_a96.jpg}. */
    static String avatarKey(String photoKey) {
        int dot = photoKey.lastIndexOf('.');
        return (dot > photoKey.lastIndexOf('/') ? photoKey.substring(0, dot) : photoKey) + SUFFIX;
    }

    private static Bson storedWithoutAvatar(String photo) {
        return Filters.and(
                Filters.or(Filters.type(photo + ".thumbKey", BsonType.STRING),
                        Filters.type(photo + ".key", BsonType.STRING)),
                Filters.not(Filters.type(photo + ".avatarKey", BsonType.STRING)));
    }

    /** The raw ids (an id may be an ObjectId or a string), in order. */
    private List<Object> idsToDo() {
        List<Object> ids = new ArrayList<>();
        mongo.getCollection(ARTISTS).find(NEEDS_AVATAR).projection(Projections.include("_id"))
                .sort(Sorts.ascending("_id")).forEach(d -> ids.add(d.get("_id")));
        return ids;
    }

    /** The photos of these artists; an artist whose portrait got its avatar meanwhile is left out. */
    private List<Artist> portraits(List<Object> ids) {
        Query query = Query.query(Criteria.where("_id").in(ids));
        // likesCount is a primitive of Artist's constructor, so it must be read even though it is not used
        query.fields().include("images", "enrichment.images", "likesCount");
        return mongo.find(query, Artist.class).stream().filter(a -> needsAvatar(ImageUrls.portrait(a))).toList();
    }

    private static boolean needsAvatar(ImageAsset portrait) {
        return portrait != null && portrait.avatarKey() == null
                && (portrait.thumbKey() != null || portrait.key() != null);
    }

    /**
     * Makes, stores and sets the avatar of the artist's portrait.
     *
     * @return false when the photo was replaced meanwhile (nothing set)
     */
    private boolean backfill(Artist artist) {
        ImageAsset portrait = ImageUrls.portrait(artist);
        String photos = artist.getImages() != null && !artist.getImages().isEmpty()
                ? WIKIPEDIA_PHOTOS : ENRICHMENT_PHOTOS;
        String source = portrait.thumbKey() != null ? portrait.thumbKey() : portrait.key();
        String avatarKey = avatarKey(source);
        storage.put(avatarKey, processor.avatar(storage.get(source)), JPEG);

        // the photo, wherever it is in the list now, as long as it has the keys it was read with and no avatar
        // ($elemMatch reads the element's own fields, so null there means missing or null)
        Object id = ObjectId.isValid(artist.getId()) ? new ObjectId(artist.getId()) : artist.getId();
        Bson samePhoto = Filters.and(Filters.eq("_id", id), Filters.elemMatch(photos, Filters.and(
                Filters.eq("key", portrait.key()),
                Filters.eq("thumbKey", portrait.thumbKey()),
                Filters.eq("avatarKey", null))));
        Bson set = Updates.combine(Updates.set(photos + ".$.avatarKey", avatarKey),
                Updates.set("updatedAt", Date.from(clock.instant())));
        // the driver, not MongoTemplate.updateFirst: for a versioned entity the template adds $inc on version
        if (mongo.getCollection(ARTISTS).updateOne(samePhoto, set).getMatchedCount() > 0) {
            return true;
        }
        Document stillUsed = mongo.getCollection(ARTISTS)
                .find(Filters.and(Filters.eq("_id", id), Filters.eq(photos + ".avatarKey", avatarKey))).first();
        if (stillUsed == null) {
            storage.delete(avatarKey);
        }
        log.info("[AVATAR] the portrait of artist {} changed while its avatar was made; left for the next run",
                artist.getId());
        return false;
    }

    private static String reason(RuntimeException e) {
        String reason = e.toString();
        return reason.length() > REASON_CHARS ? reason.substring(0, REASON_CHARS) + "..." : reason;
    }
}
