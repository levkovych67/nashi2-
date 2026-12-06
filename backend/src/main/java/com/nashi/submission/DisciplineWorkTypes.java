package com.nashi.submission;

import com.nashi.artist.Discipline;
import com.nashi.artist.WorkType;

import java.util.Collection;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Which work types a submission may name, by its disciplines (D-161), and which may carry a track. {@code OTHER} goes
 * with any discipline. A track goes only with the music types; a picture (a cover, a still, a poster) with any.
 */
public final class DisciplineWorkTypes {

    private static final Map<Discipline, Set<WorkType>> TYPES = new EnumMap<>(Discipline.class);
    private static final Set<WorkType> WITH_AUDIO = EnumSet.of(WorkType.SONG, WorkType.SINGLE, WorkType.ALBUM,
            WorkType.COMPOSITION);

    static {
        TYPES.put(Discipline.MUSIC, EnumSet.of(WorkType.SONG, WorkType.SINGLE, WorkType.ALBUM, WorkType.COMPOSITION));
        TYPES.put(Discipline.PAINTING, EnumSet.of(WorkType.PAINTING, WorkType.EXHIBITION));
        TYPES.put(Discipline.SCULPTURE, EnumSet.of(WorkType.SCULPTURE, WorkType.EXHIBITION));
        TYPES.put(Discipline.ARCHITECTURE_DESIGN, EnumSet.of(WorkType.BUILDING, WorkType.OTHER));
        TYPES.put(Discipline.ACTING, EnumSet.of(WorkType.ROLE, WorkType.FILM, WorkType.PLAY));
        TYPES.put(Discipline.DIRECTING, EnumSet.of(WorkType.FILM, WorkType.PLAY));
        TYPES.put(Discipline.LITERATURE, EnumSet.of(WorkType.BOOK, WorkType.POETRY, WorkType.PLAY));
        TYPES.put(Discipline.DIGITAL_MEDIA, EnumSet.of(WorkType.MEDIA_WORK));
    }

    private DisciplineWorkTypes() {
    }

    /** The types of these disciplines, and {@code OTHER}. */
    public static Set<WorkType> allowed(Collection<Discipline> disciplines) {
        Set<WorkType> allowed = EnumSet.of(WorkType.OTHER);
        if (disciplines != null) {
            disciplines.stream().filter(d -> d != null).forEach(d -> allowed.addAll(TYPES.get(d)));
        }
        return allowed;
    }

    public static boolean allowed(List<Discipline> disciplines, WorkType type) {
        return type != null && allowed(disciplines).contains(type);
    }

    /** A work of this type may carry an uploaded track. */
    public static boolean takesAudio(WorkType type) {
        return WITH_AUDIO.contains(type);
    }
}
