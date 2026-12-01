package com.nashi.wiki;

import com.nashi.artist.Discipline;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.Arrays;
import java.util.EnumSet;
import java.util.Locale;
import java.util.Set;

/**
 * Starts the Wikipedia import once a month: on the 1st at 04:00 Kyiv time ({@code nashi.wiki-import.cron}), when
 * {@code nashi.wiki-import.enabled=true}. It is off by default (and in local and test): production turns it on at
 * cutover, after {@code /migrate_v1 run} (ADR 0002). {@code @Scheduled} itself needs {@code nashi.scheduling.enabled}.
 * It imports the disciplines of {@code nashi.wiki-import.disciplines} (comma-separated, {@code MUSIC} by default): the
 * other disciplines join once their first import was run by hand and approved (D-150).
 */
@Component
public class WikiImportScheduler {

    private static final Logger log = LoggerFactory.getLogger(WikiImportScheduler.class);

    private final MusicianImportService importService;
    private final boolean enabled;
    private final Set<Discipline> disciplines;

    /** Music only, as before D-136. */
    public WikiImportScheduler(MusicianImportService importService, boolean enabled) {
        this(importService, enabled, "MUSIC");
    }

    @Autowired
    public WikiImportScheduler(MusicianImportService importService,
                               @Value("${nashi.wiki-import.enabled:false}") boolean enabled,
                               @Value("${nashi.wiki-import.disciplines:MUSIC}") String disciplines) {
        this.importService = importService;
        this.enabled = enabled;
        this.disciplines = parse(disciplines);
    }

    /** "MUSIC, painting" → {MUSIC, PAINTING}; an unknown name stops the start-up. */
    static Set<Discipline> parse(String disciplines) {
        Set<Discipline> parsed = EnumSet.noneOf(Discipline.class);
        Arrays.stream(disciplines.split(",")).map(String::trim).filter(s -> !s.isEmpty())
                .forEach(s -> parsed.add(Discipline.valueOf(s.toUpperCase(Locale.ROOT))));
        if (parsed.isEmpty()) {
            throw new IllegalArgumentException("nashi.wiki-import.disciplines names no discipline");
        }
        return parsed;
    }

    @Scheduled(cron = "${nashi.wiki-import.cron:0 0 4 1 * *}", zone = "Europe/Kyiv")
    public void monthly() {
        if (!enabled) {
            log.info("[WIKI] the monthly import is switched off (nashi.wiki-import.enabled=false)");
            return;
        }
        if (disciplines.equals(EnumSet.of(Discipline.MUSIC))) {
            importService.startInBackground();
        } else {
            importService.startInBackground(disciplines);
        }
    }
}
