package com.nashi.media;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;

/**
 * Object storage for photos and uploaded audio. Keys are plain paths ({@code uploads/{uploadId}/...},
 * {@code submissions/{id}/{n}.jpg}, {@code artists/{aid}/...}); only the {@code artists/} prefix is publicly readable,
 * {@code uploads/} and {@code submissions/} stay private.
 */
public interface FileStorage {

    void put(String key, byte[] bytes, String contentType);

    /**
     * Stores a file from disk (an uploaded track, up to 20 MB) without holding it in memory where the storage can
     * stream; the default reads it whole.
     */
    default void putFile(String key, Path file, String contentType) {
        try {
            put(key, Files.readAllBytes(file), contentType);
        } catch (IOException e) {
            throw new UncheckedIOException("Could not read " + file, e);
        }
    }

    /**
     * @return the object's bytes
     * @throws software.amazon.awssdk.services.s3.model.NoSuchKeyException if the key does not exist (never returns null)
     */
    byte[] get(String key);

    /**
     * Server-side copy inside the bucket; content type is kept.
     *
     * @throws software.amazon.awssdk.services.s3.model.NoSuchKeyException if {@code fromKey} does not exist
     */
    void copy(String fromKey, String toKey);

    /** Deletes the object; deleting a missing key is not an error. */
    void delete(String key);

    /** @return the public address of the object: {@code publicBaseUrl + "/" + key} */
    String publicUrl(String key);
}
