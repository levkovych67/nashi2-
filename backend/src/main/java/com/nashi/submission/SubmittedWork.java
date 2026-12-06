package com.nashi.submission;

import com.nashi.artist.WorkType;

/** A work of a profile submission (D-159): its file ({@code null} for a work given only by its link). */
public record SubmittedWork(String title, Integer year, WorkType type, String url, String description,
                            StoredFile file) {
}
