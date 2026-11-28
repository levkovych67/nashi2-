package com.nashi.enrichment;

/** A band or project the musician took part in; {@code musicianSlug} links to a profile on the site. */
public record Project(String name, String role, String years, String url, String musicianSlug) {
}
