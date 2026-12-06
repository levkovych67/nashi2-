package com.nashi.submission;

import com.nashi.api.FieldViolation;
import com.nashi.artist.Discipline;
import com.nashi.artist.MusicianKind;
import com.nashi.artist.WorkType;
import com.nashi.config.NashiProperties;
import com.nashi.geo.Region;
import com.nashi.place.Place;
import com.nashi.place.PlaceStore;
import com.nashi.place.PlaceType;
import com.nashi.upload.Upload;
import com.nashi.upload.UploadKind;
import com.nashi.upload.UploadPurpose;
import jakarta.validation.Validation;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class SubmissionProfileValidatorTest {

    private static final Instant NOW = Instant.parse("2026-12-06T10:00:00Z");
    private static final Duration TTL = Duration.ofHours(24);

    private final PlaceStore places = mock(PlaceStore.class);
    private SubmissionProfileValidator validator;

    @BeforeEach
    void setUp() {
        when(places.find(anyString())).thenReturn(Optional.empty());
        for (String id : new String[] {"Q36036", "Q465104"}) {
            when(places.find(id)).thenReturn(Optional.of(
                    new Place(id, "Місто", "місто", PlaceType.CITY, Region.LVIV, null, null, null)));
        }
        var props = new NashiProperties(null, null, null, null,
                new NashiProperties.SubmissionProps(5, 10, 30, 1000, 4, 12, 5, 20, 150, 6000, false),
                null, null, null, null, null);
        validator = new SubmissionProfileValidator(places, Validation.buildDefaultValidatorFactory().getValidator(),
                props, Clock.fixed(NOW, ZoneOffset.UTC));
    }

    private List<String> fields(ProfileRequests.Builder b) {
        return validator.validate(b.build()).stream().map(FieldViolation::field).toList();
    }

    private static SubmissionWorkRequest work(WorkType type, String uploadId, String url) {
        return new SubmissionWorkRequest(type, "Назва", 2020, uploadId, url, null);
    }

    @Test
    void aFullPainterProfileIsValid() {
        assertThat(validator.validate(ProfileRequests.painter().build())).isEmpty();
    }

    @Test
    void requiredFieldsAndConsentsAreNamed() {
        var b = ProfileRequests.painter();
        b.relation = null;
        b.kind = null;
        b.name = " ";
        b.portraitUploadId = null;
        b.contactEmail = null;
        b.consentPublish = false;
        b.rightsConfirmed = null;
        b.consentVersion = null;

        List<FieldViolation> v = validator.validate(b.build());

        assertThat(v).extracting(FieldViolation::field).contains("relation", "kind", "name", "portraitUploadId",
                "contactEmail", "consentPublish", "rightsConfirmed", "consentVersion");
        assertThat(v).contains(new FieldViolation("consentPublish", "Потрібна згода"),
                new FieldViolation("rightsConfirmed", "Потрібна згода"));
    }

    @Test
    void disciplinesAreOneToThreeWithoutRepeats() {
        var none = ProfileRequests.painter();
        none.disciplines = new ArrayList<>();
        assertThat(fields(none)).contains("disciplines");

        var four = ProfileRequests.painter();
        four.disciplines = new ArrayList<>(List.of(Discipline.PAINTING, Discipline.MUSIC, Discipline.ACTING,
                Discipline.LITERATURE));
        assertThat(fields(four)).contains("disciplines");

        var twice = ProfileRequests.painter();
        twice.disciplines = new ArrayList<>(List.of(Discipline.PAINTING, Discipline.PAINTING));
        assertThat(validator.validate(twice.build()))
                .contains(new FieldViolation("disciplines", "Кожен вид мистецтва — один раз"));
    }

    @Test
    void birthPlaceAndYearAreForAPersonOnlyAndYearsAreBounded() {
        var band = ProfileRequests.painter();
        band.kind = MusicianKind.BAND;
        band.birthPlaceId = "Q465104";
        assertThat(fields(band)).contains("birthPlaceId", "birthYear");

        var future = ProfileRequests.painter();
        future.birthYear = 2027;
        assertThat(fields(future)).containsExactly("birthYear");

        var old = ProfileRequests.painter();
        old.birthYear = 1899;
        assertThat(fields(old)).containsExactly("birthYear");

        var unknown = ProfileRequests.painter();
        unknown.originPlaceId = "Q1";
        unknown.birthPlaceId = "Q2";
        assertThat(fields(unknown)).containsExactly("originPlaceId", "birthPlaceId");
    }

    @Test
    void textLimits() {
        var b = ProfileRequests.painter();
        b.summary = "короткий";
        b.biography = "б".repeat(6001);
        b.genres = new ArrayList<>(List.of("а"));
        b.name = "Я";
        assertThat(fields(b)).contains("summary", "biography", "genres[0]", "name");
    }

    @Test
    void workTypesFollowTheDisciplines() {
        var b = ProfileRequests.painter();
        b.works = new ArrayList<>(List.of(work(WorkType.SONG, null, "https://example.org/a"),
                work(WorkType.EXHIBITION, null, "https://example.org/b"),
                work(WorkType.OTHER, null, "https://example.org/c")));
        assertThat(fields(b)).containsExactly("works[0].type");

        var actorDirector = ProfileRequests.painter();
        actorDirector.disciplines = new ArrayList<>(List.of(Discipline.ACTING, Discipline.DIRECTING));
        actorDirector.works = new ArrayList<>(List.of(work(WorkType.ROLE, null, "https://example.org/a"),
                work(WorkType.FILM, null, "https://example.org/b"), work(WorkType.BOOK, null, "https://example.org/c")));
        assertThat(fields(actorDirector)).containsExactly("works[2].type");

        assertThat(DisciplineWorkTypes.allowed(List.of(Discipline.LITERATURE)))
                .containsExactlyInAnyOrder(WorkType.BOOK, WorkType.POETRY, WorkType.PLAY, WorkType.OTHER);
        assertThat(DisciplineWorkTypes.allowed(List.of(Discipline.DIGITAL_MEDIA)))
                .containsExactlyInAnyOrder(WorkType.MEDIA_WORK, WorkType.OTHER);
    }

    @Test
    void eachWorkHasAFileOrALinkAndItsOwnLimits() {
        var b = ProfileRequests.painter();
        b.works = new ArrayList<>(List.of(
                new SubmissionWorkRequest(WorkType.PAINTING, "Без файла", null, null, null, null),
                new SubmissionWorkRequest(WorkType.PAINTING, "Погане посилання", 2020, null, "ftp://x", null),
                new SubmissionWorkRequest(WorkType.PAINTING, "Рік", 1799, null, "https://example.org", null),
                new SubmissionWorkRequest(WorkType.PAINTING, "", 2020, null, "https://example.org", "о".repeat(301))));

        assertThat(fields(b)).containsExactlyInAnyOrder("works[0].url", "works[1].url", "works[2].year",
                "works[3].title", "works[3].description");
    }

    @Test
    void atMostTwelveWorksAndFourPhotos() {
        var b = ProfileRequests.painter();
        b.works = new ArrayList<>();
        for (int i = 0; i < 13; i++) {
            b.works.add(work(WorkType.PAINTING, null, "https://example.org/" + i));
        }
        b.photoUploadIds = new ArrayList<>(List.of("a", "b", "c", "d", "e"));
        assertThat(fields(b)).containsExactlyInAnyOrder("works", "photoUploadIds");

        var none = ProfileRequests.painter();
        none.works = new ArrayList<>();
        assertThat(fields(none)).containsExactly("works");
    }

    @Test
    void linksMayBeAnyPlatformButMustBeHttp() {
        var b = ProfileRequests.painter();
        b.links = new ArrayList<>(List.of("https://my-gallery.example/", "javascript:alert(1)"));
        b.youtubeChannelUrl = "https://vimeo.com/x";
        b.wikipediaUrl = "https://ru.wikipedia.org/wiki/X";
        assertThat(fields(b)).containsExactly("links[1]", "youtubeChannelUrl", "wikipediaUrl");

        var empty = ProfileRequests.painter();
        empty.links = new ArrayList<>();
        assertThat(fields(empty)).containsExactly("links");
    }

    @Test
    void contactEmailAndConsentVersion() {
        var b = ProfileRequests.painter();
        b.contactEmail = "not an email";
        b.consentVersion = "v 1";
        assertThat(fields(b)).containsExactly("contactEmail", "consentVersion");
        assertThat(Emails.valid("anna@example.com")).isTrue();
        assertThat(Emails.valid("anna@localhost")).isFalse();
        assertThat(Emails.mask("anna@example.com")).isEqualTo("a***@example.com");
        assertThat(b.build().toString()).doesNotContain("not an email");
        assertThat(ProfileRequests.painter().build().toString()).contains("m***@example.com")
                .doesNotContain("maria@");
    }

    // -- uploads ----------------------------------------------------------------------------------------------

    private static Upload upload(String id, UploadKind kind, long bytes) {
        return Upload.builder().id(id).kind(kind)
                .purpose(kind == UploadKind.AUDIO ? UploadPurpose.WORK_AUDIO : UploadPurpose.PHOTO)
                .bytes(bytes).createdAt(NOW.minus(Duration.ofHours(1))).build();
    }

    private static Map<String, Upload> uploads(Upload... all) {
        Map<String, Upload> map = new HashMap<>();
        for (Upload u : all) {
            map.put(u.getId(), u);
        }
        return map;
    }

    @Test
    void uploadsThatExistAreFreshUnclaimedAndOfTheRightKindPass() {
        var b = ProfileRequests.painter();
        assertThat(validator.validateUploads(b.build(), uploads(upload(ProfileRequests.PORTRAIT, UploadKind.IMAGE, 10),
                upload(ProfileRequests.PAINTING, UploadKind.IMAGE, 10)), TTL)).isEmpty();
    }

    @Test
    void missingExpiredClaimedAndRepeatedUploadsAreNamedByField() {
        var b = ProfileRequests.painter();
        b.photoUploadIds = new ArrayList<>(List.of("OLD", "TAKEN", ProfileRequests.PORTRAIT));
        Upload old = upload("OLD", UploadKind.IMAGE, 10);
        old.setCreatedAt(NOW.minus(Duration.ofHours(25)));
        Upload taken = upload("TAKEN", UploadKind.IMAGE, 10);
        taken.setClaimedBy("other");

        List<FieldViolation> v = validator.validateUploads(b.build(),
                uploads(upload(ProfileRequests.PORTRAIT, UploadKind.IMAGE, 10), old, taken), TTL);

        assertThat(v).extracting(FieldViolation::field)
                .containsExactly("photoUploadIds[0]", "photoUploadIds[1]", "photoUploadIds[2]", "works[0].uploadId");
        assertThat(v.get(0).message()).contains("застаріло");
        assertThat(v.get(1).message()).contains("уже використано");
        assertThat(v.get(2).message()).contains("уже додано");
    }

    @Test
    void aTrackGoesOnlyWithAMusicWork() {
        var painting = ProfileRequests.painter();
        List<FieldViolation> v = validator.validateUploads(painting.build(), uploads(
                upload(ProfileRequests.PORTRAIT, UploadKind.AUDIO, 10),
                upload(ProfileRequests.PAINTING, UploadKind.AUDIO, 10)), TTL);
        assertThat(v).extracting(FieldViolation::field).containsExactly("portraitUploadId", "works[0].uploadId");
        assertThat(v.get(1).message()).contains("трек");

        var musician = ProfileRequests.painter();
        musician.disciplines = new ArrayList<>(List.of(Discipline.MUSIC));
        musician.works = new ArrayList<>(List.of(work(WorkType.SONG, ProfileRequests.PAINTING, null)));
        assertThat(validator.validateUploads(musician.build(), uploads(
                upload(ProfileRequests.PORTRAIT, UploadKind.IMAGE, 10),
                upload(ProfileRequests.PAINTING, UploadKind.AUDIO, 10)), TTL)).isEmpty();
    }

    @Test
    void atMostFiveTracksAnd150MbTogether() {
        var b = ProfileRequests.painter();
        b.disciplines = new ArrayList<>(List.of(Discipline.MUSIC));
        b.works = new ArrayList<>();
        Map<String, Upload> all = uploads(upload(ProfileRequests.PORTRAIT, UploadKind.IMAGE, 10));
        for (int i = 0; i < 6; i++) {
            String id = "T" + i;
            b.works.add(work(WorkType.SONG, id, null));
            all.put(id, upload(id, UploadKind.AUDIO, 30L * 1024 * 1024));
        }

        List<FieldViolation> v = validator.validateUploads(b.build(), all, TTL);

        assertThat(v).containsExactly(new FieldViolation("works", "Максимум 5 треків"),
                new FieldViolation("works", "Усі файли разом більші за 150 МБ"));
    }
}
