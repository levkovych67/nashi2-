package com.nashi.artist;

import org.springframework.data.annotation.PersistenceCreator;

/**
 * A work of the artist. {@code image} is a picture of it: on Wikimedia Commons, linked and never stored (D-140), or
 * uploaded with a submission and stored by us (D-165); or {@code null}. {@code clipId} names the artist's own
 * {@link AudioClip} of an uploaded track (D-165), so the work plays as a fragment; {@code null} without one. Input of
 * the enrichment scraper never sets it.
 */
public record Work(String title, Integer year, WorkType type, String url, WorkImage image, String clipId) {

    @PersistenceCreator
    public Work {
    }

    /** A work without a track. */
    public Work(String title, Integer year, WorkType type, String url, WorkImage image) {
        this(title, year, type, url, image, null);
    }

    /** A work without a picture. */
    public Work(String title, Integer year, WorkType type, String url) {
        this(title, year, type, url, null, null);
    }

    /** Uploaded with a submission (D-165): its picture is stored by us or it has its own track. */
    public boolean uploaded() {
        return clipId != null || (image != null && image.key() != null);
    }

    /** This work without a track: what the enrichment scraper may set. */
    public Work withoutClip() {
        return clipId == null ? this : new Work(title, year, type, url, image, null);
    }
}
