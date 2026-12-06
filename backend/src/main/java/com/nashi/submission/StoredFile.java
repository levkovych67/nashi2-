package com.nashi.submission;

import com.nashi.upload.UploadKind;

/**
 * A file of a profile submission, copied from its upload to the private {@code submissions/{sid}/} (D-163):
 * {@code key} and, for an image, {@code thumbKey}; the type the server found, the size and SHA-256 of the bytes as
 * sent, the stored image's size or the track's length, and the file name as sent (only the moderators see it).
 */
public record StoredFile(UploadKind kind, String key, String thumbKey, String contentType, long bytes, String sha256,
                         Integer width, Integer height, Integer durationSec, String originalName) {

    /** The first 8 hex digits of {@code sha256}: the name of the artist's copy ({@code w-{sha8}.jpg}, D-165). */
    public String sha8() {
        return sha256 == null || sha256.length() < 8 ? null : sha256.substring(0, 8);
    }

    /** The extension of the stored file ({@code jpg}, {@code mp3}, {@code m4a}). */
    public String extension() {
        int dot = key.lastIndexOf('.');
        return dot < 0 ? "" : key.substring(dot + 1);
    }
}
