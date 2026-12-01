package com.nashi.wiki;

import com.nashi.artist.Discipline;

import java.util.EnumSet;
import java.util.Set;

/**
 * Asks for a Wikipedia import of these disciplines in the background; {@link MusicianImportService} starts one unless
 * one is running.
 */
public record WikiImportRequested(Set<Discipline> disciplines) {

    /** An import of music, as before D-136. */
    public WikiImportRequested() {
        this(EnumSet.of(Discipline.MUSIC));
    }
}
