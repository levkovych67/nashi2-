package com.nashi.musician;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.nashi.artist.MusicianKind;
import com.nashi.geo.Region;

import java.time.Instant;

/** {@code MusicianListItem} of the contract; {@code thumbUrl} is the small avatar of the portrait
 * ({@code ImageUrls.portraitAvatar}), absent (not null) when the musician has no image;
 * {@code publishedAt} is {@code Artist.publishedAt}, else {@code createdAt}, else absent. */
public record MusicianListItem(String id, String slug, String name, MusicianKind kind,
                               @JsonInclude(JsonInclude.Include.NON_NULL) String thumbUrl,
                               String placeName, Region region, long likesCount, boolean hasAudio,
                               @JsonInclude(JsonInclude.Include.NON_NULL) Instant publishedAt) {
}
