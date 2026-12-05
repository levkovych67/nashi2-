package com.nashi.map;

import com.nashi.artist.Discipline;
import com.nashi.artist.MusicianKind;
import com.nashi.geo.Region;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.regex.Pattern;

/**
 * The pins of {@code /map/pins} as the columns of {@code /map/dots} and {@code /map/details} (D-147). The reference
 * is {@code contracts/scripts/lib/map-data.mjs}; both must give {@code contracts/test-vectors/map-data.json}.
 * <ul>
 *   <li>Order: by {@code placeId}, then by {@code id} (code-point order), so the pins of a place are one group.</li>
 *   <li>Coordinates: degrees × 10⁴ rounded, each the difference from the previous pin (the first from 0): pins of a
 *   place are a few hundred units apart, which gzip packs far better than absolute values.</li>
 *   <li>Disciplines: one character per discipline, its index in {@link Discipline} (the contract order).</li>
 *   <li>Flags: 1 a band, 2 {@code hasAudio}, 4 {@code hasTrack}, 8 {@code independenceBorn} (D-156), 16
 *   {@code submitted} (D-169).</li>
 *   <li>Avatars: a URL under {@code thumbBase} becomes the path after it with the pin's id as {@code {id}} (our
 *   stored avatars are {@code artists/<id>/…}); any other URL stays whole; none is the empty string.</li>
 * </ul>
 */
public final class MapDataEncoder {

    static final int BAND = 1;
    static final int AUDIO = 2;
    static final int TRACK = 4;
    static final int INDEPENDENCE = 8;
    static final int SUBMITTED = 16;
    private static final Pattern WHOLE_URL = Pattern.compile("^(https?://|/).*");

    private MapDataEncoder() {
    }

    public record Encoded(MapDots dots, MapDetails details) {
    }

    /** Both responses of the pins, with {@code version}. */
    public static Encoded encode(String version, List<MapPin> pins, String thumbBase) {
        List<MapPin> ordered = new ArrayList<>(pins);
        ordered.sort(Comparator.comparing(MapPin::placeId).thenComparing(MapPin::id));
        int n = ordered.size();
        List<String> places = new ArrayList<>();
        List<Region> regions = new ArrayList<>();
        List<Integer> counts = new ArrayList<>();
        List<Integer> lat = new ArrayList<>(n);
        List<Integer> lon = new ArrayList<>(n);
        List<String> disciplines = new ArrayList<>(n);
        List<Integer> flags = new ArrayList<>(n);
        List<String> ids = new ArrayList<>(n);
        List<String> slugs = new ArrayList<>(n);
        List<String> names = new ArrayList<>(n);
        List<String> thumbs = new ArrayList<>(n);
        long previousLat = 0;
        long previousLon = 0;
        for (MapPin pin : ordered) {
            if (!places.isEmpty() && places.getLast().equals(pin.placeId())) {
                counts.set(counts.size() - 1, counts.getLast() + 1);
            } else {
                places.add(pin.placeId());
                regions.add(pin.region());
                counts.add(1);
            }
            long scaledLat = Math.round(pin.lat() * 1e4);
            long scaledLon = Math.round(pin.lon() * 1e4);
            lat.add(Math.toIntExact(scaledLat - previousLat));
            lon.add(Math.toIntExact(scaledLon - previousLon));
            previousLat = scaledLat;
            previousLon = scaledLon;
            disciplines.add(disciplineCodes(pin.disciplines()));
            flags.add((pin.kind() == MusicianKind.BAND ? BAND : 0) | (pin.hasAudio() ? AUDIO : 0)
                    | (pin.hasTrack() ? TRACK : 0) | (Boolean.TRUE.equals(pin.independenceBorn()) ? INDEPENDENCE : 0)
                    | (Boolean.TRUE.equals(pin.submitted()) ? SUBMITTED : 0));
            ids.add(pin.id());
            slugs.add(pin.slug());
            names.add(pin.name());
            thumbs.add(thumbCode(pin.thumbUrl(), pin.id(), thumbBase));
        }
        return new Encoded(new MapDots(version, places, regions, counts, lat, lon, disciplines, flags),
                new MapDetails(version, thumbBase, ids, slugs, names, thumbs));
    }

    /** "0" for MUSIC, "61" for LITERATURE then PAINTING. */
    static String disciplineCodes(List<Discipline> disciplines) {
        StringBuilder codes = new StringBuilder();
        for (Discipline d : Discipline.of(disciplines)) {
            codes.append(d.ordinal());
        }
        return codes.toString();
    }

    /** {@code ""} without a photo; a path from {@code thumbBase} with the id as {@code {id}}; else the whole URL. */
    static String thumbCode(String url, String id, String thumbBase) {
        if (url == null || url.isEmpty()) {
            return "";
        }
        if (thumbBase == null || thumbBase.isEmpty() || !url.startsWith(thumbBase)) {
            return url;
        }
        String path = url.substring(thumbBase.length()).replace(id, "{id}");
        // a path that would read as a whole URL must stay one
        return WHOLE_URL.matcher(path).matches() ? url : path;
    }
}
