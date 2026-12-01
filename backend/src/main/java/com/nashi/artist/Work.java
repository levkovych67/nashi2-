package com.nashi.artist;

import org.springframework.data.annotation.PersistenceCreator;

/**
 * A work of the artist. {@code image} is a picture of it on Wikimedia Commons, linked and never stored (D-140), or
 * {@code null}.
 */
public record Work(String title, Integer year, WorkType type, String url, WorkImage image) {

    @PersistenceCreator
    public Work {
    }

    /** A work without a picture. */
    public Work(String title, Integer year, WorkType type, String url) {
        this(title, year, type, url, null);
    }
}
