package com.nashi.media;

import com.nashi.artist.Artist;
import com.nashi.artist.ImageAsset;

import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Public URLs of stored images, shared by the list and map DTOs. */
public final class ImageUrls {

    /**
     * A Deezer CDN photo of any size:
     * {@code https://cdn-images.dzcdn.net/images/<type>/<hash>/<W>x<H>-000000-80-0-0.jpg}. The CDN serves the same
     * photo at any square size, so the avatar is asked for at 96x96 (about 3 KB).
     */
    private static final Pattern DEEZER = Pattern.compile(
            "^(https://cdn-images\\.dzcdn\\.net/images/[a-z_]+/[0-9a-f]+/)\\d{1,4}x\\d{1,4}(-000000-80-0-0\\.jpg)$");

    private ImageUrls() {
    }

    /** The stored thumbnail wins over an external one; {@code null} when the image has neither. */
    public static String thumb(ImageAsset image, FileStorage storage) {
        return image.thumbKey() != null ? storage.publicUrl(image.thumbKey()) : image.thumbUrl();
    }

    /**
     * The smallest picture of a photo that fills the 44 px pin circle: our stored avatar ({@code avatarKey}), else a
     * Deezer CDN photo asked for at 96x96, else {@link #thumb} (the 400 px thumbnail, or the external one).
     */
    public static String avatar(ImageAsset image, FileStorage storage) {
        if (image.avatarKey() != null) {
            return storage.publicUrl(image.avatarKey());
        }
        String deezer = deezerAvatar(image.thumbUrl());
        if (deezer == null) {
            deezer = deezerAvatar(image.url());
        }
        return deezer != null ? deezer : thumb(image, storage);
    }

    /**
     * The avatar ({@link #avatar}) of the artist's portrait on the pin and in the lists: the first Wikipedia photo,
     * else the first photo the enrichment found (the order of the profile's gallery); {@code null} without either.
     */
    public static String portraitAvatar(Artist artist, FileStorage storage) {
        ImageAsset portrait = portrait(artist);
        return portrait == null ? null : avatar(portrait, storage);
    }

    /** The photo the pin and the lists show: the first Wikipedia photo, else the first enrichment photo. */
    public static ImageAsset portrait(Artist artist) {
        ImageAsset portrait = first(artist.getImages());
        if (portrait == null && artist.getEnrichment() != null) {
            portrait = first(artist.getEnrichment().images());
        }
        return portrait;
    }

    /** The 96x96 variant of a Deezer CDN photo URL; {@code null} for any other URL. */
    static String deezerAvatar(String url) {
        if (url == null) {
            return null;
        }
        Matcher m = DEEZER.matcher(url);
        return m.matches() ? m.group(1) + "96x96" + m.group(2) : null;
    }

    private static ImageAsset first(List<ImageAsset> images) {
        return images == null || images.isEmpty() ? null : images.get(0);
    }
}
