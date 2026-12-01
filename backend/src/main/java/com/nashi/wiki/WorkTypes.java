package com.nashi.wiki;

import com.nashi.artist.Discipline;
import com.nashi.artist.WorkType;

import java.util.Map;
import java.util.Set;

/**
 * The {@link WorkType} of a work from Wikidata (D-140): by how it is tied to its creator, else by what it is an
 * instance of (P31, the classes below, checked against the live API on 2026-12-01), else by the creator's main
 * discipline.
 */
public final class WorkTypes {

    static final Map<String, WorkType> CLASSES = Map.ofEntries(
            Map.entry("Q3305213", WorkType.PAINTING), // painting
            Map.entry("Q93184", WorkType.PAINTING), // drawing
            Map.entry("Q11060274", WorkType.PAINTING), // print
            Map.entry("Q4502142", WorkType.PAINTING), // visual artwork
            Map.entry("Q860861", WorkType.SCULPTURE), // sculpture
            Map.entry("Q179700", WorkType.SCULPTURE), // statue
            Map.entry("Q241045", WorkType.SCULPTURE), // bust
            Map.entry("Q4989906", WorkType.SCULPTURE), // monument
            Map.entry("Q41176", WorkType.BUILDING), // building
            Map.entry("Q811979", WorkType.BUILDING), // built structure
            Map.entry("Q16970", WorkType.BUILDING), // church building
            Map.entry("Q7725634", WorkType.BOOK), // literary work
            Map.entry("Q571", WorkType.BOOK), // book
            Map.entry("Q8261", WorkType.BOOK), // novel
            Map.entry("Q49084", WorkType.BOOK), // short story
            Map.entry("Q47461344", WorkType.BOOK), // written work
            Map.entry("Q1004", WorkType.BOOK), // comic
            Map.entry("Q5185279", WorkType.POETRY), // poem
            Map.entry("Q12106333", WorkType.POETRY), // poetry collection
            Map.entry("Q25379", WorkType.PLAY), // play
            Map.entry("Q2743", WorkType.PLAY), // musical play
            Map.entry("Q11424", WorkType.FILM), // film
            Map.entry("Q24862", WorkType.FILM), // short film
            Map.entry("Q93204", WorkType.FILM), // documentary film
            Map.entry("Q202866", WorkType.FILM), // animated film
            Map.entry("Q5398426", WorkType.FILM), // television series
            Map.entry("Q15416", WorkType.FILM), // television program
            Map.entry("Q482994", WorkType.ALBUM), // album
            Map.entry("Q134556", WorkType.SINGLE), // single
            Map.entry("Q7366", WorkType.SONG), // song
            Map.entry("Q105543609", WorkType.COMPOSITION), // musical work/composition
            Map.entry("Q207628", WorkType.COMPOSITION), // composed musical work
            Map.entry("Q464980", WorkType.EXHIBITION), // exhibition
            Map.entry("Q20437094", WorkType.MEDIA_WORK), // installation artwork
            Map.entry("Q7889", WorkType.MEDIA_WORK)); // video game

    private WorkTypes() {
    }

    /**
     * @param classes the P31 values of the work
     * @param main    the creator's main discipline
     */
    public static WorkType of(WorkRelation relation, Set<String> classes, Discipline main) {
        return switch (relation) {
            case ALBUM -> WorkType.ALBUM;
            case CAST -> WorkType.ROLE;
            case DIRECTOR -> WorkType.FILM;
            case ARCHITECT -> WorkType.BUILDING;
            case AUTHOR -> byClass(classes, WorkType.BOOK);
            case CREATOR, NOTABLE -> byClass(classes, byDiscipline(main));
        };
    }

    private static WorkType byClass(Set<String> classes, WorkType otherwise) {
        if (classes != null) {
            for (String c : classes) {
                WorkType type = CLASSES.get(c);
                if (type != null) {
                    return type;
                }
            }
        }
        return otherwise;
    }

    /** What a notable work of an artist usually is when its class says nothing. */
    static WorkType byDiscipline(Discipline main) {
        return switch (main) {
            case MUSIC -> WorkType.COMPOSITION;
            case PAINTING -> WorkType.PAINTING;
            case SCULPTURE -> WorkType.SCULPTURE;
            case ARCHITECTURE_DESIGN -> WorkType.BUILDING;
            case ACTING -> WorkType.ROLE;
            case DIRECTING -> WorkType.FILM;
            case LITERATURE -> WorkType.BOOK;
            case DIGITAL_MEDIA -> WorkType.MEDIA_WORK;
        };
    }

    /** The types shown with their picture (a painting, not a book cover). */
    public static boolean isVisual(WorkType type) {
        return type == WorkType.PAINTING || type == WorkType.SCULPTURE || type == WorkType.BUILDING
                || type == WorkType.MEDIA_WORK;
    }
}
