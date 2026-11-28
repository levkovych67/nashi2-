package com.nashi.enrichment;

import java.time.Instant;
import java.util.List;

/** An AI-written biography with its sources ({@code Biography} of the contract). */
public record Biography(List<String> paragraphs, List<BiographySource> sources, String license, String aiModel,
                        Instant updatedAt) {
}
