package com.nashi.artist;

import io.swagger.v3.oas.annotations.media.Schema;

/**
 * Kind of a work: of music (ALBUM, SINGLE, SONG, COMPOSITION), or of the other disciplines (D-140). {@code OTHER} is
 * anything else; new kinds are added at the end.
 */
@Schema(enumAsRef = true)
public enum WorkType {
    ALBUM, SINGLE, SONG, COMPOSITION, OTHER, PAINTING, SCULPTURE, BUILDING, BOOK, POETRY, PLAY, FILM, ROLE, EXHIBITION,
    MEDIA_WORK
}
