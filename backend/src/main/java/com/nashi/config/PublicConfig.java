package com.nashi.config;

/** {@code GET /config/public} ({@code docs/02-contracts.md} 2.11); {@code turnstileSiteKey} is {@code null} while off. */
public record PublicConfig(int fragmentSeconds, MapConfig map, LikesConfig likes, SubmissionConfig submission,
                           String turnstileSiteKey) {

    public record MapConfig(int regionMaxZoom, int placeMaxZoom, int minZoom, int maxZoom) {
    }

    public record LikesConfig(int batchMax, int flushMs) {
    }

    /** The limits of the old form ({@code maxImages}) and of the profile form (D-159, D-161); {@code profileFlow}: D-171. */
    public record SubmissionConfig(int maxImages, int maxImageMb, int summaryMin, int summaryMax, int maxPhotos,
                                   int maxWorks, int maxAudio, int maxAudioMb, int maxTotalMb, int biographyMax,
                                   boolean profileFlow) {

        static SubmissionConfig of(NashiProperties.SubmissionProps p) {
            return new SubmissionConfig(p.maxImages(), p.maxImageMb(), p.summaryMin(), p.summaryMax(), p.maxPhotos(),
                    p.maxWorks(), p.maxAudio(), p.maxAudioMb(), p.maxTotalMb(), p.biographyMax(), p.profileFlow());
        }
    }
}
