package com.nashi.enrichment;

import com.nashi.api.NotFoundException;
import com.nashi.api.UnavailableException;
import com.nashi.artist.Artist;
import com.nashi.artist.ArtistStatus;
import com.nashi.artist.ImageAsset;
import com.nashi.artist.LifeDates;
import com.nashi.artist.Link;
import com.nashi.enrichment.EnrichmentInput.ImageInput;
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
import java.util.List;
import java.util.function.Function;

/**
 * Lists artists for the scraper and stores or removes their enrichment (D-70). A write changes only
 * {@code enrichment} (and {@code version}): a {@code $set}/{@code $unset} guarded by the version the artist was read
 * with, so nothing written meanwhile (the nightly {@code audio_resolve}, likes, moderation) is lost. On a version
 * conflict the artist is read again and the write repeated, at most {@value #MAX_ATTEMPTS} times. No
 * {@code ArtistChangedEvent}: the map shows only the Wikipedia photos, which the enrichment never touches.
 * <p>
 * Every photo is stored as a link to its original for now; storing freely licensed ones in S3 comes later (D-72).
 */
@Service
public class EnrichmentService {

    private static final Logger log = LoggerFactory.getLogger(EnrichmentService.class);
    static final int MAX_ATTEMPTS = 3;
    private static final String FIELD = "enrichment";

    private final MongoTemplate mongo;
    private final Clock clock;

    public EnrichmentService(MongoTemplate mongo, Clock clock) {
        this.mongo = mongo;
        this.clock = clock;
    }

    /** One page of the published and hidden artists, by id. */
    public EnrichmentTarget.Page targets(int page, int size) {
        Criteria visible = Criteria.where("status").in(ArtistStatus.PUBLISHED, ArtistStatus.HIDDEN);
        long total = mongo.count(new Query(visible), Artist.class);
        Query query = new Query(visible).with(Sort.by(Sort.Direction.ASC, "id")).skip((long) page * size).limit(size);
        // likesCount is a primitive of Artist's constructor, so it must be read even though it is not shown
        query.fields().include("slug", "name", "kind", "status", "source", "wikidataId", "wikiTitle", "dates",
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
        ArtistEnrichment enrichment = enrichment(in, now);
        Artist artist = write(artistId, a -> new Update().set(FIELD, enrichment));
        log.info("Artist {} enriched ({} photos as links, content {})", artist.getId(), enrichment.images().size(),
                in.contentHash());
        return new EnrichmentResult(artist.getId(), artist.getSlug(), 0, enrichment.images().size(), List.of(), now);
    }

    /** Removes the artist's enrichment; nothing to remove is fine. */
    public void remove(String artistId) {
        write(artistId, a -> new Update().unset(FIELD));
        log.info("Artist {}: enrichment removed", artistId);
    }

    /**
     * Applies {@code change} to the artist as last read, guarded by its version; reads it again and repeats when
     * another write came in between.
     *
     * @return the artist as read before the successful write
     */
    private Artist write(String artistId, Function<Artist, Update> change) {
        for (int attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
            Artist artist = mongo.findById(artistId, Artist.class);
            if (artist == null) {
                throw new NotFoundException("artist");
            }
            Query current = Query.query(
                    Criteria.where("_id").is(artist.getId()).and("version").is(artist.getVersion()));
            // Spring Data adds $inc version: a stale full save elsewhere fails instead of dropping the enrichment
            if (mongo.updateFirst(current, change.apply(artist), Artist.class).getMatchedCount() > 0) {
                return artist;
            }
            log.info("Artist {} changed while its enrichment was written (attempt {} of {})", artistId, attempt,
                    MAX_ATTEMPTS);
        }
        throw new UnavailableException("Митця саме змінюють. Спробуйте ще раз за хвилину");
    }

    private static ArtistEnrichment enrichment(EnrichmentInput in, Instant now) {
        Biography biography = in.biography() == null ? null
                : new Biography(List.copyOf(in.biography().paragraphs()), List.copyOf(in.biography().sources()),
                        in.biography().license(), in.aiModel(), now);
        return new ArtistEnrichment(in.contentHash(), in.aiModel(), biography,
                in.images().stream().map(EnrichmentService::linked).toList(),
                List.copyOf(in.works()), List.copyOf(in.videos()), List.copyOf(in.music()),
                List.copyOf(in.projects()), List.copyOf(in.products()),
                in.links().stream().map(l -> new Link(l.platform(), l.url())).toList(),
                now);
    }

    /** A photo shown from its original: no S3 keys, the thumbnail falls back to the photo itself. */
    private static ImageAsset linked(ImageInput i) {
        return new ImageAsset(null, i.url(), null, i.thumbUrl() != null ? i.thumbUrl() : i.url(), i.alt(), i.credit());
    }

    private static EnrichmentTarget target(Artist a) {
        ArtistEnrichment e = a.getEnrichment();
        List<MusicianDetails.LinkDto> links = a.getLinks() == null ? List.of() : a.getLinks().stream()
                .map(l -> new MusicianDetails.LinkDto(l.platform(), l.platform().group(), l.url()))
                .toList();
        return new EnrichmentTarget(a.getId(), a.getSlug(), a.getName(), a.getKind(), a.getStatus(), a.getSource(),
                a.getWikidataId(), a.getWikiTitle(),
                a.getDates() == null ? new LifeDates(null, null, null, null) : a.getDates(),
                a.getOrigin() == null ? null : a.getOrigin().placeName(), links, a.getYoutubeChannelUrl(),
                e == null ? null : new EnrichmentTarget.Stamp(e.contentHash(), e.updatedAt()));
    }
}
