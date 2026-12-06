package com.nashi.submission;

import io.swagger.v3.oas.annotations.media.Schema;

/** Who suggests the artist (D-158): {@code SELF} — the artist (or their band), {@code OTHER} — someone else. */
@Schema(enumAsRef = true)
public enum SubmissionRelation {
    SELF, OTHER
}
