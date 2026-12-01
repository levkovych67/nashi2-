package com.nashi.wiki;

import com.nashi.artist.Discipline;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * The result of one finished import run. A run that stops with an exception has no report: {@code JobRunLog} records
 * it as {@code FAILED} and alerts the group.
 *
 * @param disciplines           what the run imported (D-136)
 * @param alreadyKnown          candidates skipped as already in the database (by Wikidata id, article title or the
 *                              name of an artist added through the form)
 * @param disciplineAdded       of those known by Wikidata id, how many got a discipline of the run added (D-137)
 * @param withoutPlace          added without an origin, so not on the map
 * @param failedCandidateChunks candidate queries that failed for good; the run went on without their items
 * @param russiaLinked          items left out as linked to Russia (citizenship, a state award or title of Russia)
 */
public record ImportReport(List<Discipline> disciplines, int candidates, int alreadyKnown, int disciplineAdded,
                           int added, int withoutPlace, int errors, int failedCandidateChunks, int russiaLinked) {

    /** A run of music (the import before D-136), without disciplines added. */
    public ImportReport(int candidates, int alreadyKnown, int added, int withoutPlace, int errors,
                        int failedCandidateChunks, int russiaLinked) {
        this(List.of(Discipline.MUSIC), candidates, alreadyKnown, 0, added, withoutPlace, errors,
                failedCandidateChunks, russiaLinked);
    }

    /** "Імпорт з Вікіпедії (Живопис і графіка, Скульптура): знайдено …" — music alone keeps the old wording. */
    public String toTelegramText() {
        String what = disciplines.equals(List.of(Discipline.MUSIC)) ? ""
                : " (" + disciplines.stream().map(Discipline::uaName).collect(Collectors.joining(", ")) + ")";
        return "Імпорт з Вікіпедії" + what + ": знайдено " + candidates + ", уже були " + alreadyKnown
                + ", додано " + added + " (без місця на карті " + withoutPlace + ")"
                + (disciplineAdded > 0 ? ", дописано дисципліну " + disciplineAdded : "")
                + ", помилок " + errors
                + (russiaLinked > 0 ? ", відсіяно через зв'язок з РФ: " + russiaLinked : "")
                + (failedCandidateChunks > 0
                        ? ", не вдалося отримати частину кандидатів: " + failedCandidateChunks + " запитів"
                        : "")
                + ".";
    }

    /** The report of the run in {@code jobs_runs}, with the line sent to the group as {@code summary}. */
    public Map<String, Object> toMap() {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("disciplines", disciplines.stream().map(Enum::name).toList());
        map.put("candidates", candidates);
        map.put("alreadyKnown", alreadyKnown);
        map.put("disciplineAdded", disciplineAdded);
        map.put("added", added);
        map.put("withoutPlace", withoutPlace);
        map.put("errors", errors);
        map.put("failedCandidateChunks", failedCandidateChunks);
        map.put("russiaLinked", russiaLinked);
        map.put("summary", toTelegramText());
        return map;
    }
}
