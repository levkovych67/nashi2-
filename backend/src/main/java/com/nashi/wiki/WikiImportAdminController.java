package com.nashi.wiki;

import com.nashi.api.FieldViolation;
import com.nashi.api.ValidationFailedException;
import com.nashi.artist.Discipline;
import com.nashi.jobs.JobKind;
import com.nashi.jobs.JobRun;
import com.nashi.jobs.JobRunLog;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.ArraySchema;
import io.swagger.v3.oas.annotations.media.Schema;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * {@code /api/v2/admin/wiki-import} ({@code docs/02-contracts.md} 2.14, D-150): starts the Wikipedia import of some
 * disciplines from a terminal, as {@code /wiki_import <дисципліна>} does in the group, and reads the last run's
 * report. {@code AdminWebConfig} guards it with the admin token like the enrichment API.
 */
@RestController
@RequestMapping("/api/v2/admin/wiki-import")
public class WikiImportAdminController {

    private final MusicianImportService importService;
    private final JobRunLog runLog;

    public WikiImportAdminController(MusicianImportService importService, JobRunLog runLog) {
        this.importService = importService;
        this.runLog = runLog;
    }

    /** The body of the start: discipline names of the contract; read as text, so an unknown one is a field error. */
    @Schema(name = "WikiImportRequest")
    public record Request(@ArraySchema(schema = @Schema(implementation = Discipline.class)) List<String> disciplines) {
    }

    @Schema(name = "WikiImportStarted")
    public record Started(boolean started, List<Discipline> disciplines) {
    }

    @Schema(name = "WikiImportRun")
    public record Run(String status, Instant startedAt, Instant finishedAt, String summary, Map<String, Object> report) {
    }

    @Schema(name = "WikiImportStatus")
    public record Status(boolean running, Run lastRun) {
    }

    @Operation(operationId = "startWikiImport", summary = "Запустити імпорт з Вікіпедії для дисциплін")
    @PostMapping
    @ResponseStatus(HttpStatus.ACCEPTED)
    public Started start(@RequestBody Request request) {
        Set<Discipline> disciplines = disciplines(request);
        boolean started = importService.startInBackground(disciplines);
        return new Started(started, List.copyOf(disciplines));
    }

    @Operation(operationId = "getWikiImport", summary = "Стан імпорту з Вікіпедії і звіт останнього запуску")
    @GetMapping
    public Status status() {
        Run last = runLog.lastRun(JobKind.WIKI_IMPORT).map(WikiImportAdminController::run).orElse(null);
        return new Status(importService.isRunning(), last);
    }

    private static Run run(JobRun r) {
        Map<String, Object> report = r.getReport();
        Object summary = report == null ? null : report.get("summary");
        return new Run(r.getStatus(), r.getStartedAt(), r.getFinishedAt(),
                summary instanceof String s ? s : null, report);
    }

    /** 1…8 different names of {@link Discipline}; anything else is {@code 400} on {@code disciplines}. */
    static Set<Discipline> disciplines(Request request) {
        List<FieldViolation> errors = new ArrayList<>();
        Set<Discipline> disciplines = EnumSet.noneOf(Discipline.class);
        List<String> names = request == null ? null : request.disciplines();
        if (names == null || names.isEmpty()) {
            errors.add(new FieldViolation("disciplines", "Вкажіть хоча б одну дисципліну"));
        } else {
            for (int i = 0; i < names.size(); i++) {
                String name = names.get(i);
                Discipline discipline = parse(name);
                if (discipline == null) {
                    errors.add(new FieldViolation("disciplines[" + i + "]", "Невідома дисципліна"));
                } else if (!disciplines.add(discipline)) {
                    errors.add(new FieldViolation("disciplines[" + i + "]", "Дисципліна повторюється"));
                }
            }
        }
        if (!errors.isEmpty()) {
            throw new ValidationFailedException(errors);
        }
        return disciplines;
    }

    private static Discipline parse(String name) {
        try {
            return name == null ? null : Discipline.valueOf(name.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            return null;
        }
    }
}
