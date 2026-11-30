package com.nashi.map;

import com.nashi.enrichment.ArtistEnrichment;
import com.nashi.enrichment.MusicEmbed;
import com.nashi.enrichment.MusicEmbedKind;
import com.nashi.enrichment.MusicProvider;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** The rule behind {@code MapPin.hasTrack} (D-98): a valid Deezer TRACK among the embeds the profile shows. */
class MapPinTrackTest {

    private static MusicEmbed embed(MusicProvider provider, MusicEmbedKind kind, String id) {
        return new MusicEmbed(provider, kind, id, "T", "https://example.com/" + id);
    }

    private static ArtistEnrichment music(List<MusicEmbed> music) {
        return new ArtistEnrichment(null, null, null, null, null, null, music, null, null, null, null);
    }

    @Test
    void aValidDeezerTrackCounts() {
        assertThat(MapService.hasTrack(music(List.of(
                embed(MusicProvider.SPOTIFY, MusicEmbedKind.ARTIST, "4iV5W9uYEdYUVa79Axb7Rh"),
                embed(MusicProvider.DEEZER, MusicEmbedKind.TRACK, "3135556"))))).isTrue();
    }

    @Test
    void deezerArtistOrAlbumAndOtherProvidersDoNot() {
        assertThat(MapService.hasTrack(music(List.of(
                embed(MusicProvider.DEEZER, MusicEmbedKind.ARTIST, "796042"),
                embed(MusicProvider.DEEZER, MusicEmbedKind.ALBUM, "302127"),
                embed(MusicProvider.SPOTIFY, MusicEmbedKind.TRACK, "4iV5W9uYEdYUVa79Axb7Rh"),
                embed(MusicProvider.APPLE_MUSIC, MusicEmbedKind.TRACK, "1033595614:1033596607"))))).isFalse();
    }

    @Test
    void anInvalidDeezerTrackIdDoesNot() {
        assertThat(MapService.hasTrack(music(List.of(embed(MusicProvider.DEEZER, MusicEmbedKind.TRACK, "12ab"))))).isFalse();
    }

    @Test
    void noEnrichmentOrNoMusicDoesNot() {
        assertThat(MapService.hasTrack(null)).isFalse();
        assertThat(MapService.hasTrack(music(null))).isFalse();
        assertThat(MapService.hasTrack(music(List.of()))).isFalse();
    }

    @Test
    void onlyTheEmbedsTheProfileShows() {
        // the profile lists the first 20 valid embeds: a track after them never reaches the client
        List<MusicEmbed> many = new ArrayList<>();
        for (int i = 0; i < 20; i++) many.add(embed(MusicProvider.DEEZER, MusicEmbedKind.ALBUM, String.valueOf(1000 + i)));
        many.add(embed(MusicProvider.DEEZER, MusicEmbedKind.TRACK, "3135556"));
        assertThat(MapService.hasTrack(music(many))).isFalse();
        // invalid embeds are dropped first, so they do not push a track out
        List<MusicEmbed> withInvalid = new ArrayList<>();
        for (int i = 0; i < 25; i++) withInvalid.add(embed(MusicProvider.DEEZER, MusicEmbedKind.ALBUM, "bad" + i));
        withInvalid.add(embed(MusicProvider.DEEZER, MusicEmbedKind.TRACK, "3135556"));
        assertThat(MapService.hasTrack(music(withInvalid))).isTrue();
    }
}
