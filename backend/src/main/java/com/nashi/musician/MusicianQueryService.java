package com.nashi.musician;

import com.nashi.api.NotFoundException;
import com.nashi.artist.Artist;
import com.nashi.artist.ArtistRepository;
import com.nashi.artist.ArtistStatus;
import com.nashi.artist.Discipline;
import com.nashi.artist.Names;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.aggregation.Aggregation;
import org.springframework.data.mongodb.core.aggregation.ConditionalOperators;
import org.springframework.data.mongodb.core.query.Collation;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.regex.Pattern;

/** Reads of published artists for the public API. */
@Service
public class MusicianQueryService {

    private final MongoTemplate mongo;
    private final ArtistRepository artists;
    private final MusicianMapper mapper;

    public MusicianQueryService(MongoTemplate mongo, ArtistRepository artists, MusicianMapper mapper) {
        this.mongo = mongo;
        this.artists = artists;
        this.mapper = mapper;
    }

    public MusicianPage list(MusicianListQuery q) {
        Criteria criteria = Criteria.where("status").is(ArtistStatus.PUBLISHED);
        if (!q.regions().isEmpty()) {
            criteria = criteria.and("origin.region").in(q.regions());
        }
        if (q.q() != null) {
            criteria = criteria.and("nameNormalized").regex(Pattern.quote(Names.normalize(q.q())));
        }
        if (!q.disciplines().isEmpty()) {
            // D-145: any of them; a phase 1 document without disciplines is music
            Criteria any = Criteria.where("disciplines").in(q.disciplines());
            if (q.disciplines().contains(Discipline.MUSIC)) {
                any = new Criteria().orOperator(any, Criteria.where("disciplines").exists(false),
                        Criteria.where("disciplines").size(0));
            }
            criteria = criteria.andOperator(any);
        }
        long total = mongo.count(new Query(criteria), Artist.class);
        List<Artist> found = q.sort() == MusicianSort.RECENT
                ? findRecent(criteria, q)
                : mongo.find(new Query(criteria)
                        .with(PageRequest.of(q.page(), q.size(), sortOf(q.sort())))
                        .collation(Collation.of("uk")), Artist.class);
        var items = found.stream().map(mapper::toListItem).toList();
        int totalPages = (int) Math.ceil((double) total / q.size());
        return new MusicianPage(items, q.page(), q.size(), total, totalPages);
    }

    public MusicianDetails details(String slug) {
        return artists.findBySlugAndStatus(slug, ArtistStatus.PUBLISHED)
                .map(mapper::toDetails)
                .orElseThrow(() -> new NotFoundException("musician"));
    }

    /** Newest first by {@code publishedAt}, else {@code createdAt} (the same value the list item shows). */
    private List<Artist> findRecent(Criteria criteria, MusicianListQuery q) {
        var aggregation = Aggregation.newAggregation(
                Aggregation.match(criteria),
                Aggregation.addFields().addFieldWithValue("recentAt",
                        ConditionalOperators.ifNull("publishedAt").thenValueOf("createdAt")).build(),
                Aggregation.sort(Sort.by(Sort.Order.desc("recentAt"), Sort.Order.asc("_id"))),
                Aggregation.skip((long) q.page() * q.size()),
                Aggregation.limit(q.size()));
        return mongo.aggregate(aggregation, Artist.class, Artist.class).getMappedResults();
    }

    /** Every sort ends with {@code _id} so pages never overlap. */
    private static Sort sortOf(MusicianSort sort) {
        Sort.Order primary = switch (sort) {
            case NAME -> Sort.Order.asc("nameNormalized");
            case LIKES -> Sort.Order.desc("likesCount");
            case RECENT -> throw new IllegalStateException("RECENT is an aggregation, see findRecent");
        };
        return Sort.by(primary, Sort.Order.asc("id"));
    }
}
