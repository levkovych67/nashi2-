package com.nashi.moderation;

import com.nashi.media.FileStorage;
import com.nashi.submission.ModerationAction;
import com.nashi.submission.ModerationEntry;
import com.nashi.submission.StoredFile;
import com.nashi.submission.Submission;
import com.nashi.submission.SubmissionCreatedEvent;
import com.nashi.submission.SubmissionRepository;
import com.nashi.submission.SubmissionStatus;
import com.nashi.submission.SubmittedWork;
import com.nashi.submission.TelegramRefs;
import com.nashi.telegram.Html;
import com.nashi.telegram.NamedBytes;
import com.nashi.telegram.TelegramGateway;
import com.nashi.telegram.TelegramProperties;
import com.nashi.upload.UploadKind;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * Posts a new submission to the moderation chat: the photos as an album (uploaded as bytes, because
 * {@code submissions/} is private), then the card with the buttons as a reply to the first photo. The message ids
 * are stored with a {@code SENT} entry (and {@code DUPLICATE_WARNING} for a possible duplicate). A failure is logged
 * as {@code FAILED} and keeps the album ids, so {@link NotifyRetryJob} sends only what is missing.
 * <p>
 * A profile submission (D-166) sends more before its card, in this order, each a step: the portrait and photos (one
 * album), the work pictures in albums of at most {@value #MAX_ALBUM} captioned with their titles, each track
 * ({@code sendAudio}, a reply to the first photo) and the biography (replies of at most {@value #BIO_PART_MAX}
 * characters). The steps done and every message id sent are kept ({@code mediaSteps}, {@code mediaMessageIds}) also
 * after a failure, so a retry starts at the first step not done. Captions are plain text; the contact e-mail is only
 * in the card.
 */
@Component
public class SubmissionNotifier {

    private static final Logger log = LoggerFactory.getLogger(SubmissionNotifier.class);
    /** Bot API: at most 10 media in a group. */
    static final int MAX_ALBUM = 10;
    /** Bot API: a caption is at most 1024 characters. */
    static final int CAPTION_MAX = 1024;
    /** One biography message, escaped; well under Telegram's 4096 with room for its heading. */
    static final int BIO_PART_MAX = 3800;

    private final SubmissionRepository submissions;
    private final FileStorage storage;
    private final TelegramGateway gateway;
    private final TelegramProperties telegram;
    private final SubmissionCardFormatter cards;
    private final Clock clock;

    public SubmissionNotifier(SubmissionRepository submissions, FileStorage storage, TelegramGateway gateway,
                              TelegramProperties telegram, SubmissionCardFormatter cards, Clock clock) {
        this.submissions = submissions;
        this.storage = storage;
        this.gateway = gateway;
        this.telegram = telegram;
        this.cards = cards;
        this.clock = clock;
    }

    @Async("telegramExecutor")
    @EventListener
    public void onCreated(SubmissionCreatedEvent event) {
        send(event.submissionId());
    }

    /**
     * Sends a {@code PENDING} submission that has no control message yet; anything else is skipped. Never throws.
     * With sending disabled nothing is read or stored, so the submission stays due for {@link NotifyRetryJob}.
     */
    public void send(String submissionId) {
        Submission s = submissions.findById(submissionId).orElse(null);
        if (s == null || s.getStatus() != SubmissionStatus.PENDING || controlMessageId(s.getTelegram()) != null) {
            log.debug("Submission {} needs no notification", submissionId);
            return;
        }
        if (!telegram.sendingEnabled()) {
            log.info("Telegram sending off, submission {} not sent to moderation", submissionId);
            return;
        }
        if (s.isProfile()) {
            sendProfile(s);
            return;
        }
        List<Integer> album = albumMessageIds(s.getTelegram());
        try {
            if (album.isEmpty()) {
                album = gateway.sendAlbum(photos(s));
            }
            int controlId = gateway.sendControl(cards.card(s), SubmissionCardFormatter.buttons(submissionId),
                    album.isEmpty() ? null : album.getFirst());
            if (controlId < 0) {
                log.info("Telegram sending off, submission {} not sent to moderation", submissionId);
                return;
            }
            recordSent(s, refs(album, controlId));
        } catch (RuntimeException e) {
            recordFailure(s, album.isEmpty() ? null : refs(album, null), e);
        }
    }

    /** A profile submission: the steps not yet done, then the card (see the class comment). */
    private void sendProfile(Submission s) {
        TelegramRefs refs = s.getTelegram();
        List<Integer> album = new ArrayList<>(albumMessageIds(refs));
        List<Integer> media = new ArrayList<>(refs == null || refs.mediaMessageIds() == null ? List.of()
                : refs.mediaMessageIds());
        int done = refs == null || refs.mediaSteps() == null ? 0 : refs.mediaSteps();
        List<Step> steps = steps(s);
        try {
            for (int i = done; i < steps.size(); i++) {
                List<Integer> ids = steps.get(i).send(album.isEmpty() ? null : album.getFirst());
                if (i == 0) {
                    album = new ArrayList<>(ids);
                }
                media.addAll(ids);
                done = i + 1;
            }
            int controlId = gateway.sendControl(cards.card(s), SubmissionCardFormatter.buttons(s.getId()),
                    album.isEmpty() ? null : album.getFirst());
            if (controlId < 0) {
                log.info("Telegram sending off, submission {} not sent to moderation", s.getId());
                return;
            }
            recordSent(s, refs(album, controlId, media, done));
        } catch (RuntimeException e) {
            recordFailure(s, done == 0 ? refs : refs(album, null, media, done), e);
        }
    }

    /** One send before the card; returns the ids of the messages it sent. */
    private interface Step {
        List<Integer> send(Integer replyTo);
    }

    /**
     * The sends of a profile submission, in order; each reads its files only when it runs. The first is always the
     * album of the portrait and photos.
     */
    private List<Step> steps(Submission s) {
        List<Step> steps = new ArrayList<>();
        List<StoredFile> photos = new ArrayList<>();
        if (s.getPortrait() != null) {
            photos.add(s.getPortrait());
        }
        if (s.getPhotos() != null) {
            photos.addAll(s.getPhotos().stream().filter(p -> p != null).toList());
        }
        steps.add(replyTo -> gateway.sendAlbum(photoBytes(photos)));
        List<SubmittedWork> works = s.getWorks() == null ? List.of() : s.getWorks();
        List<Integer> pictured = new ArrayList<>();
        List<Integer> tracks = new ArrayList<>();
        for (int i = 0; i < works.size(); i++) {
            StoredFile file = works.get(i).file();
            if (file != null && file.kind() == UploadKind.IMAGE) {
                pictured.add(i);
            } else if (file != null && file.kind() == UploadKind.AUDIO) {
                tracks.add(i);
            }
        }
        for (int from = 0; from < pictured.size(); from += MAX_ALBUM) {
            List<Integer> chunk = pictured.subList(from, Math.min(pictured.size(), from + MAX_ALBUM));
            steps.add(replyTo -> gateway.sendAlbum(chunk.stream().map(i -> {
                StoredFile file = works.get(i).file();
                return new NamedBytes(name(file.key()), storage.get(file.key()), caption(i, works.get(i), null));
            }).toList()));
        }
        for (int i : tracks) {
            SubmittedWork w = works.get(i);
            steps.add(replyTo -> {
                int id = gateway.sendAudio(new NamedBytes(trackName(i, w), storage.get(w.file().key()),
                        caption(i, w, SubmissionCardFormatter.duration(w.file().durationSec()))), replyTo);
                return id < 0 ? List.of() : List.of(id);
            });
        }
        List<String> biography = biographyMessages(s.getBiography());
        for (String part : biography) {
            steps.add(replyTo -> {
                int id = gateway.sendReply(part, replyTo);
                return id < 0 ? List.of() : List.of(id);
            });
        }
        return steps;
    }

    private List<NamedBytes> photoBytes(List<StoredFile> photos) {
        List<NamedBytes> out = new ArrayList<>();
        for (int i = 0; i < photos.size(); i++) {
            out.add(new NamedBytes(name(photos.get(i).key()), storage.get(photos.get(i).key()),
                    i == 0 ? "Портрет" : "Фото " + (i + 1)));
        }
        return out;
    }

    /** «3. Назва (2021) · 3:15», plain text, at most {@value #CAPTION_MAX} characters. */
    static String caption(int index, SubmittedWork w, String length) {
        String text = (index + 1) + ". " + (w.title() == null ? "" : w.title())
                + (w.year() == null ? "" : " (" + w.year() + ")")
                + (length == null ? "" : " · " + length);
        return SubmissionCardFormatter.truncate(text, CAPTION_MAX);
    }

    /** «3. Назва.mp3»: the work's number and title without characters a file name cannot hold, and the extension. */
    static String trackName(int index, SubmittedWork w) {
        String title = (w.title() == null ? "" : w.title()).replaceAll("[\\p{Cntrl}/\\\\:*?\"<>|]", " ").strip();
        String base = SubmissionCardFormatter.truncate((index + 1) + ". " + title, 60);
        return base + "." + w.file().extension();
    }

    /**
     * The biography as replies: escaped, cut at a paragraph break or a space so each is at most
     * {@value #BIO_PART_MAX} characters; the first starts with «📚 Біографія», numbered when there are several.
     */
    static List<String> biographyMessages(String biography) {
        if (biography == null || biography.isBlank()) {
            return List.of();
        }
        List<String> parts = new ArrayList<>();
        String rest = biography.strip();
        while (!rest.isEmpty()) {
            int end = rest.length();
            while (Html.escape(rest.substring(0, end)).length() > BIO_PART_MAX) {
                int limit = Math.max(1, end * BIO_PART_MAX / Html.escape(rest.substring(0, end)).length());
                int cut = rest.lastIndexOf("\n\n", limit);
                if (cut < limit / 2) {
                    cut = rest.lastIndexOf(' ', limit);
                }
                if (cut < limit / 2) {
                    cut = Character.isHighSurrogate(rest.charAt(limit - 1)) ? limit - 1 : limit;
                }
                end = Math.max(1, cut);
            }
            parts.add(Html.escape(rest.substring(0, end).strip()));
            rest = rest.substring(end).strip();
        }
        List<String> messages = new ArrayList<>();
        for (int i = 0; i < parts.size(); i++) {
            String heading = "📚 <b>Біографія</b>" + (parts.size() > 1 ? " (" + (i + 1) + "/" + parts.size() + ")" : "");
            messages.add(heading + "\n" + parts.get(i));
        }
        return messages;
    }

    private static String name(String key) {
        return key.substring(key.lastIndexOf('/') + 1);
    }

    private void recordSent(Submission s, TelegramRefs refs) {
        Instant now = clock.instant();
        List<ModerationEntry> entries = entries(s);
        entries.add(new ModerationEntry(ModerationAction.SENT, null, now, null));
        if (s.getDuplicateOfArtistId() != null) {
            entries.add(new ModerationEntry(ModerationAction.DUPLICATE_WARNING, null, now,
                    s.getDuplicateOfArtistId()));
        }
        s.setTelegram(refs);
        s.setModerationLog(entries);
        submissions.save(s);
    }

    /** {@code refs}: what was sent so far, kept for the retry; {@code null} leaves the stored refs as they are. */
    private void recordFailure(Submission s, @Nullable TelegramRefs refs, RuntimeException cause) {
        String reason = FailureReason.of(cause);
        log.warn("Sending submission {} to moderation failed: {}", s.getId(), reason);
        try {
            List<ModerationEntry> entries = entries(s);
            entries.add(new ModerationEntry(ModerationAction.FAILED, null, clock.instant(), reason));
            if (refs != null) {
                s.setTelegram(refs);
            }
            s.setModerationLog(entries);
            submissions.save(s);
        } catch (RuntimeException e) {
            log.error("Could not record the failed notification of submission {}", s.getId(), e);
        }
    }

    private List<NamedBytes> photos(Submission s) {
        List<NamedBytes> photos = new ArrayList<>();
        for (String key : ArtistFromSubmission.fullImageKeys(s)) {
            photos.add(new NamedBytes(key.substring(key.lastIndexOf('/') + 1), storage.get(key)));
        }
        return photos;
    }

    private TelegramRefs refs(List<Integer> album, @Nullable Integer controlMessageId) {
        return new TelegramRefs(telegram.moderation().chatId(), telegram.moderation().threadId(), List.copyOf(album),
                controlMessageId);
    }

    private TelegramRefs refs(List<Integer> album, @Nullable Integer controlMessageId, List<Integer> media,
                              int steps) {
        return new TelegramRefs(telegram.moderation().chatId(), telegram.moderation().threadId(), List.copyOf(album),
                controlMessageId, List.copyOf(media), steps);
    }

    private static List<ModerationEntry> entries(Submission s) {
        return s.getModerationLog() == null ? new ArrayList<>() : new ArrayList<>(s.getModerationLog());
    }

    private static @Nullable Integer controlMessageId(@Nullable TelegramRefs refs) {
        return refs == null ? null : refs.controlMessageId();
    }

    private static List<Integer> albumMessageIds(@Nullable TelegramRefs refs) {
        return refs == null || refs.albumMessageIds() == null ? List.of() : refs.albumMessageIds();
    }
}
