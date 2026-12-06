package com.nashi.upload;

import java.time.Instant;

/**
 * The {@code 201} body of {@code POST /uploads}: the id to name in the submission and what the server found in the
 * file. {@code width}/{@code height} are those of the stored image (longer side at most 1600), {@code null} for a
 * track; {@code durationSec} and {@code titleHint} (the title of the track's tags, to prefill the work) are
 * {@code null} for an image. The upload must be used in a submission before {@code expiresAt}.
 */
public record UploadAccepted(String uploadId, UploadKind kind, long bytes, Integer width, Integer height,
                             Integer durationSec, String titleHint, Instant expiresAt) {

    static UploadAccepted of(Upload u, Instant expiresAt) {
        return new UploadAccepted(u.getId(), u.getKind(), u.getBytes(), u.getWidth(), u.getHeight(),
                u.getDurationSec(), u.getTitleHint(), expiresAt);
    }
}
