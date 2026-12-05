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

    /**
     * A part of {@code /map/dots} and {@code /map/details} (D-154): the pins that have {@code discipline} (any when
     * null) and do not have {@code withoutDiscipline} (none excluded when null), encoded by themselves with this
     * version. The site asks for the musicians first and the rest after them; the two parts make all the pins.
     */
    public MapDataEncoder.Encoded part(Discipline discipline, Discipline withoutDiscipline) {
        if (discipline == null && withoutDiscipline == null) {
            return new MapDataEncoder.Encoded(dots, details);
        }
        List<MapPin> kept = pins.stream()
                .filter(p -> discipline == null || p.disciplines().contains(discipline))
                .filter(p -> withoutDiscipline == null || !p.disciplines().contains(withoutDiscipline))
                .toList();
        return MapDataEncoder.encode(version, kept, details.thumbBase());
    }
}
