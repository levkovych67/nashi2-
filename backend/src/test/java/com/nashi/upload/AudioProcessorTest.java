package com.nashi.upload;

import com.nashi.api.UnavailableException;
import org.jaudiotagger.audio.AudioFileIO;
import org.jaudiotagger.tag.FieldKey;
import org.jaudiotagger.tag.Tag;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class AudioProcessorTest {

    private final AudioProcessor processor = new AudioProcessor();
    private final List<Path> files = new ArrayList<>();

    @AfterEach
    void cleanUp() throws IOException {
        processor.close();
        for (Path p : files) {
            Files.deleteIfExists(p);
        }
    }

    private Path file(byte[] bytes, String ext) throws IOException {
        Path p = Files.createTempFile("audio-test-", "." + ext);
        Files.write(p, bytes);
        files.add(p);
        return p;
    }

    private AudioProcessor.ProcessedAudio process(byte[] bytes, AudioFormat format) throws IOException {
        AudioProcessor.ProcessedAudio result = processor.process(file(bytes, format.extension()), format);
        files.add(result.file());
        return result;
    }

    @Test
    void readsAnMp3AndStripsEveryTag() throws Exception {
        byte[] original = AudioFixtures.resource("track-31s.mp3");

        AudioProcessor.ProcessedAudio result = process(original, AudioFormat.MP3);

        assertThat(result.durationSec()).isEqualTo(31);
        assertThat(result.titleHint()).isEqualTo("Тестовий трек");
        byte[] clean = Files.readAllBytes(result.file());
        assertThat(result.bytes()).isEqualTo(clean.length).isLessThan(original.length);
        assertThat(AudioFormat.isLayer3FrameSync(clean, 0)).as("starts with a frame").isTrue();
        assertThat(new String(clean, StandardCharsets.ISO_8859_1)).doesNotContain("TAG").doesNotContain("ID3")
                .doesNotContain("APIC");
        assertThat(contains(clean, "приватний коментар".getBytes(StandardCharsets.UTF_16LE))).isFalse();
        Tag tag = AudioFileIO.read(result.file().toFile()).getTag();
        assertThat(tag == null || tag.getFirst(FieldKey.TITLE).isEmpty()).isTrue();
    }

    @Test
    void stripsBuiltTagsAtBothEnds() throws Exception {
        byte[] frames = AudioFixtures.mp3(40);
        byte[] tagged = AudioFixtures.tagged(frames, "Назва з тегу");

        AudioProcessor.ProcessedAudio result = process(tagged, AudioFormat.MP3);

        assertThat(Files.readAllBytes(result.file())).isEqualTo(frames);
        assertThat(result.titleHint()).isEqualTo("Назва з тегу");
        assertThat(result.durationSec()).isBetween(39, 41);
    }

    @Test
    void readsAnM4aAndRemovesItsMetadata() throws Exception {
        AudioProcessor.ProcessedAudio result = process(AudioFixtures.resource("track-31s.m4a"), AudioFormat.M4A);

        assertThat(result.durationSec()).isEqualTo(31);
        assertThat(result.titleHint()).isEqualTo("Тестовий трек");
        Tag tag = AudioFileIO.read(result.file().toFile()).getTag();
        assertThat(tag == null || (tag.getFirst(FieldKey.TITLE).isEmpty() && tag.getFirst(FieldKey.COMMENT).isEmpty()
                && tag.getArtworkList().isEmpty())).as("no title, comment or cover left").isTrue();
        byte[] clean = Files.readAllBytes(result.file());
        assertThat(contains(clean, "приватний коментар".getBytes(StandardCharsets.UTF_8))).isFalse();
        assertThat(contains(clean, "covr".getBytes(StandardCharsets.US_ASCII))).isFalse();
    }

    @Test
    void measuresLongTracks() throws Exception {
        assertThat(process(AudioFixtures.mp3(11 * 60), AudioFormat.MP3).durationSec()).isBetween(655, 665);
        assertThat(process(AudioFixtures.mp3(13 * 60), AudioFormat.MP3).durationSec()).isBetween(775, 785);
    }

    @Test
    void aTruncatedTagLeavesNoAudio() {
        byte[] tagged = AudioFixtures.tagged(AudioFixtures.mp3(40), "Назва");
        byte[] cut = AudioFixtures.truncated(tagged, 30);

        assertThatThrownBy(() -> process(cut, AudioFormat.MP3))
                .isInstanceOf(AudioProcessor.UnreadableAudioException.class);
    }

    @Test
    void anImageNamedMp3IsNotAudio() throws Exception {
        byte[] png = Files.readAllBytes(Path.of(getClass().getResource("/images/photo.png").toURI()));

        assertThat(AudioFormat.sniff(png)).isEmpty();
        assertThatThrownBy(() -> process(png, AudioFormat.MP3))
                .isInstanceOf(AudioProcessor.UnreadableAudioException.class);
    }

    @Test
    void m4aBytesNamedMp3AreAnM4a() {
        assertThat(AudioFormat.sniff(AudioFixtures.resource("track-31s.m4a"))).contains(AudioFormat.M4A);
        assertThat(AudioFormat.sniff(AudioFixtures.resource("track-31s.mp3"))).contains(AudioFormat.MP3);
        assertThat(AudioFormat.sniff(AudioFixtures.mp3(1))).contains(AudioFormat.MP3);
        assertThat(AudioFormat.sniff(new byte[] {0, 0, 0, 0x18, 'f', 't', 'y', 'p', 'q', 't', ' ', ' '})).isEmpty();
    }

    @Test
    void aParseOverTheTimeLimitIsUnreadable() throws Exception {
        AudioProcessor slow = new AudioProcessor(2, Duration.ofSeconds(1), Duration.ofNanos(1));
        try {
            Path track = file(AudioFixtures.resource("track-31s.m4a"), "m4a");
            assertThatThrownBy(() -> slow.process(track, AudioFormat.M4A))
                    .isInstanceOf(AudioProcessor.UnreadableAudioException.class);
        } finally {
            slow.close();
        }
    }

    @Test
    void noFreeSlotIsUnavailable() throws Exception {
        AudioProcessor none = new AudioProcessor(0, Duration.ofMillis(10), Duration.ofSeconds(5));
        try {
            Path track = file(AudioFixtures.resource("track-31s.mp3"), "mp3");
            assertThatThrownBy(() -> none.process(track, AudioFormat.MP3)).isInstanceOf(UnavailableException.class);
        } finally {
            none.close();
        }
    }

    private static boolean contains(byte[] data, byte[] part) {
        outer:
        for (int i = 0; i + part.length <= data.length; i++) {
            for (int j = 0; j < part.length; j++) {
                if (data[i + j] != part[j]) {
                    continue outer;
                }
            }
            return true;
        }
        return false;
    }
}
