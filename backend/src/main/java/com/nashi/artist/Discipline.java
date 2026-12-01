package com.nashi.artist;

import io.swagger.v3.oas.annotations.media.Schema;

import java.util.List;

/**
 * Field of art (D-136), in contract order: {@code /map/dots} names a discipline by its index here, so new ones are
 * added at the end. An artist has an ordered list of them, the main one first (D-137).
 */
@Schema(enumAsRef = true)
public enum Discipline {
    MUSIC("Музика"),
    PAINTING("Живопис і графіка"),
    SCULPTURE("Скульптура"),
    ARCHITECTURE_DESIGN("Архітектура й дизайн"),
    ACTING("Акторство"),
    DIRECTING("Режисура"),
    LITERATURE("Література"),
    DIGITAL_MEDIA("Цифрові медіа");

    private final String uaName;

    Discipline(String uaName) {
        this.uaName = uaName;
    }

    /** The name of the filter option and of the import report. */
    public String uaName() {
        return uaName;
    }

    /** The disciplines of an artist; an old document without any is a musician (phase 1 had only music). */
    public static List<Discipline> of(List<Discipline> disciplines) {
        return disciplines == null || disciplines.isEmpty() ? List.of(MUSIC) : disciplines;
    }
}
