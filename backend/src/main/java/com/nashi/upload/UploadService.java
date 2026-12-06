package com.nashi.upload;

import com.nashi.api.FieldViolation;
import com.nashi.api.PayloadTooLargeException;
import com.nashi.api.UnavailableException;
import com.nashi.api.UnsupportedMediaException;
import com.nashi.api.ValidationFailedException;
import com.nashi.config.NashiProperties;
import com.nashi.media.FileStorage;
import com.nashi.media.ImageFormat;
import com.nashi.media.ImageProcessor;
import com.nashi.media.ProcessedImage;
import com.nashi.ratelimit.RateLimitPolicy;
import com.nashi.ratelimit.RateLimiter;
import com.nashi.submission.IpHasher;
import org.bson.Document;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.aggregation.Aggregation;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.awt.Dimension;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collection;
import java.util.HashMap;
import java.util.Map;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * Takes one file of {@code POST /uploads} (D-160…D-163, D-167), in this order: the per-IP megabyte budget
 * ({@code UPLOAD_MB}; the request count {@code UPLOADS} and {@code Content-Length} were checked by
 * {@link UploadAdmission} before the body was read), the global cap on unclaimed uploads (503), the file copied to a
 * temporary file with a byte counter that stops at the limit of its kind (413), the kind recognised from the first
 * bytes (415 when it is not the purpose's kind), the processing (an image re-encoded by {@link ImageProcessor}, a
 * track parsed and stripped of its tags by {@link AudioProcessor}), SHA-256 of the bytes as sent, the files stored
 * privately under {@code uploads/{id}/} and the record saved. If storing or saving fails, the stored keys are deleted.
 */
@Service
public class UploadService {

    public static final String FIELD = "file";
    static final int MIN_IMAGE_SIDE = 300;
    static final int MIN_AUDIO_SEC = 30;
    static final int MAX_AUDIO_SEC = 12 * 60;
    static final int ORIGINAL_NAME_MAX = 100;
    /** 128 random bits in base64url without padding. */
    static final Pattern ID = Pattern.compile("^[A-Za-z0-9_-]{22}$");
    private static final long MB = 1024L * 1024L;
    private static final String JPEG = "image/jpeg";
    private static final String IMAGE_FORMATS = "Підтримуються лише JPEG, PNG і WebP";
    private static final String AUDIO_FORMATS = "Підтримуються лише MP3 і M4A (AAC)";
    private static final Logger log = LoggerFactory.getLogger(UploadService.class);

    private final RateLimiter limiter;
    private final ImageProcessor images;
    private final AudioProcessor audio;
    private final FileStorage storage;
    private final MongoTemplate mongo;
    private final IpHasher ipHasher;
    private final NashiProperties.SubmissionProps limits;
    private final NashiProperties.UploadProps uploads;
    private final Clock clock;
    private final SecureRandom random = new SecureRandom();

    public UploadService(RateLimiter limiter, ImageProcessor images, AudioProcessor audio, FileStorage storage,
                         MongoTemplate mongo, IpHasher ipHasher, NashiProperties properties, Clock clock) {
        this.limiter = limiter;
        this.images = images;
        this.audio = audio;
        this.storage = storage;
        this.mongo = mongo;
        this.ipHasher = ipHasher;
        this.limits = properties.submission();
        this.uploads = properties.uploads();
        this.clock = clock;
    }

    /** Largest file of this kind in bytes: {@code maxImageMb} for an image, {@code maxAudioMb} for a track. */
    public long maxBytes(UploadKind kind) {
        return (kind == UploadKind.AUDIO ? limits.maxAudioMb() : limits.maxImageMb()) * MB;
    }

    /** The largest file of any kind: what {@link UploadAdmission} lets through before the body is read. */
    long maxBytes() {
        return Math.max(maxBytes(UploadKind.IMAGE), maxBytes(UploadKind.AUDIO));
    }

    public Duration ttl() {
        return uploads.ttl();
    }

    public UploadAccepted upload(MultipartFile file, String purposeName, String clientIp) {
        UploadPurpose purpose = purpose(purposeName);
        if (file == null || file.isEmpty()) {
            throw new ValidationFailedException(List.of(new FieldViolation(FIELD, "Порожній файл")));
        }
        UploadKind kind = purpose.kind();
        long max = maxBytes(kind);
        if (file.getSize() > max) {
            throw tooLarge(kind);
        }
        limiter.check(RateLimitPolicy.UPLOAD_MB, clientIp, Math.max(1, Math.ceilDiv(file.getSize(), MB)));
        Instant now = clock.instant();
        if (unclaimedBytes(now) + file.getSize() > uploads.unclaimedMaxMb() * MB) {
            log.warn("Unclaimed uploads are over {} MB; a new upload is refused", uploads.unclaimedMaxMb());
            throw new UnavailableException("Зараз забагато незавершених завантажень. Спробуйте пізніше");
        }
        String id = newId();
        List<Path> temp = new ArrayList<>();
        List<String> keys = new ArrayList<>();
        try {
            Path received = Files.createTempFile("nashi-upload-", ".bin");
            temp.add(received);
            Copied copied = copy(file, received, max, kind);
            Upload.UploadBuilder record = Upload.builder().id(id).purpose(purpose).kind(kind)
                    .bytes(copied.bytes()).sha256(copied.sha256())
                    .originalName(originalName(file.getOriginalFilename()))
                    .ipHash(ipHasher.hash(clientIp)).createdAt(now);
            if (kind == UploadKind.IMAGE) {
                storeImage(received, id, record, keys);
            } else {
                storeAudio(received, id, record, keys, temp);
            }
            Upload saved = record.keys(List.copyOf(keys)).build();
            mongo.insert(saved);
            log.info("Upload {} stored: {} {}, {} bytes", id, purpose, saved.getContentType(), saved.getBytes());
            return UploadAccepted.of(saved, now.plus(uploads.ttl()));
        } catch (IOException e) {
            deleteQuietly(keys);
            throw new UncheckedIOException("Could not buffer upload " + id, e);
        } catch (RuntimeException e) {
            deleteQuietly(keys);
            throw e;
        } finally {
            for (Path p : temp) {
                try {
                    Files.deleteIfExists(p);
                } catch (IOException e) {
                    log.debug("Could not delete the temporary file {}", p);
                }
            }
        }
    }

    /**
     * Deletes an upload the form no longer needs ({@code DELETE /uploads/{id}}): its record and files, at once. An
     * unknown, malformed or already claimed id changes nothing, and the caller cannot tell which it was.
     */
    public void delete(String uploadId) {
        if (uploadId == null || !ID.matcher(uploadId).matches()) {
            return;
        }
        Upload removed = mongo.findAndRemove(Query.query(Criteria.where("_id").is(uploadId).and("claimedBy").is(null)),
                Upload.class);
        if (removed != null) {
            deleteQuietly(removed.getKeys());
            log.info("Upload {} deleted by its form", uploadId);
        }
    }

    /** The uploads with these ids that exist, by id (malformed ids are not looked up). */
    public Map<String, Upload> find(Collection<String> ids) {
        List<String> valid = ids.stream().filter(id -> id != null && ID.matcher(id).matches()).distinct().toList();
        if (valid.isEmpty()) {
            return Map.of();
        }
        Map<String, Upload> found = new HashMap<>();
        mongo.find(Query.query(Criteria.where("_id").in(valid)), Upload.class).forEach(u -> found.put(u.getId(), u));
        return found;
    }

    /**
     * Takes an upload for a submission, once (D-163): atomically, only while it is unclaimed and younger than
     * {@code ttl}.
     *
     * @return the claimed upload, or {@code null} when it is gone, too old or already taken
     */
    public Upload claim(String uploadId, String submissionId) {
        Instant now = clock.instant();
        return mongo.findAndModify(
                Query.query(Criteria.where("_id").is(uploadId).and("claimedBy").is(null)
                        .and("createdAt").gt(now.minus(uploads.ttl()))),
                new Update().set("claimedBy", submissionId).set("claimedAt", now),
                FindAndModifyOptions.options().returnNew(true), Upload.class);
    }

    /** Gives back every upload {@code submissionId} claimed (its submission was not saved). */
    public void release(String submissionId) {
        try {
            mongo.updateMulti(Query.query(Criteria.where("claimedBy").is(submissionId)),
                    new Update().unset("claimedBy").unset("claimedAt"), Upload.class);
        } catch (RuntimeException e) {
            log.warn("Could not give back the uploads of submission {}: {}", submissionId, e.getMessage());
        }
    }

    /** Deletes the files of a claimed upload once they are copied; its record stays until the cleanup job. */
    public void deleteFiles(Upload upload) {
        deleteQuietly(upload.getKeys());
    }

    /** Deletes these uploads now if nobody claimed them (the bot trap fired on their submission, D-167). */
    public void discard(Collection<String> ids) {
        for (String id : ids) {
            delete(id);
        }
    }

    /** Bytes of the uploads no submission has claimed, from the last {@code ttl}. */
    long unclaimedBytes(Instant now) {
        Aggregation sum = Aggregation.newAggregation(
                Aggregation.match(Criteria.where("claimedBy").is(null).and("createdAt").gt(now.minus(uploads.ttl()))),
                Aggregation.group().sum("bytes").as("total"));
        Document result = mongo.aggregate(sum, "uploads", Document.class).getUniqueMappedResult();
        return result == null ? 0 : ((Number) result.get("total")).longValue();
    }

    private void storeImage(Path received, String id, Upload.UploadBuilder record, List<String> keys)
            throws IOException {
        byte[] bytes = Files.readAllBytes(received);
        if (ImageFormat.sniff(bytes).isEmpty()) {
            throw new UnsupportedMediaException(FIELD, IMAGE_FORMATS);
        }
        Dimension size = ImageProcessor.sourceSize(bytes);
        if (size != null && Math.min(size.width, size.height) < MIN_IMAGE_SIDE) {
            throw new ValidationFailedException(List.of(new FieldViolation(FIELD,
                    "Зображення замале: коротша сторона має бути щонайменше " + MIN_IMAGE_SIDE + " px")));
        }
        ProcessedImage processed = images.process(bytes, FIELD);
        String full = "uploads/" + id + "/image.jpg";
        String thumb = "uploads/" + id + "/thumb.jpg";
        storage.put(full, processed.full(), JPEG);
        keys.add(full);
        storage.put(thumb, processed.thumb(), JPEG);
        keys.add(thumb);
        record.key(full).thumbKey(thumb).contentType(JPEG).width(processed.width()).height(processed.height());
    }

    private void storeAudio(Path received, String id, Upload.UploadBuilder record, List<String> keys,
                            List<Path> temp) throws IOException {
        AudioFormat format = AudioFormat.sniff(head(received)).orElseThrow(
                () -> new UnsupportedMediaException(FIELD, AUDIO_FORMATS));
        // jaudiotagger picks its reader by the extension
        Path named = Files.move(received, received.resolveSibling(received.getFileName() + "." + format.extension()));
        temp.add(named);
        AudioProcessor.ProcessedAudio processed;
        try {
            processed = audio.process(named, format);
        } catch (AudioProcessor.UnreadableAudioException e) {
            log.info("Upload {}: the track could not be read ({})", id, e.getMessage());
            throw new UnsupportedMediaException(FIELD, "Не вдалося прочитати трек. " + AUDIO_FORMATS);
        }
        temp.add(processed.file());
        if (processed.durationSec() < MIN_AUDIO_SEC || processed.durationSec() > MAX_AUDIO_SEC) {
            throw new ValidationFailedException(List.of(new FieldViolation(FIELD,
                    "Трек має тривати від 30 с до 12 хв")));
        }
        String key = "uploads/" + id + "/audio." + format.extension();
        storage.putFile(key, processed.file(), format.contentType());
        keys.add(key);
        record.key(key).contentType(format.contentType()).durationSec(processed.durationSec())
                .titleHint(processed.titleHint());
    }

    /** Copies the upload with a byte counter (stops past {@code max}: 413) and its SHA-256. */
    private Copied copy(MultipartFile file, Path to, long max, UploadKind kind) throws IOException {
        MessageDigest sha256 = sha256();
        long total = 0;
        byte[] buffer = new byte[64 * 1024];
        try (InputStream in = file.getInputStream(); OutputStream out = Files.newOutputStream(to)) {
            int n;
            while ((n = in.read(buffer)) != -1) {
                total += n;
                if (total > max) {
                    throw tooLarge(kind);
                }
                sha256.update(buffer, 0, n);
                out.write(buffer, 0, n);
            }
        }
        if (total == 0) {
            throw new ValidationFailedException(List.of(new FieldViolation(FIELD, "Порожній файл")));
        }
        return new Copied(total, HexFormat.of().formatHex(sha256.digest()));
    }

    private PayloadTooLargeException tooLarge(UploadKind kind) {
        return new PayloadTooLargeException((kind == UploadKind.AUDIO ? "Трек більший за " : "Зображення більше за ")
                + maxBytes(kind) / MB + " МБ");
    }

    private static byte[] head(Path file) throws IOException {
        try (InputStream in = Files.newInputStream(file)) {
            return in.readNBytes(16);
        }
    }

    private static UploadPurpose purpose(String name) {
        Optional<UploadPurpose> purpose = Optional.ofNullable(name).map(String::trim)
                .flatMap(n -> {
                    try {
                        return Optional.of(UploadPurpose.valueOf(n.toUpperCase(Locale.ROOT)));
                    } catch (IllegalArgumentException e) {
                        return Optional.empty();
                    }
                });
        return purpose.orElseThrow(() -> new ValidationFailedException(List.of(new FieldViolation("purpose",
                "Невідоме призначення файла: PORTRAIT, PHOTO, WORK_IMAGE або WORK_AUDIO"))));
    }

    /** The file name without a path and control characters, at most {@value #ORIGINAL_NAME_MAX} characters. */
    static String originalName(String name) {
        if (name == null) {
            return null;
        }
        String base = name.substring(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1)
                .replaceAll("\\p{Cntrl}", "").strip();
        if (base.isEmpty()) {
            return null;
        }
        if (base.length() <= ORIGINAL_NAME_MAX) {
            return base;
        }
        int end = Character.isHighSurrogate(base.charAt(ORIGINAL_NAME_MAX - 1)) ? ORIGINAL_NAME_MAX - 1
                : ORIGINAL_NAME_MAX;
        return base.substring(0, end);
    }

    private String newId() {
        byte[] bits = new byte[16];
        random.nextBytes(bits);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bits);
    }

    void deleteQuietly(List<String> keys) {
        if (keys == null) {
            return;
        }
        for (String key : keys) {
            try {
                storage.delete(key);
            } catch (RuntimeException e) {
                log.warn("Could not delete {} of an upload: {}", key, e.getMessage());
            }
        }
    }

    private static MessageDigest sha256() {
        try {
            return MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is not available", e);
        }
    }

    private record Copied(long bytes, String sha256) {
    }
}
