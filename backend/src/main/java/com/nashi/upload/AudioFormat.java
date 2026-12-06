package com.nashi.upload;

import java.nio.charset.StandardCharsets;
import java.util.Optional;
import java.util.Set;

/**
 * Accepted audio formats, recognised by their first bytes (D-162), never by the file name or the declared type: MP3
 * (an ID3v2 tag or an MPEG-1/2 Layer III frame sync) and M4A (an ISO media {@code ftyp} box with the brand
 * {@code M4A }, {@code mp42} or {@code isom}).
 */
public enum AudioFormat {
    MP3("mp3", "audio/mpeg"),
    M4A("m4a", "audio/mp4");

    private static final Set<String> M4A_BRANDS = Set.of("M4A ", "mp42", "isom");

    private final String extension;
    private final String contentType;

    AudioFormat(String extension, String contentType) {
        this.extension = extension;
        this.contentType = contentType;
    }

    public String extension() {
        return extension;
    }

    public String contentType() {
        return contentType;
    }

    /** @param head the first bytes of the file (12 are enough) */
    public static Optional<AudioFormat> sniff(byte[] head) {
        if (head == null || head.length < 3) {
            return Optional.empty();
        }
        if (head[0] == 'I' && head[1] == 'D' && head[2] == '3') {
            return Optional.of(MP3);
        }
        if (isLayer3FrameSync(head, 0)) {
            return Optional.of(MP3);
        }
        if (head.length >= 12 && head[4] == 'f' && head[5] == 't' && head[6] == 'y' && head[7] == 'p'
                && M4A_BRANDS.contains(new String(head, 8, 4, StandardCharsets.ISO_8859_1))) {
            return Optional.of(M4A);
        }
        return Optional.empty();
    }

    /**
     * An MPEG audio frame header at {@code at}: 11 sync bits, a valid version, Layer III, a bitrate index that is not
     * "free" or "bad" and a valid sample rate.
     */
    static boolean isLayer3FrameSync(byte[] data, int at) {
        if (data.length < at + 4) {
            return false;
        }
        int b1 = data[at + 1] & 0xFF;
        int b2 = data[at + 2] & 0xFF;
        boolean sync = (data[at] & 0xFF) == 0xFF && (b1 & 0xE0) == 0xE0;
        boolean version = ((b1 >> 3) & 0x03) != 0x01;
        boolean layer3 = ((b1 >> 1) & 0x03) == 0x01;
        int bitrate = (b2 >> 4) & 0x0F;
        int sampleRate = (b2 >> 2) & 0x03;
        return sync && version && layer3 && bitrate != 0 && bitrate != 0x0F && sampleRate != 0x03;
    }
}
