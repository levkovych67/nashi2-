package com.nashi.map;

import com.nashi.artist.Artist;
import com.nashi.artist.ArtistChangedEvent;
import com.nashi.artist.ArtistRepository;
import com.nashi.artist.ArtistStatus;
import com.nashi.artist.AudioClip;
import com.nashi.artist.AudioSource;
import com.nashi.artist.Discipline;
import com.nashi.artist.ImageAsset;
import com.nashi.artist.MusicianKind;
import com.nashi.artist.Origin;
import com.nashi.artist.OriginBasis;
import com.nashi.artist.PinPrecision;
import com.nashi.artist.SlugAllocator;
import com.nashi.enrichment.MusicEmbed;
import com.nashi.enrichment.ArtistEnrichment;
import com.nashi.enrichment.MusicEmbedKind;
import com.nashi.enrichment.MusicProvider;
import com.nashi.geo.PinPlacer;
import com.nashi.geo.PlaceRef;
import com.nashi.place.Place;
import com.nashi.support.MongoIT;
import org.bson.types.ObjectId;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;
import com.nashi.place.seed.PlaceSeedRow;
import org.springframework.core.io.ClassPathResource;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.client.RestTestClient;
import tools.jackson.databind.json.JsonMapper;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.InputStreamReader;
import java.util.Comparator;
import java.util.zip.GZIPInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.zip.GZIPOutputStream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * D-147: what the map loads at start must stay within 300 KB gzip with 20 000 pins. A seeded, production-shaped
 * catalogue: real settlements of the gazetteer seed (a few cities with most of the artists, a long tail of villages),
 * names and band names of the V1 musicians ({@code map/names-uk.txt}) in new combinations, slugs by
 * {@link SlugAllocator}, ObjectIds made in one process as an import makes them, the disciplines in the proportions of
 * the plan's Wikidata research (2026-12-01; 15% with a second one), 70% with a photo (most of them our 96 px avatars,
 * some Deezer and Commons ones), audio and tracks for musicians. The sizes are those of the real responses over HTTP,
 * gzipped; they are logged and written to {@code build/map-data-budget.txt}.
 */
class MapDataBudgetIT extends MongoIT {

    static final int PINS = 20_000;
    /** At start: /map/dots, /map/places, /map/regions, /filters (D-147). */
    static final int START_BUDGET_BYTES = 300 * 1024;
    private static final Logger LOG = LoggerFactory.getLogger(MapDataBudgetIT.class);
    private static final JsonMapper JSON = JsonMapper.builder().build();
    /** Candidates per discipline of the plan's research (thousands, without overlaps), the musicians imported. */
    private static final Map<Discipline, Double> SHARE = new LinkedHashMap<>();

    static {
        SHARE.put(Discipline.MUSIC, 4.5);
        SHARE.put(Discipline.LITERATURE, 6.5);
        SHARE.put(Discipline.PAINTING, 4.2);
        SHARE.put(Discipline.ACTING, 3.0);
        SHARE.put(Discipline.DIRECTING, 1.2);
        SHARE.put(Discipline.ARCHITECTURE_DESIGN, 1.0);
        SHARE.put(Discipline.SCULPTURE, 0.7);
        SHARE.put(Discipline.DIGITAL_MEDIA, 0.05);
    }

    @Autowired
    private RestTestClient http;
    @Autowired
    private ArtistRepository artists;
    @Autowired
    private MongoTemplate mongo;
    @Autowired
    private ApplicationEventPublisher events;
    @Autowired
    private MapService service;

    @AfterEach
    void clear() {
        artists.deleteAll();
        events.publishEvent(new ArtistChangedEvent("any"));
    }

    @Test
    void startPayloadWithin300KbFor20000Pins() throws IOException {
        artists.deleteAll();
        mongo.insert(catalogue(new Random(147)), "artists");
        events.publishEvent(new ArtistChangedEvent("bulk"));
        long t0 = System.nanoTime();
        MapSnapshot snapshot = service.snapshot();
        long buildMs = (System.nanoTime() - t0) / 1_000_000;
        assertThat(snapshot.pins()).hasSize(PINS);

        int dots = gzip("/api/v2/map/dots");
        int places = gzip("/api/v2/map/places");
        int regions = gzip("/api/v2/map/regions");
        int filters = gzip("/api/v2/filters");
        int details = gzip("/api/v2/map/details");
        int pins = gzip("/api/v2/map/pins");
        int start = dots + places + regions + filters;
        String report = String.format("D-147, %d pins at %d places, gzip: start %d B (/map/dots %d, /map/places %d, "
                        + "/map/regions %d, /filters %d); after it /map/details %d B; the readable /map/pins %d B; "
                        + "snapshot built in %d ms", PINS, snapshot.places().size(), start, dots, places, regions,
                filters, details, pins, buildMs);
        LOG.info(report);
        Files.writeString(Path.of("build", "map-data-budget.txt"), report + "\n", StandardCharsets.UTF_8);

        assertThat(start).as(report).isLessThanOrEqualTo(START_BUDGET_BYTES);
        // the columns are what make the split worth it: details plus dots well under the readable form
        assertThat(dots + details).as(report).isLessThan(pins * 2 / 3);
    }

    private int gzip(String uri) throws IOException {
        var res = http.get().uri(uri).exchange().returnResult(byte[].class);
        assertThat(res.getStatus()).as(uri).isEqualTo(HttpStatus.OK);
        ByteArrayOutputStream gz = new ByteArrayOutputStream();
        try (GZIPOutputStream out = new GZIPOutputStream(gz)) {
            out.write(res.getResponseBody());
        }
        return gz.size();
    }

    private List<Artist> catalogue(Random rnd) throws IOException {
        Names names = Names.read();
        // the 6 000 most populous settlements of the gazetteer seed (the test profile does not load it into the
        // database; /map/places then names a place by the artist's origin, as it does for one missing there); a fifth
        // of the artists in the ten biggest cities, the rest over a long tail where a village has one or two
        List<Place> settlements = seed().stream().filter(p -> p.population() != null)
                .sorted(Comparator.comparing(Place::population).reversed()).limit(6000).toList();
        assertThat(settlements).as("the gazetteer seed").hasSizeGreaterThan(5000);
        List<Discipline> disciplines = new ArrayList<>(SHARE.keySet());
        double total = SHARE.values().stream().mapToDouble(Double::doubleValue).sum();
        Set<String> slugs = new HashSet<>();
        List<Artist> batch = new ArrayList<>(PINS);
        for (int i = 0; i < PINS; i++) {
            String id = new ObjectId().toHexString();
            Discipline main = pick(rnd, disciplines, total);
            List<Discipline> own = new ArrayList<>(List.of(main));
            if (rnd.nextDouble() < 0.15) {
                Discipline second = pick(rnd, disciplines, total);
                if (second != main) {
                    own.add(second);
                }
            }
            boolean band = main == Discipline.MUSIC && rnd.nextDouble() < 0.25;
            String name = band ? names.band(rnd) : names.person(rnd);
            double r = rnd.nextDouble();
            Place place = r < 0.2 ? settlements.get(rnd.nextInt(10))
                    : r < 0.5 ? settlements.get(10 + rnd.nextInt(190))
                    : settlements.get(200 + rnd.nextInt(settlements.size() - 200));
            boolean music = own.contains(Discipline.MUSIC);
            batch.add(Artist.builder().id(id).slug(SlugAllocator.allocate(name, slugs::contains)).name(name)
                    .kind(band ? MusicianKind.BAND : MusicianKind.PERSON).disciplines(List.copyOf(own))
                    .status(ArtistStatus.PUBLISHED).summary("Опис")
                    .origin(new Origin(place.id(), place.name(), place.region(), OriginBasis.BIRTH,
                            PinPrecision.SETTLEMENT, place.point()))
                    .pin(PinPlacer.pinFor(id, PlaceRef.of(place), PinPrecision.SETTLEMENT))
                    .images(photo(rnd, id))
                    .audio(music && rnd.nextDouble() < 0.5 ? List.of(new AudioClip("c", AudioSource.UPLOAD, null, "k",
                            "u", "T", 10, "a", null)) : List.of())
                    .enrichment(music && rnd.nextDouble() < 0.3 ? track(rnd) : null)
                    .build());
            slugs.add(batch.get(i).getSlug());
        }
        return batch;
    }

    private static List<Place> seed() throws IOException {
        List<Place> places = new ArrayList<>();
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(new GZIPInputStream(
                new ClassPathResource("geo/places-ua.json.gz").getInputStream()), StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                if (!line.isBlank()) {
                    places.add(JSON.readValue(line, PlaceSeedRow.class).toPlace());
                }
            }
        }
        return places;
    }

    private static Discipline pick(Random rnd, List<Discipline> disciplines, double total) {
        double r = rnd.nextDouble() * total;
        for (Discipline d : disciplines) {
            r -= SHARE.get(d);
            if (r <= 0) {
                return d;
            }
        }
        return Discipline.MUSIC;
    }

    /** 70% with a photo: 85% our stored avatar, 10% a Deezer one, 5% an external Commons thumbnail. */
    private static List<ImageAsset> photo(Random rnd, String id) {
        if (rnd.nextDouble() >= 0.7) {
            return List.of();
        }
        double r = rnd.nextDouble();
        if (r < 0.85) {
            return List.of(new ImageAsset(null, null, "artists/" + id + "/0-thumb.jpg", null, "alt", null,
                    "artists/" + id + "/0-thumb_a96.jpg"));
        }
        if (r < 0.95) {
            return List.of(new ImageAsset(null, null, null, "https://cdn-images.dzcdn.net/images/artist/"
                    + hex(rnd, 32) + "/500x500-000000-80-0-0.jpg", "alt", null));
        }
        return List.of(new ImageAsset(null, null, null, "https://upload.wikimedia.org/wikipedia/commons/thumb/"
                + hex(rnd, 1) + "/" + hex(rnd, 2) + "/Portrait_" + hex(rnd, 6) + ".jpg/400px-Portrait_" + hex(rnd, 6)
                + ".jpg", "alt", null));
    }

    private static ArtistEnrichment track(Random rnd) {
        String trackId = String.valueOf(100_000 + rnd.nextInt(9_000_000));
        return new ArtistEnrichment("0".repeat(64), null, null, List.of(), List.of(), List.of(),
                List.of(new MusicEmbed(MusicProvider.DEEZER, MusicEmbedKind.TRACK, trackId, "Трек",
                        "https://www.deezer.com/track/" + trackId)), List.of(), List.of(), List.of(), null);
    }

    private static String hex(Random rnd, int length) {
        StringBuilder s = new StringBuilder();
        for (int i = 0; i < length; i++) {
            s.append(Character.forDigit(rnd.nextInt(16), 16));
        }
        return s.toString();
    }

    /** The sections of {@code map/names-uk.txt}. */
    private record Names(List<String> first, List<String> last, List<String> bands) {

        static Names read() throws IOException {
            try (InputStream in = MapDataBudgetIT.class.getResourceAsStream("/map/names-uk.txt")) {
                Map<String, List<String>> sections = new LinkedHashMap<>();
                List<String> current = null;
                for (String line : new String(in.readAllBytes(), StandardCharsets.UTF_8).split("\n")) {
                    if (line.isBlank() || line.startsWith("#")) {
                        continue;
                    }
                    if (line.startsWith("[")) {
                        current = sections.computeIfAbsent(line, k -> new ArrayList<>());
                    } else {
                        current.add(line.strip());
                    }
                }
                return new Names(sections.get("[first]"), sections.get("[last]"), sections.get("[band]"));
            }
        }

        String person(Random rnd) {
            return first.get(rnd.nextInt(first.size())) + " " + last.get(rnd.nextInt(last.size()));
        }

        String band(Random rnd) {
            return bands.get(rnd.nextInt(bands.size()));
        }
    }
}
