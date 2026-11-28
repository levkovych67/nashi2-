package com.nashi.enrichment;

import java.util.regex.Pattern;

/** Allowed {@code externalId} formats per provider and kind; the same rules live in the web embeds whitelist. */
public final class MusicEmbedIds {

    private static final Pattern SPOTIFY = Pattern.compile("^[A-Za-z0-9]{22}$");
    private static final Pattern NUMERIC = Pattern.compile("^\\d{1,12}$");
    private static final Pattern APPLE_TRACK = Pattern.compile("^\\d{1,12}:\\d{1,12}$");
    private static final Pattern APPLE_PLAYLIST = Pattern.compile("^pl\\.[A-Za-z0-9-]{1,64}$");
    private static final Pattern SC_ARTIST = Pattern.compile("^[a-z0-9_-]{1,64}$");
    private static final Pattern SC_TRACK = Pattern.compile("^[a-z0-9_-]{1,64}/[a-z0-9_-]{1,128}$");
    private static final Pattern SC_PLAYLIST = Pattern.compile("^[a-z0-9_-]{1,64}/sets/[a-z0-9_-]{1,128}$");

    private MusicEmbedIds() {
    }

    public static boolean isValid(MusicProvider provider, MusicEmbedKind kind, String externalId) {
        if (provider == null || kind == null || externalId == null) {
            return false;
        }
        Pattern p = switch (provider) {
            case SPOTIFY -> SPOTIFY;
            case DEEZER -> NUMERIC;
            case APPLE_MUSIC -> switch (kind) {
                case ALBUM -> NUMERIC;
                case TRACK -> APPLE_TRACK;
                case PLAYLIST -> APPLE_PLAYLIST;
                case ARTIST -> null;
            };
            case SOUNDCLOUD -> switch (kind) {
                case ARTIST -> SC_ARTIST;
                case TRACK -> SC_TRACK;
                case PLAYLIST -> SC_PLAYLIST;
                case ALBUM -> null;
            };
            case BANDCAMP -> kind == MusicEmbedKind.ALBUM || kind == MusicEmbedKind.TRACK ? NUMERIC : null;
        };
        return p != null && p.matcher(externalId).matches();
    }
}
