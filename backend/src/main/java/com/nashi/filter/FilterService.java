package com.nashi.filter;

import com.nashi.artist.Discipline;
import com.nashi.map.MapService;
import com.nashi.map.MapSnapshot;
import org.springframework.stereotype.Service;

import java.util.Arrays;
import java.util.List;

/**
 * Filter definitions of the list and the map: the region (all 27 options) and the type of artist (all eight
 * disciplines, D-145; an artist with several disciplines counts in each).
 */
@Service
public class FilterService {

    private final MapService map;

    public FilterService(MapService map) {
        this.map = map;
    }

    public List<FilterDefinition> definitions() {
        return definitions(map.snapshot());
    }

    /** Counts come from the given snapshot, so the response and its ETag agree. */
    public List<FilterDefinition> definitions(MapSnapshot snapshot) {
        List<FilterOption> regions = snapshot.regions().stream()
                .map(r -> new FilterOption(r.code().name(), r.code().uaName(), r.count()))
                .toList();
        List<FilterOption> disciplines = Arrays.stream(Discipline.values())
                .map(d -> new FilterOption(d.name(), d.uaName(), snapshot.disciplineCounts().getOrDefault(d, 0L)))
                .toList();
        return List.of(new FilterDefinition("region", "Область", FilterType.MULTI_SELECT, regions),
                new FilterDefinition("discipline", "Тип митця", FilterType.MULTI_SELECT, disciplines));
    }
}
