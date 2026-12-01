package com.nashi.enrichment;

import com.nashi.artist.ArtistSource;
import com.nashi.artist.ArtistStatus;
import com.nashi.artist.Discipline;
import com.nashi.artist.LifeDates;
import com.nashi.artist.MusicianKind;
import com.nashi.musician.MusicianDetails;
import io.swagger.v3.oas.annotations.media.Schema;

import java.time.Instant;
import java.util.List;

/**
 * One artist in {@code GET /api/v2/admin/enrichment/artists}: what the scraper looks sources up by, and the stamp of
 * the enrichment it already has ({@code null} when none). {@code links} are the artist's own, not the enrichment's;
 * {@code disciplines} (the main one first) pick the scraper's sources and prompt (D-141).
 */
public record EnrichmentTarget(String id, String slug, String name, MusicianKind kind, List<Discipline> disciplines,
                               ArtistStatus status,
                               ArtistSource source, String wikidataId, String wikiTitle, LifeDates dates,
                               String placeName, List<MusicianDetails.LinkDto> links, String youtubeChannelUrl,
                               Stamp enrichment) {

    @Schema(name = "EnrichmentStamp")
    public record Stamp(String contentHash, Instant updatedAt) {
    }

    @Schema(name = "EnrichmentTargetsPage")
    public record Page(List<EnrichmentTarget> items, int page, int size, long total) {
    }
}
