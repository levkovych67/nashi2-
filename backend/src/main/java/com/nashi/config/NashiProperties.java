package com.nashi.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

import java.util.List;

/**
 * Application settings under {@code nashi.*}. Defaults are the values of {@code docs/02-contracts.md} 2.11
 * ({@code GET /api/v2/config/public}). Nested types end in {@code Props} so they never shadow {@code java.util.Map}
 * or domain types such as {@code Submission}. Storage ({@code nashi.s3.*}) and Telegram ({@code nashi.telegram.*})
 * have their own properties classes.
 *
 * @param siteBaseUrl public site URL without a trailing slash, for links in Telegram messages
 *                    ({@code nashi.site-base-url})
 */
@ConfigurationProperties("nashi")
public record NashiProperties(
        @DefaultValue CorsProps cors,
        @DefaultValue AudioProps audio,
        @DefaultValue MapProps map,
        @DefaultValue LikesProps likes,
        @DefaultValue SubmissionProps submission,
        @DefaultValue SecurityProps security,
        @DefaultValue AdminProps admin,
        @DefaultValue EnrichmentProps enrichment,
        String siteBaseUrl) {

    /** @param allowedOrigins origins or origin patterns ({@code https://*.example}) allowed to call the API */
    public record CorsProps(@DefaultValue List<String> allowedOrigins) {
    }

    /**
     * @param fragmentSeconds length of the random audio fragment
     * @param providers       which external sources of preview clips are on ({@code nashi.audio.providers.*})
     */
    public record AudioProps(@DefaultValue("15") int fragmentSeconds, @DefaultValue ProvidersProps providers) {
    }

    /** Off unless switched on: the legal OK for Deezer and Apple previews is pending. */
    public record ProvidersProps(@DefaultValue ProviderProps deezer, @DefaultValue ProviderProps itunes,
                                 @DefaultValue ProviderProps commons) {
    }

    public record ProviderProps(@DefaultValue("false") boolean enabled) {
    }

    /** Zoom thresholds: regions up to {@code regionMaxZoom}, places up to {@code placeMaxZoom}, then pins. */
    public record MapProps(
            @DefaultValue("7") int regionMaxZoom,
            @DefaultValue("10") int placeMaxZoom,
            @DefaultValue("5") int minZoom,
            @DefaultValue("17") int maxZoom) {
    }

    /** @param batchMax most likes in one request; @param flushMs how long the client collects likes before sending */
    public record LikesProps(@DefaultValue("50") int batchMax, @DefaultValue("600") int flushMs) {
    }

    public record SubmissionProps(
            @DefaultValue("5") int maxImages,
            @DefaultValue("10") int maxImageMb,
            @DefaultValue("30") int summaryMin,
            @DefaultValue("1000") int summaryMax) {
    }

    /** @param ipHashSecret HMAC key for hashing client IPs; production gets it from the secrets file */
    public record SecurityProps(String ipHashSecret) {

        /** The secret is masked: this record can end up in logs. */
        @Override
        public String toString() {
            return "SecurityProps[ipHashSecret=" + Secrets.mask(ipHashSecret) + "]";
        }
    }

    /**
     * @param apiToken bearer token of the admin API ({@code /api/v2/admin/**}, D-74), at least 32 characters;
     *                 empty turns the admin API off (its operations answer 404)
     */
    public record AdminProps(String apiToken) {

        /** The token is masked: this record can end up in logs. */
        @Override
        public String toString() {
            return "AdminProps[apiToken=" + Secrets.mask(apiToken) + "]";
        }
    }

    /**
     * Profile enrichment from the scraper (D-72, D-74).
     *
     * @param storeImageHosts hosts whose freely licensed photos are stored in S3; photos from others stay links
     * @param maxImageBytes   largest photo that is downloaded for storing
     * @param maxBodyBytes    largest {@code PUT} body of the admin API
     */
    public record EnrichmentProps(
            @DefaultValue({"upload.wikimedia.org", "thumb.wikimedia.org"}) List<String> storeImageHosts,
            @DefaultValue("15728640") long maxImageBytes,
            @DefaultValue("524288") long maxBodyBytes) {
    }
}
