package com.nashi.wiki;

import com.nashi.artist.Discipline;

import java.util.EnumSet;
import java.util.Set;

/**
 * How a work in Wikidata is tied to its creator, and whose works are asked for that way (D-140). Albums are the music
 * query ({@link WikiQueries#albums}); the rest is {@link WikiQueries#works}.
 */
public enum WorkRelation {
    /** An album (P31 album or a subclass) the artist performs (P175). */
    ALBUM(null, EnumSet.of(Discipline.MUSIC)),
    /** P800 notable work, of everyone. */
    NOTABLE("?creator wdt:P800 ?work. ", EnumSet.allOf(Discipline.class)),
    /** P50 author. */
    AUTHOR("?work wdt:P50 ?creator. ", EnumSet.of(Discipline.LITERATURE)),
    /** P57 director. */
    DIRECTOR("?work wdt:P57 ?creator. ", EnumSet.of(Discipline.DIRECTING)),
    /** P161 cast member: a role in the work. */
    CAST("?work wdt:P161 ?creator. ", EnumSet.of(Discipline.ACTING)),
    /** P84 architect. */
    ARCHITECT("?work wdt:P84 ?creator. ", EnumSet.of(Discipline.ARCHITECTURE_DESIGN)),
    /** P170 creator: paintings, sculptures, media works, designs. */
    CREATOR("?work wdt:P170 ?creator. ", EnumSet.of(Discipline.PAINTING, Discipline.SCULPTURE,
            Discipline.ARCHITECTURE_DESIGN, Discipline.DIGITAL_MEDIA));

    private final String pattern;
    private final Set<Discipline> disciplines;

    WorkRelation(String pattern, Set<Discipline> disciplines) {
        this.pattern = pattern;
        this.disciplines = disciplines;
    }

    /** The triple pattern binding {@code ?creator} and {@code ?work}; null for albums. */
    String pattern() {
        return pattern;
    }

    /** Whether the works of an artist of these disciplines are asked for this way. */
    boolean appliesTo(Iterable<Discipline> artist) {
        for (Discipline d : artist) {
            if (disciplines.contains(d)) {
                return true;
            }
        }
        return false;
    }
}
