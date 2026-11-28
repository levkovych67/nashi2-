package com.nashi.enrichment;

/** An official-player embed; {@code externalId} is validated by {@link MusicEmbedIds}. */
public record MusicEmbed(MusicProvider provider, MusicEmbedKind kind, String externalId, String title, String url) {
}
