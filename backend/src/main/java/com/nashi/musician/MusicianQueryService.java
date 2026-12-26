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
import org.springframework.data.mongodb.core.aggregation.AggregationExpression;
import org.springframework.data.mongodb.core.aggregation.AggregationOptions;
import org.springframework.data.mongodb.core.aggregation.BooleanOperators;
import org.springframework.data.mongodb.core.aggregation.ConditionalOperators;
import org.springframework.data.mongodb.core.aggregation.StringOperators;
import org.springframework.data.mongodb.core.query.Collation;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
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
        // one $and for the words of the search and the disciplines (a Criteria takes a single andOperator)
        List<Criteria> all = new ArrayList<>();
        List<String> words = q.q() == null ? List.of() : words(q.q());
        // D-175: every word of the query is somewhere in the name, in any order («шевченко тарас»)
        for (String word : words) {
            all.add(Criteria.where("nameNormalized").regex(Pattern.quote(word)));
        }
        if (!q.disciplines().isEmpty()) {
            // D-145: any of them; a phase 1 document without disciplines is music
            Criteria any = Criteria.where("disciplines").in(q.disciplines());
            if (q.disciplines().contains(Discipline.MUSIC)) {
                any = new Criteria().orOperator(any, Criteria.where("disciplines").exists(false),
                        Criteria.where("disciplines").size(0));
            }
            all.add(any);
        }
        if (!all.isEmpty()) {
            criteria = criteria.andOperator(all);
        }
        long total = mongo.count(new Query(criteria), Artist.class);
        List<Artist> found;
        if (q.sort() == MusicianSort.RECENT) {
            found = findRecent(criteria, q);
        } else if (q.sort() == MusicianSort.RELEVANCE && !words.isEmpty()) {
            found = findRelevant(criteria, q, words);
        } else {
            found = mongo.find(new Query(criteria)
                    .with(PageRequest.of(q.page(), q.size(), sortOf(q.sort())))
                    .collation(Collation.of("uk")), Artist.class);
        }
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

    /** The words of a search: the normalized query split at its spaces. */
    static List<String> words(String q) {
        return List.of(Names.normalize(q).split(" "));
    }

    /**
     * The search's own order (D-175). Rank 0: the name starts with the whole query («тарас ше» → «Тарас Шевченко»);
     * rank 1: every word of the query starts a word of the name (after a space or a hyphen); rank 2: the rest, where a
     * word is only inside one («леся» in «Олеся»). Within a rank the more liked first, then by name.
     */
    private List<Artist> findRelevant(Criteria criteria, MusicianListQuery q, List<String> words) {
        StringOperators.StringOperatorFactory name = StringOperators.valueOf("nameNormalized");
        AggregationExpression wholeStarts = name.regexMatch("^" + Pattern.quote(String.join(" ", words)));
        AggregationExpression everyWordStarts = words.size() == 1
                ? name.regexMatch(wordStart(words.get(0)))
                : BooleanOperators.And.and(words.stream().map(w -> (Object) name.regexMatch(wordStart(w))).toArray());
        var aggregation = Aggregation.newAggregation(
                Aggregation.match(criteria),
                Aggregation.addFields().addFieldWithValue("searchRank",
                        ConditionalOperators.when(wholeStarts).then(0)
                                .otherwise(ConditionalOperators.when(everyWordStarts).then(1).otherwise(2))).build(),
                Aggregation.sort(Sort.by(Sort.Order.asc("searchRank"), Sort.Order.desc("likesCount"),
                        Sort.Order.asc("nameNormalized"), Sort.Order.asc("_id"))),
                Aggregation.skip((long) q.page() * q.size()),
                Aggregation.limit(q.size()))
                .withOptions(AggregationOptions.builder().collation(Collation.of("uk")).build());
        return mongo.aggregate(aggregation, Artist.class, Artist.class).getMappedResults();
    }

    private static String wordStart(String word) {
        return "(^|[ \\-])" + Pattern.quote(word);
    }

    /** Every sort ends with {@code _id} so pages never overlap. */
    private static Sort sortOf(MusicianSort sort) {
        Sort.Order primary = switch (sort) {
            // RELEVANCE without a query has nothing to rank by: the names in order
            case NAME, RELEVANCE -> Sort.Order.asc("nameNormalized");
            case LIKES -> Sort.Order.desc("likesCount");
            case RECENT -> throw new IllegalStateException("RECENT is an aggregation, see findRecent");
        };
        return Sort.by(primary, Sort.Order.asc("id"));
    }
}
