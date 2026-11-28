package com.nashi.enrichment;

import java.time.Instant;
import java.util.List;

/** The answer to a stored enrichment ({@code EnrichmentResult} of the contract). */
public record EnrichmentResult(String artistId, String slug, int storedImages, int linkedImages,
                               List<SkippedImage> skippedImages, Instant updatedAt) {

    /** A photo that was asked to be stored but was not, and why. */
    public record SkippedImage(String url, SkipReason reason) {
    }

    /** {@code NOT_FREE_LICENSE} and {@code HOST_NOT_ALLOWED} leave the photo a link; the others drop it. */
    public enum SkipReason { NOT_FREE_LICENSE, HOST_NOT_ALLOWED, TOO_LARGE, NOT_AN_IMAGE, DOWNLOAD_FAILED }
}
