package com.nashi.upload;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/**
 * Tracks for the upload tests. {@code track-31s.mp3} and {@code track-31s.m4a} (test resources, a 31 s sine made with
 * ffmpeg) carry a title, a comment, an artist and a cover. {@link #mp3(int)} builds a silent-looking CBR MP3 of any
 * length from bare frame headers (32 kbit/s, 44.1 kHz, mono; 104 bytes a frame), enough for jaudiotagger to measure
 * it, so the 11- and 13-minute cases need no large files.
 */
final class AudioFixtures {

    /** MPEG-1 Layer III, no CRC; 32 kbit/s, 44.1 kHz, no padding; mono. */
    private static final byte[] FRAME_HEADER = {(byte) 0xFF, (byte) 0xFB, (byte) 0x10, (byte) 0xC4};
    private static final int FRAME_BYTES = 104;
    private static final double FRAME_SECONDS = 1152.0 / 44_100;

    private AudioFixtures() {
    }

    static byte[] resource(String name) {
        try (InputStream in = AudioFixtures.class.getResourceAsStream("/audio/" + name)) {
            return in.readAllBytes();
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    /** About {@code seconds} of CBR frames. */
    static byte[] mp3(int seconds) {
        int frames = (int) Math.ceil(seconds / FRAME_SECONDS);
        byte[] out = new byte[frames * FRAME_BYTES];
        for (int i = 0; i < frames; i++) {
            System.arraycopy(FRAME_HEADER, 0, out, i * FRAME_BYTES, FRAME_HEADER.length);
        }
        return out;
    }

    /** {@code frames} with an ID3v2.3 tag (TIT2 {@code title}, COMM) in front and an ID3v1 tag behind. */
    static byte[] tagged(byte[] frames, String title) {
        ByteArrayOutputStream body = new ByteArrayOutputStream();
        body.writeBytes(textFrame("TIT2", title));
        body.writeBytes(textFrame("TPE1", "Приватне ім'я"));
        byte[] tagBody = body.toByteArray();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.writeBytes(new byte[] {'I', 'D', '3', 3, 0, 0});
        out.writeBytes(syncsafe(tagBody.length));
        out.writeBytes(tagBody);
        out.writeBytes(frames);
        byte[] v1 = new byte[128];
        v1[0] = 'T';
        v1[1] = 'A';
        v1[2] = 'G';
        byte[] secret = "secret comment".getBytes(StandardCharsets.ISO_8859_1);
        System.arraycopy(secret, 0, v1, 97, secret.length);
        out.writeBytes(v1);
        return out.toByteArray();
    }

    static byte[] truncated(byte[] bytes, int length) {
        return Arrays.copyOf(bytes, length);
    }

    private static byte[] textFrame(String id, String text) {
        byte[] utf16 = text.getBytes(StandardCharsets.UTF_16LE);
        int size = 1 + 2 + utf16.length;
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.writeBytes(id.getBytes(StandardCharsets.US_ASCII));
        out.writeBytes(new byte[] {(byte) (size >>> 24), (byte) (size >>> 16), (byte) (size >>> 8), (byte) size, 0, 0});
        out.write(1);
        out.write(0xFF);
        out.write(0xFE);
        out.writeBytes(utf16);
        return out.toByteArray();
    }

    private static byte[] syncsafe(int n) {
        return new byte[] {(byte) ((n >> 21) & 0x7F), (byte) ((n >> 14) & 0x7F), (byte) ((n >> 7) & 0x7F),
                (byte) (n & 0x7F)};
    }
}
