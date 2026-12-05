package com.nashi.map;

import com.nashi.api.ConditionalGet;
import com.nashi.artist.Discipline;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * {@code GET /api/v2/map/*} ({@code docs/02-contracts.md} 2.1-2.3): ETag = the snapshot version, 304 on a match. The
 * site loads {@code /dots} at start and {@code /details} after it (D-147), the musicians' part first and the rest
 * after it ({@code ?discipline=MUSIC}, then {@code ?withoutDiscipline=MUSIC}, D-154); {@code /pins} is the readable
 * form.
 */
@RestController
@RequestMapping("/api/v2/map")
public class MapController {

    private final MapService service;

    public MapController(MapService service) {
        this.service = service;
    }

    @Operation(operationId = "getMapPins", summary = "Піни на карті (читабельна форма)")
    @ApiResponse(responseCode = "200", description = "OK")
    @ApiResponse(responseCode = "304", description = "Не змінилося (збіг If-None-Match); тіла немає")
    @GetMapping("/pins")
    public ResponseEntity<MapPinsResponse> pins(
            @RequestHeader(name = "If-None-Match", required = false) String ifNoneMatch) {
        MapSnapshot s = service.snapshot();
        return ConditionalGet.respond(s.version(), ifNoneMatch, () -> new MapPinsResponse(s.version(), s.pins()));
    }

    @Operation(operationId = "getMapDots", summary = "Цяточки всіх пінів — стовпчиками, для старту карти")
    @ApiResponse(responseCode = "200", description = "OK")
    @ApiResponse(responseCode = "304", description = "Не змінилося (збіг If-None-Match); тіла немає")
    @GetMapping("/dots")
    public ResponseEntity<MapDots> dots(
            @RequestHeader(name = "If-None-Match", required = false) String ifNoneMatch,
            @RequestParam(required = false) Discipline discipline,
            @RequestParam(required = false) Discipline withoutDiscipline) {
        MapSnapshot s = service.snapshot();
        return ConditionalGet.respond(s.version(), ifNoneMatch, () -> s.part(discipline, withoutDiscipline).dots());
    }

    @Operation(operationId = "getMapDetails", summary = "Імена, адреси й аватарки пінів — стовпчиками")
    @ApiResponse(responseCode = "200", description = "OK")
    @ApiResponse(responseCode = "304", description = "Не змінилося (збіг If-None-Match); тіла немає")
    @GetMapping("/details")
    public ResponseEntity<MapDetails> details(
            @RequestHeader(name = "If-None-Match", required = false) String ifNoneMatch,
            @RequestParam(required = false) Discipline discipline,
            @RequestParam(required = false) Discipline withoutDiscipline) {
        MapSnapshot s = service.snapshot();
        return ConditionalGet.respond(s.version(), ifNoneMatch, () -> s.part(discipline, withoutDiscipline).details());
    }

    @Operation(operationId = "getMapRegions", summary = "Кількість митців по областях")
    @ApiResponse(responseCode = "200", description = "OK")
    @ApiResponse(responseCode = "304", description = "Не змінилося (збіг If-None-Match); тіла немає")
    @GetMapping("/regions")
    public ResponseEntity<List<RegionStat>> regions(
            @RequestHeader(name = "If-None-Match", required = false) String ifNoneMatch) {
        MapSnapshot s = service.snapshot();
        return ConditionalGet.respond(s.version(), ifNoneMatch, s::regions);
    }

    @Operation(operationId = "getMapPlaces", summary = "Кількість митців по населених пунктах")
    @ApiResponse(responseCode = "200", description = "OK")
    @ApiResponse(responseCode = "304", description = "Не змінилося (збіг If-None-Match); тіла немає")
    @GetMapping("/places")
    public ResponseEntity<List<PlaceStat>> places(
            @RequestHeader(name = "If-None-Match", required = false) String ifNoneMatch) {
        MapSnapshot s = service.snapshot();
        return ConditionalGet.respond(s.version(), ifNoneMatch, s::places);
    }
}
