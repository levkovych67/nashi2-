package com.nashi.enrichment;

import com.nashi.artist.ImageCredit;
import com.nashi.artist.LinkPlatform;
import com.nashi.artist.Video;
import com.nashi.artist.Work;

import java.util.List;

/**
 * The body of {@code PUT /api/v2/admin/enrichment/artists/{id}} ({@code EnrichmentInput} of the contract): the whole
 * enrichment of one artist, checked by {@link EnrichmentValidator} before anything is stored.
 */
public record EnrichmentInput(String contentHash, String aiModel, BiographyInput biography, List<ImageInput> images,
                              List<Work> works, List<Video> videos, List<MusicEmbed> music, List<Project> projects,
                              List<Product> products, List<LinkInput> links) {

    /** The biography without what the server adds ({@code aiModel} comes from the input, {@code updatedAt} is now). */
    public record BiographyInput(List<String> paragraphs, List<BiographySource> sources, String license) {
    }

    /** A photo; {@code store} asks to keep a copy, which only a free license from an allowed host gets (D-72). */
    public record ImageInput(String url, String thumbUrl, String alt, ImageCredit credit, boolean store) {
    }

    public record LinkInput(LinkPlatform platform, String url) {
    }
}
