package com.nashi.artist;

import io.swagger.v3.oas.annotations.media.Schema;

/** Visibility of an artist ({@code docs/02-contracts.md} section 3). */
@Schema(enumAsRef = true)
public enum ArtistStatus {
    PUBLISHED, HIDDEN
}
