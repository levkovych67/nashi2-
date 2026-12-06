package com.nashi.upload;

import lombok.Builder;
import lombok.Data;
import lombok.ToString;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.List;

/**
 * A file of {@code POST /uploads} waiting for its submission ({@code docs/02-contracts.md} section 3,
 * {@code uploads}; D-163). The id is the {@code uploadId}: 128 random bits in base64url, not an ObjectId, so it cannot
 * be guessed. The files lie privately under {@code uploads/{id}/}: an image as {@code image.jpg} and
 * {@code thumb.jpg} (re-encoded), a track as {@code audio.mp3} or {@code audio.m4a} (without tags). {@code bytes} is
 * the size of the file as sent, {@code sha256} the digest of those bytes. A submission takes the upload once
 * ({@code claimedBy} = its id); {@code UploadCleanupJob} removes every upload older than {@code nashi.uploads.ttl}.
 */
@Document("uploads")
@Data
@Builder
public class Upload {

    @Id
    private String id;
    private UploadPurpose purpose;
    private UploadKind kind;
    /** The main file: the display JPEG or the track. */
    private String key;
    /** The 400 px square of an image; {@code null} for a track. */
    private String thumbKey;
    /** Every key under {@code uploads/{id}/}, for cleaning up. */
    private List<String> keys;
    private String contentType;
    private long bytes;
    private String sha256;
    private Integer width;
    private Integer height;
    private Integer durationSec;
    private String titleHint;
    /** The file name as sent, at most 100 characters; only the moderators see it. */
    @ToString.Exclude
    private String originalName;
    private String ipHash;
    private Instant createdAt;
    private String claimedBy;
    private Instant claimedAt;
}
