package com.nashi.filter;

import com.nashi.artist.Discipline;
import com.nashi.geo.Region;
import com.nashi.map.MapService;
import com.nashi.map.MapSnapshot;
import com.nashi.map.RegionStat;
import org.junit.jupiter.api.Test;

import java.util.Arrays;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class FilterServiceTest {

    @Test
    void regionFilterHas27OptionsWithCounts() {
        List<RegionStat> stats = Arrays.stream(Region.values())
                .map(r -> new RegionStat(r, r.uaName(), new double[] {30, 50}, new double[] {20, 44, 40, 53},
                        r == Region.LVIV ? 2 : 0))
                .toList();
        MapService map = mock(MapService.class);
        when(map.snapshot()).thenReturn(new MapSnapshot("abcd1234", List.of(), stats, List.of(), null, null,
                Map.of(Discipline.MUSIC, 3L, Discipline.PAINTING, 1L)));

        List<FilterDefinition> defs = new FilterService(map).definitions();

        assertThat(defs).hasSize(2);
        FilterDefinition region = defs.get(0);
        assertThat(region.key()).isEqualTo("region");
        assertThat(region.label()).isEqualTo("Область");
        assertThat(region.type()).isEqualTo(FilterType.MULTI_SELECT);
        assertThat(region.options()).hasSize(27);
        FilterOption lviv = region.options().stream().filter(o -> o.value().equals("LVIV")).findFirst().orElseThrow();
        assertThat(lviv.label()).isEqualTo("Львівська область");
        assertThat(lviv.count()).isEqualTo(2);
        assertThat(region.options()).filteredOn(o -> !o.value().equals("LVIV")).allMatch(o -> o.count() == 0);
    }

    @Test
    void disciplineFilterHasAllEightInContractOrderWithCounts() {
        MapService map = mock(MapService.class);
        when(map.snapshot()).thenReturn(new MapSnapshot("abcd1234", List.of(), List.of(), List.of(), null, null,
                Map.of(Discipline.MUSIC, 3L, Discipline.PAINTING, 1L)));

        FilterDefinition discipline = new FilterService(map).definitions().get(1);

        assertThat(discipline.key()).isEqualTo("discipline");
        assertThat(discipline.label()).isEqualTo("Тип митця");
        assertThat(discipline.type()).isEqualTo(FilterType.MULTI_SELECT);
        assertThat(discipline.options()).extracting(FilterOption::value)
                .containsExactly(Arrays.stream(Discipline.values()).map(Enum::name).toArray(String[]::new));
        assertThat(discipline.options()).extracting(FilterOption::count).containsExactly(3L, 1L, 0L, 0L, 0L, 0L, 0L, 0L);
        assertThat(discipline.options().get(1).label()).isEqualTo("Живопис і графіка");
    }
}
