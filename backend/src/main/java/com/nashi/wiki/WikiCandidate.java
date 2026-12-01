package com.nashi.wiki;

import com.nashi.artist.Discipline;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * A Wikidata item that has an article in the Ukrainian Wikipedia.
 *
 * @param group       the candidate query that found it first
 * @param disciplines the disciplines of every query of the run that found it, in the order they did; an artist
 *                    already in the database gets those it lacks (D-137)
 */
public record WikiCandidate(String qid, String ukTitle, CandidateGroup group, List<Discipline> disciplines) {

    public WikiCandidate {
        disciplines = List.copyOf(disciplines);
    }

    /** Found by one query. */
    public WikiCandidate(String qid, String ukTitle, CandidateGroup group) {
        this(qid, ukTitle, group, List.of(group.discipline()));
    }

    /** This candidate, also found by {@code other}'s query: its group stays, the disciplines of both. */
    public WikiCandidate foundAlsoBy(WikiCandidate other) {
        List<Discipline> merged = new ArrayList<>(disciplines);
        other.disciplines().stream().filter(d -> !merged.contains(d)).forEach(merged::add);
        return merged.size() == disciplines.size() ? this : new WikiCandidate(qid, ukTitle, group, merged);
    }

    /** The first {@code limit} candidates of each group, in their order; all of them when {@code limit <= 0}. */
    public static List<WikiCandidate> limitPerGroup(List<WikiCandidate> candidates, int limit) {
        if (limit <= 0) {
            return candidates;
        }
        Map<CandidateGroup, Integer> taken = new HashMap<>();
        return candidates.stream()
                .filter(candidate -> taken.merge(candidate.group(), 1, Integer::sum) <= limit)
                .toList();
    }
}
