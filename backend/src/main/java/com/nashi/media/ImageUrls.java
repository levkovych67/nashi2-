package com.nashi.media;

import com.nashi.artist.Artist;
import com.nashi.artist.ImageAsset;

import java.util.List;

/** Public URLs of stored images, shared by the list and map DTOs. */
public final class ImageUrls {

    private ImageUrls() {
    }

    /** The stored thumbnail wins over an external one; {@code null} when the image has neither. */
    public static String thumb(ImageAsset image, FileStorage storage) {
        return image.thumbKey() != null ? storage.publicUrl(image.thumbKey()) : image.thumbUrl();
    }

    /**
     * The thumbnail of the artist's portrait on the pin and in the lists: the first Wikipedia photo, else the first
     * photo the enrichment found (the order of the profile's gallery); {@code null} without either.
     */
    public static String portraitThumb(Artist artist, FileStorage storage) {
        ImageAsset portrait = first(artist.getImages());
        if (portrait == null && artist.getEnrichment() != null) {
            portrait = first(artist.getEnrichment().images());
        }
        return portrait == null ? null : thumb(portrait, storage);
    }

    private static ImageAsset first(List<ImageAsset> images) {
        return images == null || images.isEmpty() ? null : images.get(0);
    }
}
