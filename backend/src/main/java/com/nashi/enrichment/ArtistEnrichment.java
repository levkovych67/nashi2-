package com.nashi.enrichment;

import com.nashi.artist.ImageAsset;
import com.nashi.artist.Link;
import com.nashi.artist.Video;
import com.nashi.artist.Work;

import java.time.Instant;
import java.util.List;

/** The enrichment of an artist (D-70): replaced as a whole, never merged into the Wikipedia fields. */
public record ArtistEnrichment(String contentHash, String aiModel, Biography biography, List<ImageAsset> images,
                               List<Work> works, List<Video> videos, List<MusicEmbed> music, List<Project> projects,
                               List<Product> products, List<Link> links, Instant updatedAt) {
}
