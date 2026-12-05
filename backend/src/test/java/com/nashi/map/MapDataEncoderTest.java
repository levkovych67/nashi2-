package com.nashi.map;

import com.nashi.artist.Discipline;
import com.nashi.artist.MusicianKind;
import com.nashi.geo.Region;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** The backend's encoder against {@code contracts/test-vectors/map-data.json}, the reference encoder's output. */
class MapDataEncoderTest {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    @Test
    void encodesTheTestVectorAsTheReferenceDoes() throws IOException {
        JsonNode vector = vector();
        List<MapPin> pins = new ArrayList<>();
        for (JsonNode p : vector.get("pins")) {
            List<Discipline> disciplines = new ArrayList<>();
            p.get("disciplines").forEach(d -> disciplines.add(Discipline.valueOf(d.asString())));
            pins.add(new MapPin(p.get("id").asString(), p.get("slug").asString(), p.get("name").asString(),
                    MusicianKind.valueOf(p.get("kind").asString()), p.get("lat").asDouble(), p.get("lon").asDouble(),
                    Region.valueOf(p.get("region").asString()), p.get("placeId").asString(),
                    p.has("thumbUrl") ? p.get("thumbUrl").asString() : null, p.get("hasAudio").asBoolean(),
                    p.get("hasTrack").asBoolean(), disciplines,
                    p.has("independenceBorn") ? p.get("independenceBorn").asBoolean() : null,
                    p.has("submitted") ? p.get("submitted").asBoolean() : null));
        }

        MapDataEncoder.Encoded encoded = MapDataEncoder.encode(vector.get("dots").get("version").asString(), pins,
                vector.get("thumbBase").asString());

        assertThat(JSON.valueToTree(encoded.dots()).toString()).isEqualTo(vector.get("dots").toString());
        assertThat(JSON.valueToTree(encoded.details()).toString()).isEqualTo(vector.get("details").toString());
    }

    @Test
    void anArtistBornInIndependentUkraineHasTheEighthBit() {
        MapPin blue = new MapPin("a", "a", "A", MusicianKind.PERSON, 50.45, 30.52, Region.KYIV_CITY, "Q1899", null,
                false, false, List.of(Discipline.MUSIC), true, null);
        MapPin plain = new MapPin("b", "b", "B", MusicianKind.BAND, 50.45, 30.52, Region.KYIV_CITY, "Q1899", null,
                true, false, List.of(Discipline.MUSIC), null, null);
        MapPin yellow = new MapPin("c", "c", "C", MusicianKind.PERSON, 50.45, 30.52, Region.KYIV_CITY, "Q1899", null,
                false, false, List.of(Discipline.MUSIC), null, true);
        MapPin both = new MapPin("d", "d", "D", MusicianKind.PERSON, 50.45, 30.52, Region.KYIV_CITY, "Q1899", null,
                false, false, List.of(Discipline.MUSIC), true, true);

        MapDots dots = MapDataEncoder.encode("v", List.of(blue, plain, yellow, both), "https://cdn/").dots();

        // D-169: a suggested artist has bit 16, beside the bit of the independence generation (the site picks the colour)
        assertThat(dots.flags()).containsExactly(8, 3, 16, 24);
    }

    @Test
    void anEmptyMapHasEmptyColumns() {
        MapDataEncoder.Encoded encoded = MapDataEncoder.encode("v", List.of(), "https://cdn/");

        assertThat(encoded.dots().places()).isEmpty();
        assertThat(encoded.dots().lat()).isEmpty();
        assertThat(encoded.details().ids()).isEmpty();
        assertThat(encoded.details().thumbBase()).isEqualTo("https://cdn/");
    }

    @Test
    void disciplinesAreTheirIndexesMainFirstAndMusicWithoutAny() {
        assertThat(MapDataEncoder.disciplineCodes(List.of(Discipline.LITERATURE, Discipline.PAINTING))).isEqualTo("61");
        assertThat(MapDataEncoder.disciplineCodes(null)).isEqualTo("0");
        assertThat(MapDataEncoder.disciplineCodes(List.of(Discipline.DIGITAL_MEDIA))).isEqualTo("7");
    }

    @Test
    void anAvatarUnderTheBaseBecomesAPathWithTheIdAsAPlaceholder() {
        String id = "6650f0c2a1b2c3d4e5f60718";
        assertThat(MapDataEncoder.thumbCode("https://cdn/artists/" + id + "/0-thumb_a96.jpg", id, "https://cdn/"))
                .isEqualTo("artists/{id}/0-thumb_a96.jpg");
        assertThat(MapDataEncoder.thumbCode("https://elsewhere/x.jpg", id, "https://cdn/")).isEqualTo("https://elsewhere/x.jpg");
        assertThat(MapDataEncoder.thumbCode(null, id, "https://cdn/")).isEmpty();
        assertThat(MapDataEncoder.thumbCode("https://cdn//double.jpg", id, "https://cdn/"))
                .as("a path that would read as a whole URL stays whole").isEqualTo("https://cdn//double.jpg");
    }

    private static JsonNode vector() throws IOException {
        try (InputStream in = MapDataEncoderTest.class.getResourceAsStream("/test-vectors/map-data.json")) {
            return JSON.readTree(in);
        }
    }
}
