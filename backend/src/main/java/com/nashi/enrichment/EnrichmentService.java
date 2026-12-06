package com.nashi.enrichment;

import com.nashi.artist.Work;

import com.nashi.api.NotFoundException;
import com.nashi.api.UnavailableException;
import com.nashi.artist.Artist;
import com.nashi.artist.Discipline;
import com.nashi.artist.ArtistStatus;
import com.nashi.artist.ImageAsset;
import com.nashi.artist.LifeDates;
import com.nashi.artist.Link;
import com.nashi.musician.MusicianDetails;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.function.Function;

/**
 * Lists artists for the scraper and stores or removes their enrichment (D-70). A write changes only
 * {@code enrichment} (and {@code version}): a {@code $set}/{@code $unset} guarded by the version the artist was read
 * with, so nothing written meanwhile (the nightly {@code audio_resolve}, likes, moderation) is lost. On a version
 * conflict the artist is read again and the write repeated, at most {@value #MAX_ATTEMPTS} times. No
 * {@code ArtistChangedEvent}: the map shows only the Wikipedia photos, which the enrichment never touches.
 * <p>
 * Photos (D-72, {@link EnrichmentImages}): freely licensed ones are downloaded and stored before the write, once per
 * request (a repeated write reuses them); the keys of stored photos the new enrichment no longer shows are deleted
 * only after it is written, and the photos stored for a write that did not happen are deleted again. Removing the
 * enrichment deletes its stored photos once it is removed.
 */
@Service
public class EnrichmentService {

    private static final Logger log = LoggerFactory.getLogger(EnrichmentService.class);
    static final int MAX_ATTEMPTS = 3;
    private static final String FIELD = "enrichment";

    private final MongoTemplate mongo;
    private final EnrichmentImages images;
    private final Clock clock;

    public EnrichmentService(MongoTemplate mongo, EnrichmentImages images, Clock clock) {
        this.mongo = mongo;
        this.images = images;
        this.clock = clock;
    }

    /** One page of the published and hidden artists, by id. */
    public EnrichmentTarget.Page targets(int page, int size) {
        Criteria visible = Criteria.where("status").in(ArtistStatus.PUBLISHED, ArtistStatus.HIDDEN);
        long total = mongo.count(new Query(visible), Artist.class);
        Query query = new Query(visible).with(Sort.by(Sort.Direction.ASC, "id")).skip((long) page * size).limit(size);
        // likesCount is a primitive of Artist's constructor, so it must be read even though it is not shown
        query.fields().include("slug", "name", "kind", "disciplines", "status", "source", "wikidataId", "wikiTitle", "dates",
                "origin", "links", "youtubeChannelUrl", "enrichment.contentHash", "enrichment.updatedAt", "likesCount");
        List<EnrichmentTarget> items = mongo.find(query, Artist.class).stream().map(EnrichmentService::target).toList();
        return new EnrichmentTarget.Page(items, page, size, total);
    }

    /**
     * Replaces the artist's enrichment with {@code in}, which {@link EnrichmentValidator} has accepted.
     *
     * @throws NotFoundException    when there is no such artist
     * @throws UnavailableException when the artist kept changing for {@value #MAX_ATTEMPTS} attempts
     */
    public EnrichmentResult apply(String artistId, EnrichmentInput in) {
        Instant now = clock.instant().truncatedTo(ChronoUnit.MILLIS);
        Artist artist = find(artistId);
        String id = artist.getId();
        List<ImageAsset> previous = photosOf(artist);
        // downloads happen once, before the write: a repeated write after a version conflict reuses them
        EnrichmentImages.Prepared photos = images.prepare(id, in.images(), previous);
        ArtistEnrichment enrichment = enrichment(in, photos.assets(), now);
        Artist replaced;
        try {
            replaced = write(artist, a -> new Update().set(FIELD, enrichment));
        } catch (NotFoundException | UnavailableException e) {
            // nothing was written, so the photos stored for this write are shown by nothing. After any other failure
            // they stay: the write may have gone through, and a leftover file is better than a missing photo.
            images.delete(EnrichmentImages.unreferenced(id, photos.assets(), previous));
            throw e;
        }
        // what the write replaced is normally `previous`; another export may have come in between
        Set<String> orphans = new LinkedHashSet<>(photos.orphanKeys());
        orphans.addAll(EnrichmentImages.unreferenced(id, photosOf(replaced), photos.assets()));
        images.delete(orphans);
        log.info("Artist {} enriched ({} photos stored, {} linked, {} skipped, {} files deleted; content {})", id,
                photos.stored(), photos.linked(), photos.skipped().size(), orphans.size(), in.contentHash());
        return new EnrichmentResult(id, artist.getSlug(), photos.stored(), photos.linked(), photos.skipped(), now);
    }

    /** Removes the artist's enrichment and then its stored photos; nothing to remove is fine. */
    public void remove(String artistId) {
        Artist artist = find(artistId);
        Artist replaced = write(artist, a -> new Update().unset(FIELD));
        List<String> keys = EnrichmentImages.unreferenced(artist.getId(), photosOf(replaced), List.of());
        images.delete(keys);
        log.info("Artist {}: enrichment removed ({} files deleted)", artist.getId(), keys.size());
    }

    private Artist find(String artistId) {
        Artist artist = mongo.findById(artistId, Artist.class);
        if (artist == null) {
            throw new NotFoundException("artist");
        }
        return artist;
    }

    /**
     * Applies {@code change} to {@code first}, guarded by its version; reads the artist again and repeats when
     * another write came in between.
     *
     * @return the artist as read before the successful write
     */
    private Artist write(Artist first, Function<Artist, Update> change) {
        Artist artist = first;
        for (int attempt = 1; ; attempt++) {
            Query current = Query.query(
                    Criteria.where("_id").is(artist.getId()).and("version").is(artist.getVersion()));
            // Spring Data adds $inc version: a stale full save elsewhere fails instead of dropping the enrichment
            if (mongo.updateFirst(current, change.apply(artist), Artist.class).getMatchedCount() > 0) {
                return artist;
            }
            log.info("Artist {} changed while its enrichment was written (attempt {} of {})", artist.getId(),
                    attempt, MAX_ATTEMPTS);
            if (attempt == MAX_ATTEMPTS) {
                throw new UnavailableException("Митця саме змінюють. Спробуйте ще раз за хвилину");
            }
            artist = find(artist.getId());
        }
    }

    private static List<ImageAsset> photosOf(Artist artist) {
        ArtistEnrichment e = artist.getEnrichment();
        return e == null || e.images() == null ? List.of() : e.images();
    }

    private static ArtistEnrichment enrichment(EnrichmentInput in, List<ImageAsset> photos, Instant now) {
        Biography biography = in.biography() == null ? null
                : new Biography(List.copyOf(in.biography().paragraphs()), List.copyOf(in.biography().sources()),
                        in.biography().license(), in.aiModel(), now);
        return new ArtistEnrichment(in.contentHash(), in.aiModel(), biography, photos,
                in.works().stream().map(Work::withoutClip).toList(), List.copyOf(in.videos()), List.copyOf(in.music()),
                List.copyOf(in.projects()), List.copyOf(in.products()),
                in.links().stream().map(l -> new Link(l.platform(), l.url())).toList(),
                now);
    }

    private static EnrichmentTarget target(Artist a) {
        ArtistEnrichment e = a.getEnrichment();
        List<MusicianDetails.LinkDto> links = a.getLinks() == null ? List.of() : a.getLinks().stream()
                .map(l -> new MusicianDetails.LinkDto(l.platform(), l.platform().group(), l.url()))
                .toList();
        return new EnrichmentTarget(a.getId(), a.getSlug(), a.getName(), a.getKind(),
                List.copyOf(Discipline.of(a.getDisciplines())), a.getStatus(), a.getSource(),
                a.getWikidataId(), a.getWikiTitle(),
                a.getDates() == null ? new LifeDates(null, null, null, null) : a.getDates(),
                a.getOrigin() == null ? null : a.getOrigin().placeName(), links, a.getYoutubeChannelUrl(),
                e == null ? null : new EnrichmentTarget.Stamp(e.contentHash(), e.updatedAt()));
    }
}
