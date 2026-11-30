package com.nashi.artist;

/**
 * Published after an artist is created or its status, origin, pin, name or photo changes (not after likes), so the
 * map snapshot can be rebuilt. {@code artistId} is {@code null} when it stands for a batch of artists (the avatars of
 * {@code AvatarBackfillJob}); the only listener, the map snapshot, just drops its cache either way.
 */
public record ArtistChangedEvent(String artistId) {
}
