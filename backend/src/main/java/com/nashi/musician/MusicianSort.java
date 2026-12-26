package com.nashi.musician;

/**
 * {@code sort} of {@code GET /api/v2/musicians}; {@code NAME} is the default. {@code RELEVANCE} is for the search
 * ({@code q}, D-175): the names that start with the query, then those where every word of the query starts a word,
 * then the rest; without {@code q} it is {@code NAME}.
 */
public enum MusicianSort {
    NAME, LIKES, RECENT, RELEVANCE
}
