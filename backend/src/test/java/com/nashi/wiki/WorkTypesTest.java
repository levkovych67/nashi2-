package com.nashi.wiki;

import com.nashi.artist.Discipline;
import com.nashi.artist.WorkType;
import org.junit.jupiter.api.Test;

import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class WorkTypesTest {

    @Test
    void theRelationDecidesWhereItSaysAll() {
        assertEquals(WorkType.ALBUM, WorkTypes.of(WorkRelation.ALBUM, Set.of("Q11424"), Discipline.MUSIC));
        assertEquals(WorkType.ROLE, WorkTypes.of(WorkRelation.CAST, Set.of("Q11424"), Discipline.ACTING));
        assertEquals(WorkType.FILM, WorkTypes.of(WorkRelation.DIRECTOR, Set.of("Q25379"), Discipline.DIRECTING));
        assertEquals(WorkType.BUILDING, WorkTypes.of(WorkRelation.ARCHITECT, Set.of(), Discipline.ARCHITECTURE_DESIGN));
    }

    @Test
    void writtenWorksAreBooksUnlessTheyArePoemsOrPlays() {
        assertEquals(WorkType.BOOK, WorkTypes.of(WorkRelation.AUTHOR, Set.of("Q8261"), Discipline.LITERATURE));
        assertEquals(WorkType.POETRY, WorkTypes.of(WorkRelation.AUTHOR, Set.of("Q12106333"), Discipline.LITERATURE));
        assertEquals(WorkType.PLAY, WorkTypes.of(WorkRelation.AUTHOR, Set.of("Q25379"), Discipline.LITERATURE));
        assertEquals(WorkType.BOOK, WorkTypes.of(WorkRelation.AUTHOR, Set.of("Q99"), Discipline.LITERATURE));
    }

    @Test
    void createdAndNotableWorksGoByClassElseByTheMainDiscipline() {
        assertEquals(WorkType.SCULPTURE, WorkTypes.of(WorkRelation.CREATOR, Set.of("Q179700"), Discipline.PAINTING));
        assertEquals(WorkType.PAINTING, WorkTypes.of(WorkRelation.CREATOR, Set.of(), Discipline.PAINTING));
        assertEquals(WorkType.MEDIA_WORK, WorkTypes.of(WorkRelation.CREATOR, Set.of(), Discipline.DIGITAL_MEDIA));
        assertEquals(WorkType.SONG, WorkTypes.of(WorkRelation.NOTABLE, Set.of("Q7366"), Discipline.MUSIC));
        assertEquals(WorkType.COMPOSITION, WorkTypes.of(WorkRelation.NOTABLE, Set.of(), Discipline.MUSIC));
        assertEquals(WorkType.FILM, WorkTypes.of(WorkRelation.NOTABLE, Set.of("Q11424"), Discipline.ACTING));
        assertEquals(WorkType.ROLE, WorkTypes.of(WorkRelation.NOTABLE, Set.of(), Discipline.ACTING));
    }

    @Test
    void onlyPicturesOfVisualWorksAreShown() {
        assertTrue(WorkTypes.isVisual(WorkType.PAINTING));
        assertTrue(WorkTypes.isVisual(WorkType.BUILDING));
        assertFalse(WorkTypes.isVisual(WorkType.BOOK));
        assertFalse(WorkTypes.isVisual(WorkType.ALBUM));
    }
}
