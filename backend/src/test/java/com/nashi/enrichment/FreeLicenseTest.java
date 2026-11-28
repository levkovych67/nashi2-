package com.nashi.enrichment;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;

class FreeLicenseTest {

    @ParameterizedTest
    @ValueSource(strings = {"CC0", "CC0 1.0", "cc0-1.0", "Public domain", "public-domain", "PUBLIC DOMAIN", "PD",
            "PD-old", "PD-US", "pd-old-70", "CC BY 4.0", "CC-BY-4.0", "cc by 2.0", "CC BY 2.5", "CC BY-SA 3.0",
            "CC BY-SA 4.0", "cc-by-sa-2.0", "CC BY SA 4.0", " CC BY-SA 3.0 "})
    void freeLicenses(String license) {
        assertThat(FreeLicense.isFree(license)).as(license).isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {"CC BY-NC 4.0", "CC BY-NC-SA 4.0", "CC BY-NC-ND 3.0", "cc-by-nc-2.0", "CC BY-ND 4.0",
            "CC BY-ND-2.0", "All rights reserved", "", "  ", "Copyrighted", "CC BY-SA 4.0 NC"})
    void notFreeLicenses(String license) {
        assertThat(FreeLicense.isFree(license)).as(license).isFalse();
    }

    @Test
    void nullIsNotFree() {
        assertThat(FreeLicense.isFree(null)).isFalse();
    }
}
