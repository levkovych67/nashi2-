package com.nashi.enrichment;

import org.junit.jupiter.api.Test;

import static com.nashi.enrichment.MusicEmbedKind.*;
import static com.nashi.enrichment.MusicProvider.*;
import static org.assertj.core.api.Assertions.assertThat;

class MusicEmbedIdsTest {

    private static void check(MusicProvider p, MusicEmbedKind k, String ok, String bad) {
        assertThat(MusicEmbedIds.isValid(p, k, ok)).as("%s/%s %s", p, k, ok).isTrue();
        assertThat(MusicEmbedIds.isValid(p, k, bad)).as("%s/%s %s", p, k, bad).isFalse();
    }

    @Test
    void spotify() {
        for (MusicEmbedKind k : new MusicEmbedKind[] {ARTIST, ALBUM, TRACK, PLAYLIST}) {
            check(SPOTIFY, k, "4iV5W9uYEdYUVa79Axb7Rh", "short");
        }
        assertThat(MusicEmbedIds.isValid(SPOTIFY, TRACK, "4iV5W9uYEdYUVa79Axb7R/")).isFalse();
    }

    @Test
    void deezer() {
        for (MusicEmbedKind k : new MusicEmbedKind[] {ARTIST, ALBUM, TRACK, PLAYLIST}) {
            check(DEEZER, k, "1234567", "12ab");
        }
        assertThat(MusicEmbedIds.isValid(DEEZER, ALBUM, "1234567890123")).isFalse();
    }

    @Test
    void appleMusic() {
        check(APPLE_MUSIC, ALBUM, "1440857781", "1440:1");
        check(APPLE_MUSIC, TRACK, "1440857781:1440857790", "1440857781");
        check(APPLE_MUSIC, PLAYLIST, "pl.u-abc123", "u-abc123");
        assertThat(MusicEmbedIds.isValid(APPLE_MUSIC, ARTIST, "1440857781")).isFalse();
    }

    @Test
    void soundcloud() {
        check(SOUNDCLOUD, ARTIST, "some_artist-1", "Some/Artist");
        check(SOUNDCLOUD, TRACK, "artist/track-name", "artist");
        check(SOUNDCLOUD, PLAYLIST, "artist/sets/my-set", "artist/my-set");
        assertThat(MusicEmbedIds.isValid(SOUNDCLOUD, ALBUM, "artist")).isFalse();
    }

    @Test
    void bandcamp() {
        check(BANDCAMP, ALBUM, "123456", "abc");
        check(BANDCAMP, TRACK, "123456", "1/2");
        assertThat(MusicEmbedIds.isValid(BANDCAMP, ARTIST, "123456")).isFalse();
        assertThat(MusicEmbedIds.isValid(BANDCAMP, PLAYLIST, "123456")).isFalse();
    }

    @Test
    void nullsAreInvalid() {
        assertThat(MusicEmbedIds.isValid(null, TRACK, "1")).isFalse();
        assertThat(MusicEmbedIds.isValid(DEEZER, null, "1")).isFalse();
        assertThat(MusicEmbedIds.isValid(DEEZER, TRACK, null)).isFalse();
    }
}
