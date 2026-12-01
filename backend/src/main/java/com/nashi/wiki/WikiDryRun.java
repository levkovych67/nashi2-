package com.nashi.wiki;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.nashi.artist.Discipline;
import com.nashi.artist.WorkType;
import com.nashi.geo.Region;
import org.springframework.boot.convert.DurationStyle;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;

/**
 * Collects artists of some disciplines (music by default: musicians and bands) from the live Wikimedia APIs without
 * Spring, the database or Telegram, and writes them to {@code build/wiki-dry-run.json}; nothing is saved. Run with
 * {@code ./gradlew wikiDryRun}; add {@code -Plimit=50} for the first 50 candidates of each group and
 * {@code -Pdisciplines=PAINTING,SCULPTURE} (or {@code all}) for other disciplines (D-136). It prints the counts per
 * discipline: candidates per group, assembled per discipline (main and any), on the map, with works and per type. The
 * User-Agent and the pause between requests come from the system properties {@code nashi.http.user-agent} and
 * {@code nashi.wiki.request-gap}, with the {@link PoliteWikiHttp} defaults (the project User-Agent of
 * {@code application.properties}, one second).
 */
public final class WikiDryRun {

    static final int CHUNK = 200;
    static final Path OUT = Path.of("build", "wiki-dry-run.json");

    private WikiDryRun() {
    }

    public static void main(String[] args) throws IOException {
        int limit = limit(args);
        Set<Discipline> disciplines = disciplines(args);
        String userAgent = System.getProperty("nashi.http.user-agent", PoliteWikiHttp.DEFAULT_USER_AGENT);
        String gap = System.getProperty("nashi.wiki.request-gap");
        Duration requestGap = gap == null || gap.isBlank() ? PoliteWikiHttp.DEFAULT_REQUEST_GAP
                : DurationStyle.detectAndParse(gap);
        System.out.println("User-Agent: " + userAgent + ", gap between requests: " + requestGap
                + ", disciplines: " + disciplines);
        WikiCollector collector = new WikiCollector(new PoliteWikiHttp(userAgent, requestGap),
                new MusicBrainzClient(userAgent));

        List<WikiCandidate> candidates = collector.listCandidates(disciplines);
        System.out.println("candidates: " + candidates.size() + ", failed candidate queries: "
                + collector.failedCandidateChunks());
        List<WikiCandidate> wanted = WikiCandidate.limitPerGroup(candidates, limit);
        if (limit > 0) {
            System.out.println("checking " + wanted.size() + ", at most " + limit + " per group");
        }

        List<WikiArtistData> artists = new ArrayList<>();
        int checked = 0;
        for (List<WikiCandidate> chunk : WikiCollector.batches(wanted, CHUNK)) {
            artists.addAll(collector.fetchDetails(chunk));
            checked += chunk.size();
            System.out.println("assembled " + artists.size() + " of " + checked + " checked (" + wanted.size()
                    + " to check)");
        }

        Files.createDirectories(OUT.getParent());
        Gson gson = new GsonBuilder().disableHtmlEscaping().setPrettyPrinting().create();
        Files.writeString(OUT, gson.toJson(artists), StandardCharsets.UTF_8);

        stats(wanted, artists, collector.russiaLinkedExcluded()).forEach(System.out::println);
        System.out.println("written to " + OUT.toAbsolutePath());
    }

    /** {@code --limit N}: at most N candidates per group; 0 (no argument) for all. */
    static int limit(String[] args) {
        String value = option(args, "--limit");
        return value == null ? 0 : Integer.parseInt(value);
    }

    /** {@code --disciplines PAINTING,SCULPTURE} or {@code all}; music without the argument. */
    static Set<Discipline> disciplines(String[] args) {
        String value = option(args, "--disciplines");
        if (value == null || value.isBlank()) {
            return EnumSet.of(Discipline.MUSIC);
        }
        if (value.trim().equalsIgnoreCase("all")) {
            return EnumSet.allOf(Discipline.class);
        }
        Set<Discipline> disciplines = EnumSet.noneOf(Discipline.class);
        Arrays.stream(value.split(",")).map(String::trim).filter(s -> !s.isEmpty())
                .forEach(s -> disciplines.add(Discipline.valueOf(s.toUpperCase(Locale.ROOT))));
        return disciplines;
    }

    private static String option(String[] args, String name) {
        for (int i = 0; i + 1 < args.length; i++) {
            if (name.equals(args[i])) {
                return args[i + 1];
            }
        }
        return null;
    }

    /** What the run found, one line per figure. "On the map" applies the import's origin rule. */
    static List<String> stats(List<WikiCandidate> checked, List<WikiArtistData> artists, int russiaLinked) {
        Map<CandidateGroup, Integer> perGroup = zeros(CandidateGroup.class);
        checked.forEach(c -> perGroup.merge(c.group(), 1, Integer::sum));
        Map<Discipline, Integer> perMainDiscipline = zeros(Discipline.class);
        Map<Discipline, Integer> perDiscipline = zeros(Discipline.class);
        Map<Discipline, Integer> onMapPerDiscipline = zeros(Discipline.class);
        Map<WorkType, Integer> perWorkType = zeros(WorkType.class);
        int withGender = 0;
        int withWorkPicture = 0;
        int ensembles = 0;
        Map<LocationBasis, Integer> perBasis = zeros(LocationBasis.class);
        Map<WikiLink.Platform, Integer> perPlatform = zeros(WikiLink.Platform.class);
        Map<Region, Integer> perRegion = new TreeMap<>();
        int withPlace = 0;
        int onMap = 0;
        int withTagline = 0;
        int withBirthDate = 0;
        int withWorks = 0;
        int withPhoto = 0;
        int withBiography = 0;
        int withChannel = 0;
        for (WikiArtistData a : artists) {
            List<Discipline> own = Discipline.of(a.disciplines());
            perMainDiscipline.merge(own.get(0), 1, Integer::sum);
            own.forEach(d -> perDiscipline.merge(d, 1, Integer::sum));
            ensembles += a.ensemble() ? 1 : 0;
            withGender += a.gender() != null ? 1 : 0;
            a.works().forEach(w -> perWorkType.merge(w.type(), 1, Integer::sum));
            withWorkPicture += a.works().stream().anyMatch(w -> w.imageUrl() != null) ? 1 : 0;
            if (a.place() != null) {
                withPlace++;
                perBasis.merge(a.locationBasis(), 1, Integer::sum);
            }
            WikiPlace origin = WikiMusicianMapper.originPlace(a);
            if (origin != null) {
                onMap++;
                perRegion.merge(origin.region(), 1, Integer::sum);
                own.forEach(d -> onMapPerDiscipline.merge(d, 1, Integer::sum));
            }
            withTagline += a.tagline() != null ? 1 : 0;
            withBirthDate += a.birthDate() != null ? 1 : 0;
            withWorks += a.works().isEmpty() ? 0 : 1;
            withPhoto += a.imageUrl() != null ? 1 : 0;
            withBiography += a.biography() != null ? 1 : 0;
            withChannel += a.youtubeChannelUrl() != null ? 1 : 0;
            a.socialLinks().stream().map(WikiLink::getPlatform).filter(Objects::nonNull).distinct()
                    .forEach(platform -> perPlatform.merge(platform, 1, Integer::sum));
        }
        return List.of(
                "checked per group: " + nonZero(perGroup),
                "assembled: " + artists.size() + " (ensembles " + ensembles + ")",
                "per main discipline: " + nonZero(perMainDiscipline),
                "per discipline (an artist of several counts in each): " + nonZero(perDiscipline),
                "on the map per discipline: " + nonZero(onMapPerDiscipline),
                "with a gender: " + withGender,
                "with a place in Ukraine: " + withPlace + " (" + percent(withPlace, artists.size()) + "), by basis: "
                        + perBasis,
                "on the map (birth place of a person, formation place of a band): " + onMap + " ("
                        + percent(onMap, artists.size()) + ")",
                "per region on the map: " + perRegion,
                "with a tagline: " + withTagline,
                "with a birth date: " + withBirthDate,
                "with works: " + withWorks + ", with a picture of a work: " + withWorkPicture,
                "works per type: " + nonZero(perWorkType),
                "with a photo: " + withPhoto + ", with a biography: " + withBiography,
                "with a YouTube channel: " + withChannel,
                "links per platform: " + perPlatform,
                "excluded as linked to Russia: " + russiaLinked);
    }

    /** The counts that are not 0, in key order; groups and disciplines a run does not touch would only add noise. */
    private static <E extends Enum<E>> Map<E, Integer> nonZero(Map<E, Integer> counts) {
        Map<E, Integer> shown = new java.util.LinkedHashMap<>();
        counts.forEach((key, count) -> {
            if (count != 0) {
                shown.put(key, count);
            }
        });
        return shown;
    }

    private static String percent(int part, int whole) {
        return whole == 0 ? "0%" : Math.round(100.0 * part / whole) + "%";
    }

    private static <E extends Enum<E>> Map<E, Integer> zeros(Class<E> type) {
        Map<E, Integer> map = new EnumMap<>(type);
        for (E value : type.getEnumConstants()) {
            map.put(value, 0);
        }
        return map;
    }
}
