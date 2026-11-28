package com.nashi.enrichment;

import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Whether a photo's license lets us keep a copy (D-72): CC0, public domain ({@code PD}, {@code PD-old} and the
 * like), CC BY and CC BY-SA of any version. Case, hyphens, underscores and spaces do not matter
 * ({@code CC-BY-SA-4.0} = {@code cc by sa 4.0}). NonCommercial and NoDerivatives licenses, "all rights reserved" and
 * an unknown or missing license are not free.
 */
public final class FreeLicense {

    /** Applied to the license lower-cased, with runs of spaces, hyphens and underscores turned into one space. */
    private static final Pattern FREE = Pattern.compile(
            "cc0( \\d+(\\.\\d+)?)?"
                    + "|public domain"
                    + "|pd( [a-z0-9.]+)*"
                    + "|cc by( sa)?( \\d+(\\.\\d+)?)?");

    private FreeLicense() {
    }

    public static boolean isFree(String license) {
        if (license == null) {
            return false;
        }
        String normalized = license.toLowerCase(Locale.ROOT).replaceAll("[\\s_-]+", " ").strip();
        return FREE.matcher(normalized).matches();
    }
}
