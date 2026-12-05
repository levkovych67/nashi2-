package com.nashi.artist;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** D-169: the artists added by people, whose pins are yellow. */
class ArtistSourceTest {

    @Test
    void suggestionsHereAndThroughTheFormOfV1AreSubmittedTheScrapeIsNot() {
        assertThat(ArtistSource.SUBMISSION.submitted()).isTrue();
        assertThat(ArtistSource.V1_MIGRATION.submitted()).isTrue();
        assertThat(ArtistSource.WIKIPEDIA.submitted()).isFalse();
    }
}
