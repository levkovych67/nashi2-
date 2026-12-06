package com.nashi.upload;

import com.nashi.api.UnavailableException;
import jakarta.annotation.PreDestroy;
import org.jaudiotagger.audio.AudioFile;
import org.jaudiotagger.audio.AudioFileIO;
import org.jaudiotagger.tag.FieldKey;
import org.jaudiotagger.tag.Tag;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Arrays;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.Semaphore;
import java.util.concurrent.ThreadFactory;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Reads and cleans an uploaded track (D-162): its length and title from the header and tags (jaudiotagger), then a
 * copy without any tag, so covers, comments and whatever personal data the tags held never reach storage (D-126,
 * D-168). MP3 tags are cut out byte-wise (ID3v2 at the start, ID3v2 with a footer, APEv2, Lyrics3v2 and ID3v1 at the
 * end) and the copy must start with a Layer III frame; an M4A copy has its metadata removed by jaudiotagger.
 * <p>
 * The parser runs untrusted input, so it is bounded: at most {@value #PERMITS} tracks at a time (an upload that gets
 * no slot within {@link #PERMIT_WAIT} is answered 503 {@code UNAVAILABLE}), each on a pool thread whose result is
 * waited for at most {@link #PARSE_TIMEOUT} (then the track counts as unreadable). A slot is given back only when its
 * parse really ends, so a parse that outlives its timeout cannot let a third one start.
 */
@Component
public class AudioProcessor {

    static final int PERMITS = 2;
    static final Duration PERMIT_WAIT = Duration.ofSeconds(10);
    static final Duration PARSE_TIMEOUT = Duration.ofSeconds(5);
    /** Longest title hint passed back to the form (a work title is at most 200 characters). */
    static final int TITLE_MAX = 200;

    private final Semaphore permits;
    private final Duration permitWait;
    private final Duration parseTimeout;
    private final ExecutorService pool;

    public AudioProcessor() {
        this(PERMITS, PERMIT_WAIT, PARSE_TIMEOUT);
    }

    AudioProcessor(int permits, Duration permitWait, Duration parseTimeout) {
        this.permits = new Semaphore(permits, true);
        this.permitWait = permitWait;
        this.parseTimeout = parseTimeout;
        AtomicInteger n = new AtomicInteger();
        ThreadFactory threads = r -> {
            Thread t = new Thread(r, "audio-parse-" + n.incrementAndGet());
            t.setDaemon(true);
            return t;
        };
        this.pool = Executors.newFixedThreadPool(Math.max(1, permits), threads);
    }

    /**
     * @param input  the uploaded bytes on disk, named with the extension of {@code format} (jaudiotagger picks its
     *               reader by it)
     * @return the cleaned copy (a new temporary file the caller deletes), its length and the title of its tags
     * @throws UnreadableAudioException when the track cannot be read within {@link #PARSE_TIMEOUT}
     * @throws UnavailableException     when no slot frees up within {@link #PERMIT_WAIT}
     */
    public ProcessedAudio process(Path input, AudioFormat format) {
        acquire();
        Future<ProcessedAudio> result;
        try {
            result = pool.submit(() -> {
                try {
                    return processNow(input, format);
                } finally {
                    permits.release();
                }
            });
        } catch (RuntimeException e) {
            permits.release();
            throw e;
        }
        try {
            return result.get(parseTimeout.toMillis(), TimeUnit.MILLISECONDS);
        } catch (TimeoutException e) {
            result.cancel(true);
            throw new UnreadableAudioException("the parse took longer than " + parseTimeout, e);
        } catch (ExecutionException e) {
            if (e.getCause() instanceof UnreadableAudioException unreadable) {
                throw unreadable;
            }
            throw new UnreadableAudioException(e.getCause().getClass().getSimpleName(), e.getCause());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            result.cancel(true);
            throw busy();
        }
    }

    private void acquire() {
        try {
            if (!permits.tryAcquire(permitWait.toMillis(), TimeUnit.MILLISECONDS)) {
                throw busy();
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw busy();
        }
    }

    private static UnavailableException busy() {
        return new UnavailableException("Сервер зараз обробляє інші треки. Спробуйте за хвилину");
    }

    private static ProcessedAudio processNow(Path input, AudioFormat format) throws IOException {
        String title = title(input);
        Path out = Files.createTempFile("nashi-audio-clean-", "." + format.extension());
        try {
            if (format == AudioFormat.MP3) {
                Files.write(out, stripMp3(Files.readAllBytes(input)));
            } else {
                Files.copy(input, out, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                deleteTags(read(out));
            }
            AudioFile clean = read(out);
            int seconds = (int) Math.round(clean.getAudioHeader().getPreciseTrackLength());
            return new ProcessedAudio(out, seconds, title, Files.size(out));
        } catch (IOException | RuntimeException e) {
            Files.deleteIfExists(out);
            throw e;
        }
    }

    private static void deleteTags(AudioFile file) {
        try {
            AudioFileIO.delete(file);
        } catch (Exception e) {
            throw new UnreadableAudioException("tags could not be removed: " + e.getClass().getSimpleName(), e);
        }
    }

    private static AudioFile read(Path file) {
        try {
            return AudioFileIO.read(file.toFile());
        } catch (Exception e) {
            throw new UnreadableAudioException("not readable audio: " + e.getClass().getSimpleName(), e);
        }
    }

    /** The title of the track's tags, trimmed, without control characters, at most {@value #TITLE_MAX}; or null. */
    static String title(Path input) {
        try {
            Tag tag = AudioFileIO.read(input.toFile()).getTag();
            if (tag == null) {
                return null;
            }
            String title = tag.getFirst(FieldKey.TITLE);
            if (title == null) {
                return null;
            }
            String clean = title.replaceAll("\\p{Cntrl}", " ").strip();
            if (clean.isEmpty()) {
                return null;
            }
            return clean.length() <= TITLE_MAX ? clean
                    : clean.substring(0, Character.isHighSurrogate(clean.charAt(TITLE_MAX - 1)) ? TITLE_MAX - 1
                    : TITLE_MAX);
        } catch (Exception e) {
            return null;
        }
    }

    /**
     * The MPEG frames of an MP3 without its tags: ID3v2 tags (and the zero padding after them) at the start; an
     * ID3v1 tag, a Lyrics3v2 block, an APEv2 tag and an ID3v2 tag with a footer at the end.
     *
     * @throws UnreadableAudioException when what is left does not start with a Layer III frame
     */
    static byte[] stripMp3(byte[] data) {
        int start = 0;
        while (start + 10 <= data.length && data[start] == 'I' && data[start + 1] == 'D' && data[start + 2] == '3') {
            boolean footer = (data[start + 5] & 0x10) != 0;
            start += 10 + syncsafe(data, start + 6) + (footer ? 10 : 0);
        }
        while (start < data.length && data[start] == 0) {
            start++;
        }
        int end = data.length;
        boolean cut = true;
        while (cut && end > start) {
            cut = false;
            if (end - start >= 128 && matches(data, end - 128, "TAG")) {
                end -= 128;
                cut = true;
            }
            if (end - start >= 15 && matches(data, end - 9, "LYRICS200")) {
                int size = digits(data, end - 15, 6);
                if (size >= 0 && end - 15 - size >= start) {
                    end -= 15 + size;
                    cut = true;
                }
            }
            if (end - start >= 32 && matches(data, end - 32, "APETAGEX")) {
                int size = littleEndian(data, end - 32 + 12);
                boolean header = (data[end - 32 + 23] & 0x80) != 0;
                int total = size + (header ? 32 : 0);
                if (size >= 32 && end - total >= start) {
                    end -= total;
                    cut = true;
                }
            }
            if (end - start >= 10 && matches(data, end - 10, "3DI")) {
                int total = 20 + syncsafe(data, end - 10 + 6);
                if (end - total >= start) {
                    end -= total;
                    cut = true;
                }
            }
        }
        if (start >= end || !AudioFormat.isLayer3FrameSync(data, start)) {
            throw new UnreadableAudioException("no MPEG Layer III frame after the tags");
        }
        return Arrays.copyOfRange(data, start, end);
    }

    private static int syncsafe(byte[] d, int at) {
        return ((d[at] & 0x7F) << 21) | ((d[at + 1] & 0x7F) << 14) | ((d[at + 2] & 0x7F) << 7) | (d[at + 3] & 0x7F);
    }

    private static int littleEndian(byte[] d, int at) {
        return (d[at] & 0xFF) | ((d[at + 1] & 0xFF) << 8) | ((d[at + 2] & 0xFF) << 16) | ((d[at + 3] & 0x7F) << 24);
    }

    private static int digits(byte[] d, int at, int n) {
        int value = 0;
        for (int i = at; i < at + n; i++) {
            if (d[i] < '0' || d[i] > '9') {
                return -1;
            }
            value = value * 10 + (d[i] - '0');
        }
        return value;
    }

    private static boolean matches(byte[] d, int at, String ascii) {
        byte[] want = ascii.getBytes(StandardCharsets.US_ASCII);
        if (at < 0 || at + want.length > d.length) {
            return false;
        }
        for (int i = 0; i < want.length; i++) {
            if (d[at + i] != want[i]) {
                return false;
            }
        }
        return true;
    }

    @PreDestroy
    public void close() {
        pool.shutdownNow();
    }

    /** A cleaned track: the temporary file, its length in whole seconds and the title of its tags (or null). */
    public record ProcessedAudio(Path file, int durationSec, String titleHint, long bytes) {
    }

    /** The bytes are not a readable MP3 or M4A, or reading them took too long. */
    public static class UnreadableAudioException extends RuntimeException {

        public UnreadableAudioException(String message) {
            super(message);
        }

        public UnreadableAudioException(String message, Throwable cause) {
            super(message, cause);
        }
    }
}
