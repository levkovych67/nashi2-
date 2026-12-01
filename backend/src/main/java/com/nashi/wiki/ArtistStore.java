package com.nashi.wiki;

import com.nashi.artist.Artist;
import com.nashi.artist.Discipline;

import java.util.List;

/** The import's view of the artist collection. */
public interface ArtistStore {

    KnownArtists loadKnown();

    boolean slugExists(String slug);

    /** Artists imported from Wikipedia ({@code source = WIKIPEDIA}). */
    long countWikipediaArtists();

    Artist save(Artist artist);

    /**
     * Writes {@code disciplines} of the artist with this Wikidata id, if they are still {@code expected} (what the
     * run read in {@link #loadKnown}); false when there is no such artist or someone changed them meanwhile (D-137).
     */
    boolean replaceDisciplines(String wikidataId, List<Discipline> expected, List<Discipline> disciplines);
}
