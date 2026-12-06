package com.nashi.submission;

import com.nashi.api.FieldViolation;
import com.nashi.artist.Discipline;
import com.nashi.artist.MusicianKind;
import com.nashi.config.NashiProperties;
import com.nashi.place.PlaceStore;
import com.nashi.upload.Upload;
import com.nashi.upload.UploadKind;
import jakarta.validation.Validator;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

import static com.nashi.submission.SubmissionValidator.hostOf;
import static com.nashi.submission.SubmissionValidator.notBlank;

/**
 * All validation of a profile submission ({@code docs/02-contracts.md} 2.10, the field table of D-159), in two
 * passes so the uploads are looked up only for a request that is otherwise right: {@link #validate} (the Jakarta rules
 * of {@link SubmissionProfileRequest} in Ukrainian, then the rules across fields, places, links and the work types of
 * the disciplines, D-161) and {@link #validateUploads} (every named upload exists, is fresh, unclaimed, of the right
 * kind and named once; at most {@code maxAudio} tracks and {@code maxTotalMb} together). Field names are the
 * contract's ({@code works[3].title}, {@code photoUploadIds[1]}), the same keys the site's form uses.
 */
@Component
public class SubmissionProfileValidator {

    static final int MIN_BIRTH_YEAR = 1900;
    static final int MIN_WORK_YEAR = 1800;
    private static final Pattern CONSENT_VERSION = Pattern.compile("^[A-Za-z0-9._-]+$");
    private static final long MB = 1024L * 1024L;
    private static final String HTTP_URL = "Потрібне повне посилання http(s)";

    private final PlaceStore places;
    private final Validator beanValidator;
    private final NashiProperties.SubmissionProps limits;
    private final Clock clock;

    public SubmissionProfileValidator(PlaceStore places, Validator beanValidator, NashiProperties properties,
                                      Clock clock) {
        this.places = places;
        this.beanValidator = beanValidator;
        this.limits = properties.submission();
        this.clock = clock;
    }

    /** The rules that need no upload. */
    public List<FieldViolation> validate(SubmissionProfileRequest r) {
        List<FieldViolation> out = new ArrayList<>();
        beanValidator.validate(r).stream().map(SubmissionValidator::toViolation).distinct().forEach(out::add);
        int year = clock.instant().atZone(ZoneOffset.UTC).getYear();
        validateDisciplines(r, out);
        validatePerson(r, year, out);
        if (r.biography() != null && r.biography().length() > limits.biographyMax()) {
            out.add(new FieldViolation("biography", "Максимум " + limits.biographyMax() + " символів"));
        }
        if (r.photoUploadIds() != null && r.photoUploadIds().size() > limits.maxPhotos()) {
            out.add(new FieldViolation("photoUploadIds", "Максимум " + limits.maxPhotos() + " фото"));
        }
        validateWorks(r, year, out);
        validateLinks(r, out);
        if (notBlank(r.contactEmail()) && r.contactEmail().length() <= 200 && !Emails.valid(r.contactEmail())) {
            out.add(new FieldViolation("contactEmail", "Некоректна адреса e-mail"));
        }
        if (notBlank(r.consentVersion()) && !CONSENT_VERSION.matcher(r.consentVersion()).matches()) {
            out.add(new FieldViolation("consentVersion", "Некоректне значення"));
        }
        return out.stream().distinct().toList();
    }

    /**
     * The rules of the named uploads ({@code found} by id; a missing id is not there).
     *
     * @param ttl how long an upload may wait for its submission
     */
    public List<FieldViolation> validateUploads(SubmissionProfileRequest r, Map<String, Upload> found, Duration ttl) {
        List<FieldViolation> out = new ArrayList<>();
        Instant oldest = clock.instant().minus(ttl);
        Set<String> seen = new HashSet<>();
        long total = 0;
        int tracks = 0;
        total += check(r.portraitUploadId(), "portraitUploadId", false, found, oldest, seen, out);
        if (r.photoUploadIds() != null) {
            for (int i = 0; i < r.photoUploadIds().size(); i++) {
                total += check(r.photoUploadIds().get(i), "photoUploadIds[" + i + "]", false, found, oldest, seen, out);
            }
        }
        if (r.works() != null) {
            for (int i = 0; i < r.works().size(); i++) {
                SubmissionWorkRequest w = r.works().get(i);
                if (w == null || !notBlank(w.uploadId())) {
                    continue;
                }
                total += check(w.uploadId(), "works[" + i + "].uploadId", DisciplineWorkTypes.takesAudio(w.type()),
                        found, oldest, seen, out);
                Upload u = found.get(w.uploadId());
                if (u != null && u.getKind() == UploadKind.AUDIO) {
                    tracks++;
                }
            }
        }
        if (tracks > limits.maxAudio()) {
            out.add(new FieldViolation("works", "Максимум " + limits.maxAudio() + " треків"));
        }
        if (total > limits.maxTotalMb() * MB) {
            out.add(new FieldViolation("works", "Усі файли разом більші за " + limits.maxTotalMb() + " МБ"));
        }
        return out;
    }

    /** @return the bytes of the upload when it may be used, else 0 (and a violation) */
    private static long check(String id, String field, boolean audioAllowed, Map<String, Upload> found,
                              Instant oldest, Set<String> seen, List<FieldViolation> out) {
        if (!notBlank(id)) {
            return 0;
        }
        Upload u = found.get(id);
        if (u == null || u.getCreatedAt() == null || u.getCreatedAt().isBefore(oldest)) {
            out.add(new FieldViolation(field, "Завантаження застаріло або не знайдене. Додайте файл ще раз"));
        } else if (u.getClaimedBy() != null) {
            out.add(new FieldViolation(field, "Цей файл уже використано в іншій заявці. Додайте його ще раз"));
        } else if (u.getKind() == UploadKind.AUDIO && !audioAllowed) {
            out.add(new FieldViolation(field, audioAllowedHint(field)));
        } else if (!seen.add(id)) {
            out.add(new FieldViolation(field, "Цей файл уже додано до заявки"));
        } else {
            return u.getBytes();
        }
        return 0;
    }

    private static String audioAllowedHint(String field) {
        return field.startsWith("works[") ? "Не той вид файла: трек — лише для пісні, синглу, альбому чи композиції"
                : "Не той вид файла: тут потрібне зображення";
    }

    private static void validateDisciplines(SubmissionProfileRequest r, List<FieldViolation> out) {
        if (r.disciplines() != null && r.disciplines().stream().filter(d -> d != null).distinct().count()
                < r.disciplines().stream().filter(d -> d != null).count()) {
            out.add(new FieldViolation("disciplines", "Кожен вид мистецтва — один раз"));
        }
    }

    private void validatePerson(SubmissionProfileRequest r, int year, List<FieldViolation> out) {
        boolean band = r.kind() != null && r.kind() != MusicianKind.PERSON;
        if (notBlank(r.originPlaceId()) && withinCap(r.originPlaceId()) && places.find(r.originPlaceId()).isEmpty()) {
            out.add(new FieldViolation("originPlaceId", "Невідоме місце"));
        }
        if (notBlank(r.birthPlaceId()) && withinCap(r.birthPlaceId())) {
            if (band) {
                out.add(new FieldViolation("birthPlaceId", "Місце народження лише для окремого митця"));
            } else if (places.find(r.birthPlaceId()).isEmpty()) {
                out.add(new FieldViolation("birthPlaceId", "Невідоме місце"));
            }
        }
        if (r.birthYear() != null) {
            if (band) {
                out.add(new FieldViolation("birthYear", "Рік народження лише для окремого митця"));
            } else if (r.birthYear() < MIN_BIRTH_YEAR || r.birthYear() > year) {
                out.add(new FieldViolation("birthYear", "Рік від " + MIN_BIRTH_YEAR + " до " + year));
            }
        }
    }

    private void validateWorks(SubmissionProfileRequest r, int year, List<FieldViolation> out) {
        if (r.works() == null) {
            return;
        }
        if (r.works().size() > limits.maxWorks()) {
            out.add(new FieldViolation("works", "Максимум " + limits.maxWorks() + " робіт"));
        }
        List<Discipline> disciplines = r.disciplines() == null ? List.of() : r.disciplines();
        for (int i = 0; i < r.works().size(); i++) {
            SubmissionWorkRequest w = r.works().get(i);
            if (w == null) {
                continue;
            }
            String at = "works[" + i + "].";
            if (w.type() != null && !DisciplineWorkTypes.allowed(disciplines, w.type())) {
                out.add(new FieldViolation(at + "type", "Цей тип роботи не підходить до обраних видів мистецтва"));
            }
            if (w.year() != null && (w.year() < MIN_WORK_YEAR || w.year() > year)) {
                out.add(new FieldViolation(at + "year", "Рік від " + MIN_WORK_YEAR + " до " + year));
            }
            boolean hasUrl = notBlank(w.url());
            if (!hasUrl && !notBlank(w.uploadId())) {
                out.add(new FieldViolation(at + "url", "Додайте файл або посилання"));
            } else if (hasUrl && w.url().length() <= SubmissionRequest.MAX_URL && hostOf(w.url()) == null) {
                out.add(new FieldViolation(at + "url", HTTP_URL));
            }
        }
    }

    private static void validateLinks(SubmissionProfileRequest r, List<FieldViolation> out) {
        if (r.links() != null) {
            for (int i = 0; i < r.links().size(); i++) {
                String url = r.links().get(i);
                if (url != null && url.length() <= SubmissionRequest.MAX_URL && hostOf(url) == null) {
                    out.add(new FieldViolation("links[" + i + "]", HTTP_URL));
                }
            }
        }
        if (notBlank(r.youtubeChannelUrl())) {
            String host = hostOf(r.youtubeChannelUrl().trim());
            if (host == null || !SubmissionValidator.YOUTUBE_HOSTS.contains(host)) {
                out.add(new FieldViolation("youtubeChannelUrl", "Потрібне посилання на канал YouTube"));
            }
        }
        if (notBlank(r.wikipediaUrl())) {
            String host = hostOf(r.wikipediaUrl().trim());
            if (host == null || !SubmissionValidator.WIKIPEDIA_HOSTS.contains(host)) {
                out.add(new FieldViolation("wikipediaUrl",
                        "Потрібне посилання на uk.wikipedia.org або en.wikipedia.org"));
            }
        }
    }

    private static boolean withinCap(String placeId) {
        return placeId.length() <= SubmissionRequest.MAX_PLACE_ID;
    }
}
