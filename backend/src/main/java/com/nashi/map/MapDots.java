package com.nashi.map;

import com.nashi.geo.Region;

import java.util.List;

/**
 * {@code GET /map/dots} (D-147): the pins as columns, grouped by place; see {@link MapDataEncoder}. Index i of
 * {@code lat}, {@code lon}, {@code disciplines} and {@code flags} is pin i, the same pin as index i of
 * {@link MapDetails} of the same {@code version}.
 */
public record MapDots(String version, List<String> places, List<Region> regions, List<Integer> counts,
                      List<Integer> lat, List<Integer> lon, List<String> disciplines, List<Integer> flags) {
}
