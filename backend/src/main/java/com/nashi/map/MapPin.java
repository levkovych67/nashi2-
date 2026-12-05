package com.nashi.map;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.nashi.artist.Discipline;
import com.nashi.artist.MusicianKind;
import com.nashi.geo.Region;

import java.util.List;

/**
 * One pin of {@code GET /map/pins}; {@code thumbUrl} is the small avatar of the portrait
 * ({@code ImageUrls.portraitAvatar}), absent when the artist has no photo. {@code hasTrack}: the profile has a Deezer
 * track the map's random music can play (D-98). {@code disciplines}: the main one first (D-137), never empty.
 * {@code independenceBorn}: {@code true} for an artist born in independent Ukraine (D-156), {@code submitted}: for one
 * added by people ({@link com.nashi.artist.ArtistSource#submitted()}, D-169); each absent ({@code null}) otherwise.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record MapPin(String id, String slug, String name, MusicianKind kind, double lat, double lon, Region region,
                     String placeId, String thumbUrl, boolean hasAudio, boolean hasTrack,
                     List<Discipline> disciplines, Boolean independenceBorn,
                     Boolean submitted) {
}
