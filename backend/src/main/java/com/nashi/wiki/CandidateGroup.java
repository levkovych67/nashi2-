package com.nashi.wiki;

import com.nashi.artist.Discipline;

/**
 * Which candidate query found an item: the people of a discipline (D-136), or ensembles (music only). The group gives
 * the discipline when no occupation of the item is in a tree.
 */
public enum CandidateGroup {
    MUSIC(Discipline.MUSIC),
    ENSEMBLE(Discipline.MUSIC),
    PAINTING(Discipline.PAINTING),
    SCULPTURE(Discipline.SCULPTURE),
    ARCHITECTURE_DESIGN(Discipline.ARCHITECTURE_DESIGN),
    ACTING(Discipline.ACTING),
    DIRECTING(Discipline.DIRECTING),
    LITERATURE(Discipline.LITERATURE),
    DIGITAL_MEDIA(Discipline.DIGITAL_MEDIA);

    private final Discipline discipline;

    CandidateGroup(Discipline discipline) {
        this.discipline = discipline;
    }

    public Discipline discipline() {
        return discipline;
    }

    /** The group of the people query of a discipline. */
    public static CandidateGroup of(Discipline discipline) {
        return valueOf(discipline.name());
    }
}
