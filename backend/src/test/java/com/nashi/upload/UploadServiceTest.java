package com.nashi.upload;

import com.nashi.api.PayloadTooLargeException;
import com.nashi.api.RateLimitedException;
import com.nashi.config.NashiProperties;
import com.nashi.media.FileStorage;
import com.nashi.media.ImageProcessor;
import com.nashi.ratelimit.RateLimitPolicy;
import com.nashi.ratelimit.RateLimiter;
import com.nashi.submission.IpHasher;
import org.junit.jupiter.api.Test;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.mock.web.MockMultipartFile;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

class UploadServiceTest {

    private final RateLimiter limiter = mock(RateLimiter.class);
    private final FileStorage storage = mock(FileStorage.class);
    private final MongoTemplate mongo = mock(MongoTemplate.class);
    private final NashiProperties properties = new NashiProperties(null, null, null, null,
            new NashiProperties.SubmissionProps(5, 10, 30, 1000, 4, 12, 5, 20, 150, 6000, false),
            new NashiProperties.UploadProps(5120, Duration.ofHours(24)), null, null, null, null);
    private final UploadService service = new UploadService(limiter, new ImageProcessor(), new AudioProcessor(),
            storage, mongo, new IpHasher("test"), properties,
            Clock.fixed(Instant.parse("2026-12-06T10:00:00Z"), ZoneOffset.UTC));

    @Test
    void spendsOneMegabyteTokenPerStartedMegabyteBeforeAnythingIsStored() {
        byte[] bytes = new byte[(int) (1.5 * 1024 * 1024)];
        doThrow(new RateLimitedException(100)).when(limiter).check(eq(RateLimitPolicy.UPLOAD_MB), anyString(), anyLong());

        assertThatThrownBy(() -> service.upload(new MockMultipartFile("file", "a.jpg", null, bytes), "PHOTO", "1.2.3.4"))
                .isInstanceOf(RateLimitedException.class);

        verify(limiter).check(RateLimitPolicy.UPLOAD_MB, "1.2.3.4", 2L);
        verifyNoInteractions(storage, mongo);
    }

    @Test
    void aTrackOver20MbIs413WithoutSpendingTheBudget() {
        byte[] bytes = new byte[20 * 1024 * 1024 + 1];

        assertThatThrownBy(() -> service.upload(new MockMultipartFile("file", "a.mp3", null, bytes), "WORK_AUDIO",
                "1.2.3.4")).isInstanceOfSatisfying(PayloadTooLargeException.class,
                        e -> assertThat(e.getMessage()).isEqualTo("Трек більший за 20 МБ"));
        verify(limiter, never()).check(eq(RateLimitPolicy.UPLOAD_MB), anyString(), anyLong());
    }

    @Test
    void originalNamesLoseTheirPathAndControlCharacters() {
        assertThat(UploadService.originalName("/home/me/фото\u0007.jpg")).isEqualTo("фото.jpg");
        assertThat(UploadService.originalName("a".repeat(150))).hasSize(100);
        assertThat(UploadService.originalName("  ")).isNull();
        assertThat(UploadService.originalName(null)).isNull();
    }
}
