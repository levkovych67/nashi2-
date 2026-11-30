package com.nashi.artist;

import org.springframework.data.annotation.PersistenceCreator;

/**
 * {@code key}/{@code thumbKey} are S3 keys of our uploads; {@code url}/{@code thumbUrl} are external (Commons).
 * {@code avatarKey} is the S3 key of the 96 px avatar of this photo that the map pins and the lists show
 * ({@code AvatarBackfillJob} makes it from the stored thumbnail). Code that copies the same photo into a new asset
 * keeps it; a new or changed photo has none until the job runs.
 */
public record ImageAsset(String key, String url, String thumbKey, String thumbUrl, String alt, ImageCredit credit,
                         String avatarKey) {

    /** The constructor Spring Data reads documents with. */
    @PersistenceCreator
    public ImageAsset {
    }

    /** A photo without an avatar yet. */
    public ImageAsset(String key, String url, String thumbKey, String thumbUrl, String alt, ImageCredit credit) {
        this(key, url, thumbKey, thumbUrl, alt, credit, null);
    }
}
