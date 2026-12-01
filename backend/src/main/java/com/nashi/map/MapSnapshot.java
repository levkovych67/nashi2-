package com.nashi.map;

import com.nashi.artist.Discipline;

import java.util.List;
import java.util.Map;

/**
 * Everything the map endpoints serve, built together so that they agree with one {@code version}: the pins in their
 * readable form and as the columns of {@code /map/dots} and {@code /map/details} (D-147), and the counts per region,
 * place and discipline (a pin with several disciplines counts in each).
 */
public record MapSnapshot(String version, List<MapPin> pins, List<RegionStat> regions, List<PlaceStat> places,
                          MapDots dots, MapDetails details, Map<Discipline, Long> disciplineCounts) {
}
