package com.nashi.wiki;

import java.util.Set;

/**
 * One row of a works query ({@link WikiQueries#albums}, {@link WikiQueries#works}). An album can come in several rows
 * (two release dates); {@link WorkSelector} keeps one per creator.
 *
 * @param creator         QID of the artist or author
 * @param work            QID of the work
 * @param title           uk label, else en label; null when the work has neither
 * @param year            of publication or inception
 * @param imageFile       Commons file name of P18 (the picture, the cover), without "File:"
 * @param ukTitle         title of the uk.wikipedia article about the work
 * @param notable         the creator lists it as a notable work (P800)
 * @param relation        how the query tied the work to the creator
 * @param classes         what the work is an instance of (P31); empty when the query did not ask
 */
public record WorkRow(
        String creator,
        String work,
        String title,
        Integer year,
        String imageFile,
        String ukTitle,
        boolean notable,
        WorkRelation relation,
        Set<String> classes) {

    public WorkRow {
        classes = classes == null ? Set.of() : Set.copyOf(classes);
    }

    /** A row of the albums query. */
    public WorkRow(String creator, String work, String title, Integer year, String imageFile, String ukTitle,
                   boolean notable) {
        this(creator, work, title, year, imageFile, ukTitle, notable, WorkRelation.ALBUM, Set.of());
    }
}
