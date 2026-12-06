package com.nashi.submission;

import com.nashi.api.FieldViolation;
import com.nashi.api.ValidationFailedException;
import com.nashi.artist.Artist;
import com.nashi.media.FileStorage;
import com.nashi.media.ImageProcessor;
import com.nashi.media.ProcessedImage;
import com.nashi.ratelimit.RateLimitPolicy;
import com.nashi.ratelimit.RateLimiter;
import com.nashi.upload.Upload;
import com.nashi.upload.UploadService;
import org.bson.types.ObjectId;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.core.task.TaskRejectedException;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Takes a suggested artist: rate limit, bot trap, validation, files, save, event (in this order, so a flooding client
 * is stopped before any work and a bot learns nothing). A trapped bot's submission keeps only what shows the trap
 * worked (status, time, {@code ipHash}, a name cut to {@value #DISCARDED_NAME_MAX} characters), never its free text.
 * Once saved, the submission is accepted even when the notification cannot be queued ({@code telegramExecutor} full):
 * {@code NotifyRetryJob} sends it later.
 * <p>
 * Two bodies (D-164). The old multipart form ({@link #submit}, deprecated): photos are processed before any is
 * uploaded; if the upload or the save fails, the keys already uploaded are deleted. Each one is logged, so its removal
 * can wait for 14 quiet days (D-171). The profile form ({@link #submitProfile}): the named uploads are claimed (each
 * once, D-163), copied to {@code submissions/{sid}/} and the submission saved; any failure gives the claims back and
 * deletes the copies. The trap also deletes the uploads its submission names (D-167).
 */
@Service
public class SubmissionService {

    private static final Logger log = LoggerFactory.getLogger(SubmissionService.class);
    private static final String JPEG = "image/jpeg";
    static final int DISCARDED_NAME_MAX = 100;

    private final RateLimiter limiter;
    private final SubmissionValidator validator;
    private final SubmissionProfileValidator profileValidator;
    private final UploadService uploads;
    private final ImageProcessor processor;
    private final FileStorage storage;
    private final SubmissionRepository submissions;
    private final DuplicateDetector duplicates;
    private final IpHasher ipHasher;
    private final ApplicationEventPublisher events;
    private final Clock clock;

    public SubmissionService(RateLimiter limiter, SubmissionValidator validator,
                             SubmissionProfileValidator profileValidator, UploadService uploads,
                             ImageProcessor processor, FileStorage storage, SubmissionRepository submissions,
                             DuplicateDetector duplicates, IpHasher ipHasher, ApplicationEventPublisher events,
                             Clock clock) {
        this.limiter = limiter;
        this.validator = validator;
        this.profileValidator = profileValidator;
        this.uploads = uploads;
        this.processor = processor;
        this.storage = storage;
        this.submissions = submissions;
        this.duplicates = duplicates;
        this.ipHasher = ipHasher;
        this.events = events;
        this.clock = clock;
    }

    public SubmissionAccepted submit(SubmissionRequest r, List<MultipartFile> images, String clientIp) {
        limiter.check(RateLimitPolicy.SUBMISSIONS, clientIp);
        log.info("Legacy multipart submission received (D-171: removed after 14 days without one)");
        if (r.faxNumber() != null && !r.faxNumber().isBlank()) {
            Submission discarded = Submission.builder().id(new ObjectId().toHexString())
                    .status(SubmissionStatus.DISCARDED)
                    .name(truncate(trim(r.name()), DISCARDED_NAME_MAX))
                    .ipHash(ipHasher.hash(clientIp))
                    .build();
            return SubmissionAccepted.pending(submissions.save(discarded).getId());
        }
        List<FieldViolation> violations = validator.validate(r, images);
        if (!violations.isEmpty()) {
            throw new ValidationFailedException(violations);
        }
        String id = new ObjectId().toHexString();
        List<ProcessedImage> processed = new ArrayList<>();
        for (int i = 0; i < images.size(); i++) {
            processed.add(processor.process(read(images.get(i), i), "images[" + i + "]"));
        }
        List<String> keys = new ArrayList<>();
        try {
            for (int i = 0; i < processed.size(); i++) {
                String full = "submissions/" + id + "/" + i + ".jpg";
                String thumb = "submissions/" + id + "/" + i + "-thumb.jpg";
                storage.put(full, processed.get(i).full(), JPEG);
                keys.add(full);
                storage.put(thumb, processed.get(i).thumb(), JPEG);
                keys.add(thumb);
            }
            String duplicateId = duplicates.findDuplicate(r.name()).map(Artist::getId).orElse(null);
            submissions.save(base(r, clientIp).id(id).status(SubmissionStatus.PENDING).imageKeys(List.copyOf(keys))
                    .duplicateOfArtistId(duplicateId).build());
        } catch (RuntimeException e) {
            cleanUp(keys);
            throw e;
        }
        try {
            events.publishEvent(new SubmissionCreatedEvent(id));
        } catch (TaskRejectedException e) {
            log.warn("Submission {} saved but its notification was not queued ({}); NotifyRetryJob will send it",
                    id, e.getMessage());
        }
        return SubmissionAccepted.pending(id);
    }

    /** The profile form ({@code application/json}, {@link SubmissionProfileRequest}). */
    public SubmissionAccepted submitProfile(SubmissionProfileRequest r, String clientIp) {
        limiter.check(RateLimitPolicy.SUBMISSIONS, clientIp);
        if (r.faxNumber() != null && !r.faxNumber().isBlank()) {
            Submission discarded = Submission.builder().id(new ObjectId().toHexString())
                    .status(SubmissionStatus.DISCARDED).schemaVersion(Submission.PROFILE_SCHEMA)
                    .name(truncate(trim(r.name()), DISCARDED_NAME_MAX))
                    .ipHash(ipHasher.hash(clientIp))
                    .build();
            uploads.discard(r.uploadIds());
            return SubmissionAccepted.pending(submissions.save(discarded).getId());
        }
        List<FieldViolation> violations = profileValidator.validate(r);
        if (violations.isEmpty()) {
            violations = profileValidator.validateUploads(r, uploads.find(r.uploadIds()), uploads.ttl());
        }
        if (!violations.isEmpty()) {
            throw new ValidationFailedException(violations);
        }
        String id = new ObjectId().toHexString();
        Map<String, Upload> claimed = claimAll(r, id);
        List<String> copied = new ArrayList<>();
        try {
            Map<String, StoredFile> files = new HashMap<>();
            for (Upload u : claimed.values()) {
                files.put(u.getId(), copy(u, id, copied));
            }
            String duplicateId = duplicates.findDuplicate(r.name()).map(Artist::getId).orElse(null);
            submissions.save(profile(r, clientIp, files).id(id).status(SubmissionStatus.PENDING)
                    .fileKeys(List.copyOf(copied)).duplicateOfArtistId(duplicateId).build());
        } catch (RuntimeException e) {
            cleanUp(copied);
            uploads.release(id);
            throw e;
        }
        claimed.values().forEach(uploads::deleteFiles);
        log.info("Profile submission {} saved with {} file(s)", id, claimed.size());
        try {
            events.publishEvent(new SubmissionCreatedEvent(id));
        } catch (TaskRejectedException e) {
            log.warn("Submission {} saved but its notification was not queued ({}); NotifyRetryJob will send it",
                    id, e.getMessage());
        }
        return SubmissionAccepted.pending(id);
    }

    /**
     * Claims every named upload for submission {@code id}; when one was taken or expired since it was checked, the
     * claims made so far are given back and its field is the error.
     */
    private Map<String, Upload> claimAll(SubmissionProfileRequest r, String id) {
        Map<String, Upload> claimed = new LinkedHashMap<>();
        Map<String, String> fields = uploadFields(r);
        for (Map.Entry<String, String> named : fields.entrySet()) {
            Upload u = uploads.claim(named.getKey(), id);
            if (u == null) {
                uploads.release(id);
                throw new ValidationFailedException(List.of(new FieldViolation(named.getValue(),
                        "Цей файл уже використано або він застарів. Додайте його ще раз")));
            }
            claimed.put(u.getId(), u);
        }
        return claimed;
    }

    /** Each named upload id with the field that names it. */
    private static Map<String, String> uploadFields(SubmissionProfileRequest r) {
        Map<String, String> fields = new LinkedHashMap<>();
        fields.put(r.portraitUploadId(), "portraitUploadId");
        if (r.photoUploadIds() != null) {
            for (int i = 0; i < r.photoUploadIds().size(); i++) {
                fields.putIfAbsent(r.photoUploadIds().get(i), "photoUploadIds[" + i + "]");
            }
        }
        for (int i = 0; i < r.works().size(); i++) {
            String uploadId = r.works().get(i).uploadId();
            if (uploadId != null && !uploadId.isBlank()) {
                fields.putIfAbsent(uploadId, "works[" + i + "].uploadId");
            }
        }
        return fields;
    }

    /** Copies an upload's files to {@code submissions/{sid}/{uploadId}.ext} (and {@code -thumb.jpg}). */
    private StoredFile copy(Upload u, String submissionId, List<String> copied) {
        String base = "submissions/" + submissionId + "/" + u.getId();
        String ext = u.getKey().substring(u.getKey().lastIndexOf('.'));
        String key = base + ext;
        storage.copy(u.getKey(), key);
        copied.add(key);
        String thumbKey = null;
        if (u.getThumbKey() != null) {
            thumbKey = base + "-thumb.jpg";
            storage.copy(u.getThumbKey(), thumbKey);
            copied.add(thumbKey);
        }
        return new StoredFile(u.getKind(), key, thumbKey, u.getContentType(), u.getBytes(), u.getSha256(),
                u.getWidth(), u.getHeight(), u.getDurationSec(), u.getOriginalName());
    }

    private Submission.SubmissionBuilder profile(SubmissionProfileRequest r, String clientIp,
                                                 Map<String, StoredFile> files) {
        Instant now = clock.instant();
        List<StoredFile> photos = r.photoUploadIds() == null ? List.of()
                : r.photoUploadIds().stream().map(files::get).toList();
        List<SubmittedWork> works = r.works().stream().map(w -> new SubmittedWork(trim(w.title()), w.year(), w.type(),
                blankToNull(w.url()), blankToNull(w.description()),
                w.uploadId() == null ? null : files.get(w.uploadId()))).toList();
        return Submission.builder()
                .schemaVersion(Submission.PROFILE_SCHEMA)
                .relation(r.relation()).kind(r.kind()).disciplines(List.copyOf(r.disciplines()))
                .name(trim(r.name()))
                .originPlaceId(trim(r.originPlaceId())).birthPlaceId(blankToNull(r.birthPlaceId()))
                .birthYear(r.birthYear())
                .summary(trim(r.summary())).biography(blankToNull(r.biography()))
                .genres(r.genres() == null ? List.of() : r.genres().stream().map(String::trim).toList())
                .portrait(files.get(r.portraitUploadId())).photos(photos).works(works)
                .links(r.links().stream().map(SubmissionService::trim).toList())
                .youtubeChannelUrl(blankToNull(r.youtubeChannelUrl()))
                .wikipediaUrl(blankToNull(r.wikipediaUrl()))
                .contactEmail(trim(r.contactEmail()))
                .consentAt(now).rightsAt(now).consentVersion(trim(r.consentVersion()))
                .ipHash(ipHasher.hash(clientIp))
                .moderationLog(List.of());
    }

    private Submission.SubmissionBuilder base(SubmissionRequest r, String clientIp) {
        return Submission.builder()
                .name(trim(r.name())).kind(r.kind())
                .originPlaceId(trim(r.originPlaceId())).birthPlaceId(blankToNull(r.birthPlaceId()))
                .summary(trim(r.summary()))
                .genres(r.genres() == null ? List.of() : r.genres().stream().map(String::trim).toList())
                .links(r.links() == null ? List.of() : r.links().stream().map(SubmissionService::trim).toList())
                .youtubeChannelUrl(blankToNull(r.youtubeChannelUrl()))
                .wikipediaUrl(blankToNull(r.wikipediaUrl()))
                .contact(blankToNull(r.contact()))
                .consentAt(Boolean.TRUE.equals(r.consent()) ? clock.instant() : null)
                .ipHash(ipHasher.hash(clientIp))
                .moderationLog(List.of());
    }

    private static byte[] read(MultipartFile file, int index) {
        try {
            return file.getBytes();
        } catch (IOException e) {
            throw new ValidationFailedException(
                    List.of(new FieldViolation("images[" + index + "]", "Не вдалося прочитати файл")));
        }
    }

    private void cleanUp(List<String> keys) {
        for (String key : keys) {
            try {
                storage.delete(key);
            } catch (RuntimeException e) {
                log.warn("Could not delete {} after a failed submission", key, e);
            }
        }
    }

    private static String trim(String s) {
        return s == null ? null : s.trim();
    }

    /** At most {@code max} chars, never splitting a surrogate pair. */
    private static String truncate(String s, int max) {
        if (s == null || s.length() <= max) {
            return s;
        }
        return s.substring(0, Character.isHighSurrogate(s.charAt(max - 1)) ? max - 1 : max);
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
