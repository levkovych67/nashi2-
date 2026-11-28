package com.nashi.artist;

import io.swagger.v3.oas.annotations.media.Schema;

/** Where an artist record came from ({@code docs/02-contracts.md} section 3). */
@Schema(enumAsRef = true)
public enum ArtistSource {
    WIKIPEDIA, SUBMISSION, V1_MIGRATION
}
