package com.nashi.artist;

import io.swagger.v3.oas.annotations.media.Schema;

/** Where an artist record came from ({@code docs/02-contracts.md} section 3). */
@Schema(enumAsRef = true)
public enum ArtistSource {
    WIKIPEDIA, SUBMISSION, V1_MIGRATION;

    /**
     * Added by people, not by the scrape (D-169): a moderated suggestion of an artist or a visitor, here or through the
     * form of V1. Their pins are yellow ({@code MapPin.submitted}); enrichment by the scraper does not change it.
     */
    public boolean submitted() {
        return this == SUBMISSION || this == V1_MIGRATION;
    }
}
