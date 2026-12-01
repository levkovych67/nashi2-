package com.nashi.map;

import java.util.List;

/**
 * {@code GET /map/details} (D-147): ids, slugs, names and avatars of the pins of {@link MapDots} with the same
 * {@code version}, by the same index; see {@link MapDataEncoder}.
 */
public record MapDetails(String version, String thumbBase, List<String> ids, List<String> slugs, List<String> names,
                         List<String> thumbs) {
}
