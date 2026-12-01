package com.nashi.wiki;

import com.nashi.artist.Discipline;

import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * What is already in the database.
 *
 * @param manualNames normalized names of artists added through the form or migrated from V1 that have no Wikidata id
 * @param disciplines the disciplines of every artist with a Wikidata id, by that id (the main one first); an import of
 *                    another discipline adds to them (D-137)
 */
public record KnownArtists(Set<String> wikidataIds, Set<String> wikiTitles, Set<String> manualNames,
                           Map<String, List<Discipline>> disciplines) {

    public KnownArtists(Set<String> wikidataIds, Set<String> wikiTitles, Set<String> manualNames) {
        this(wikidataIds, wikiTitles, manualNames, Map.of());
    }

    /** The disciplines of the artist with this Wikidata id; music for one stored without any. */
    public List<Discipline> disciplinesOf(String wikidataId) {
        return Discipline.of(disciplines.get(wikidataId));
    }
}
