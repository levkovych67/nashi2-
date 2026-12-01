package com.nashi.artist;

/** A picture of a work by its original address (about 800 px), its thumbnail (about 400 px) and its credit. */
public record WorkImage(String url, String thumbUrl, ImageCredit credit) {
}
