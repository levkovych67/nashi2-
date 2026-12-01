package com.nashi.wiki;

import com.nashi.artist.Artist;
import com.nashi.artist.ArtistChangedEvent;
import com.nashi.artist.ArtistRepository;
import com.nashi.artist.ArtistSource;
import com.nashi.artist.ArtistStatus;
import com.nashi.artist.Discipline;
import com.nashi.artist.Names;
import com.nashi.support.MongoIT;
import com.nashi.support.RecordedEvents;
import org.bson.Document;
import org.bson.types.ObjectId;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.spy;
import static org.mockito.Mockito.verify;

class MongoMusicianStoreIT extends MongoIT {

    @Autowired
    private MongoMusicianStore store;
    @Autowired
    private ArtistRepository artists;
    @Autowired
    private MongoTemplate mongo;
    @Autowired
    private ApplicationEventPublisher events;
    @Autowired
    private RecordedEvents recorded;

    @BeforeEach
    void clean() {
        artists.deleteAll();
        mongo.remove(new Query(), "wiki_denylist");
        recorded.clear();
    }

    private Artist artist(String name, ArtistSource source, ArtistStatus status, String qid, String title) {
        return artists.save(Artist.builder().id(new ObjectId().toHexString()).name(name)
                .slug("s-" + new ObjectId().toHexString()).source(source).status(status).wikidataId(qid)
                .wikiTitle(title).build());
    }

    @Test
    void knownArtistsIncludeHidden() {
        artist("Прихований", ArtistSource.WIKIPEDIA, ArtistStatus.HIDDEN, "Q111", "Прихований (гурт)");
        artist("Гурт з форми", ArtistSource.SUBMISSION, ArtistStatus.HIDDEN, null, null);

        KnownArtists known = store.loadKnown();

        assertThat(known.wikidataIds()).containsExactly("Q111");
        assertThat(known.wikiTitles()).containsExactly("Прихований (гурт)");
        assertThat(known.manualNames()).containsExactly(Names.normalize("Гурт з форми"));
    }

    @Test
    void manualNamesAreThoseOfFormAndV1ArtistsWithoutAWikidataId() {
        artist("«Стара Гвардія»", ArtistSource.V1_MIGRATION, ArtistStatus.PUBLISHED, null, null);
        artist("Порожній Ід", ArtistSource.SUBMISSION, ArtistStatus.PUBLISHED, " ", null);
        artist("Збагачений Гурт", ArtistSource.SUBMISSION, ArtistStatus.PUBLISHED, "Q222", "Збагачений Гурт");
        artist("Вікі Гурт", ArtistSource.WIKIPEDIA, ArtistStatus.PUBLISHED, "Q333", "Вікі Гурт (гурт)");

        KnownArtists known = store.loadKnown();

        // an enriched submission is matched by its Wikidata id, so a Wikipedia namesake of it is not blocked
        assertThat(known.manualNames()).containsExactlyInAnyOrder("стара гвардія", "порожній ід");
        assertThat(known.wikidataIds()).containsExactlyInAnyOrder("Q222", "Q333");
        assertThat(known.wikiTitles()).containsExactlyInAnyOrder("Збагачений Гурт", "Вікі Гурт (гурт)");
    }

    @Test
    void denylistedWikipediaArtistsAreKnown() {
        mongo.insert(new Document("_id", "Q777").append("wikidataId", "Q777").append("wikiTitle", "Заборонений")
                .append("reason", "V1_HIDDEN"), "wiki_denylist");
        mongo.insert(new Document("_id", "title:Без Ід").append("wikidataId", null).append("wikiTitle", "Без Ід")
                .append("reason", "V1_HIDDEN"), "wiki_denylist");
        artist("Жива", ArtistSource.WIKIPEDIA, ArtistStatus.PUBLISHED, "Q1", "Жива");

        KnownArtists known = store.loadKnown();

        assertThat(known.wikidataIds()).containsExactlyInAnyOrder("Q1", "Q777");
        assertThat(known.wikiTitles()).containsExactlyInAnyOrder("Жива", "Заборонений", "Без Ід");
        assertThat(known.manualNames()).isEmpty();
    }

    @Test
    void loadKnownReadsOnlyTheFieldsItNeeds() {
        artist("Гурт", ArtistSource.SUBMISSION, ArtistStatus.PUBLISHED, null, null);
        MongoTemplate spied = spy(mongo);

        new MongoMusicianStore(spied, artists, events, java.time.Clock.systemUTC()).loadKnown();

        ArgumentCaptor<Query> query = ArgumentCaptor.forClass(Query.class);
        verify(spied).find(query.capture(), eq(Document.class), eq("artists"));
        assertThat(query.getValue().getQueryObject()).as("every status counts").isEmpty();
        assertThat(query.getValue().getFieldsObject().keySet())
                .containsExactlyInAnyOrder("wikidataId", "wikiTitle", "nameNormalized", "source", "disciplines");
    }

    @Test
    void saveInsertsAndPublishesArtistChanged() {
        String id = new ObjectId().toHexString();

        Artist saved = store.save(Artist.builder().id(id).slug("okean-elzy").name("Океан Ельзи")
                .source(ArtistSource.WIKIPEDIA).status(ArtistStatus.PUBLISHED).wikidataId("Q1008489").build());

        assertThat(saved.getVersion()).isZero();
        assertThat(artists.findById(id)).get().satisfies(a -> {
            assertThat(a.getNameNormalized()).isEqualTo("океан ельзи");
            assertThat(a.getCreatedAt()).isNotNull();
        });
        assertThat(recorded.artistEvents()).containsExactly(new ArtistChangedEvent(id));
    }

    @Test
    void saveNeverOverwritesAnArtist() {
        Artist existing = artist("Гурт", ArtistSource.SUBMISSION, ArtistStatus.PUBLISHED, null, null);
        recorded.clear();

        assertThatThrownBy(() -> store.save(Artist.builder().id(existing.getId()).slug("other").name("Інший")
                .source(ArtistSource.WIKIPEDIA).status(ArtistStatus.PUBLISHED).build()))
                .isInstanceOf(DuplicateKeyException.class);
        assertThat(artists.findById(existing.getId())).get().extracting(Artist::getName).isEqualTo("Гурт");
        assertThat(recorded.artistEvents()).isEmpty();
    }

    @Test
    void slugsAndWikipediaCount() {
        Artist wiki = artist("Вікі", ArtistSource.WIKIPEDIA, ArtistStatus.HIDDEN, "Q1", "Вікі");
        artist("Форма", ArtistSource.SUBMISSION, ArtistStatus.PUBLISHED, null, null);

        assertThat(store.slugExists(wiki.getSlug())).isTrue();
        assertThat(store.slugExists("nobody")).isFalse();
        assertThat(store.countWikipediaArtists()).isEqualTo(1);
    }

    @Test
    void knownArtistsCarryTheirDisciplinesByWikidataId() {
        Artist painter = artist("Художниця", ArtistSource.WIKIPEDIA, ArtistStatus.PUBLISHED, "Q501", "Художниця");
        mongo.updateFirst(Query.query(Criteria.where("_id").is(painter.getId())),
                new Update().set("disciplines", List.of("PAINTING", "LITERATURE")), Artist.class);
        artist("Без дисциплін", ArtistSource.WIKIPEDIA, ArtistStatus.PUBLISHED, "Q502", "Без дисциплін");

        KnownArtists known = store.loadKnown();

        assertThat(known.disciplinesOf("Q501")).containsExactly(Discipline.PAINTING, Discipline.LITERATURE);
        assertThat(known.disciplinesOf("Q502")).as("a phase 1 document is music").containsExactly(Discipline.MUSIC);
    }

    @Test
    void replaceDisciplinesAddsOnlyWhileTheyAreStillWhatTheRunRead() {
        Artist singer = artists.save(Artist.builder().id(new ObjectId().toHexString()).name("Співак").slug("spivak")
                .source(ArtistSource.WIKIPEDIA).status(ArtistStatus.PUBLISHED).wikidataId("Q601")
                .disciplines(List.of(Discipline.MUSIC)).build());
        Long version = artists.findById(singer.getId()).orElseThrow().getVersion();

        boolean added = store.replaceDisciplines("Q601", List.of(Discipline.MUSIC),
                List.of(Discipline.MUSIC, Discipline.PAINTING));
        boolean stale = store.replaceDisciplines("Q601", List.of(Discipline.MUSIC),
                List.of(Discipline.MUSIC, Discipline.ACTING));

        assertThat(added).isTrue();
        assertThat(stale).as("someone changed them meanwhile").isFalse();
        Artist stored = artists.findById(singer.getId()).orElseThrow();
        assertThat(stored.getDisciplines()).containsExactly(Discipline.MUSIC, Discipline.PAINTING);
        assertThat(stored.getVersion()).isEqualTo(version + 1);
        assertThat(recorded.artistEvents()).contains(new ArtistChangedEvent(singer.getId()));
        assertThat(store.replaceDisciplines("Q999", List.of(Discipline.MUSIC), List.of(Discipline.PAINTING))).isFalse();
    }

    @Test
    void replaceDisciplinesTreatsAPhaseOneDocumentWithoutThemAsMusic() {
        Artist old = artist("Старий", ArtistSource.WIKIPEDIA, ArtistStatus.PUBLISHED, "Q701", "Старий");

        assertThat(store.replaceDisciplines("Q701", List.of(Discipline.MUSIC),
                List.of(Discipline.MUSIC, Discipline.LITERATURE))).isTrue();
        assertThat(artists.findById(old.getId()).orElseThrow().getDisciplines())
                .containsExactly(Discipline.MUSIC, Discipline.LITERATURE);
    }
}
