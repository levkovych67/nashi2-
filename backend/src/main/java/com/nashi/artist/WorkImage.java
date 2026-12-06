package com.nashi.artist;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonProperty;
import io.swagger.v3.oas.annotations.media.Schema;
import org.springframework.data.annotation.PersistenceCreator;

/**
 * A picture of a work. From Commons: by its original address (about 800 px), its thumbnail (about 400 px) and its
 * credit. Uploaded with a submission (D-165): stored by us under {@code key} and {@code thumbKey}
 * ({@code artists/{aid}/w-{sha8}.jpg}), without a credit; the mapper turns the keys into public URLs. The keys never
 * leave the server (and the scraper cannot set them); the API says {@code uploaded} instead.
 */
public record WorkImage(String url, String thumbUrl, ImageCredit credit, @JsonIgnore String key,
                        @JsonIgnore String thumbKey) {

    @PersistenceCreator
    public WorkImage {
    }

    /** A picture from Commons. */
    public WorkImage(String url, String thumbUrl, ImageCredit credit) {
        this(url, thumbUrl, credit, null, null);
    }

    /** A picture we store (uploaded with a submission). */
    public static WorkImage stored(String key, String thumbKey) {
        return new WorkImage(null, null, null, key, thumbKey);
    }

    @JsonProperty(value = "uploaded", access = JsonProperty.Access.READ_ONLY)
    @Schema(description = "true — файл зберігаємо ми (завантажив заявник)")
    public boolean uploaded() {
        return key != null;
    }
}
