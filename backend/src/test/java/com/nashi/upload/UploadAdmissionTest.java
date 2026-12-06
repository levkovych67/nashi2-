package com.nashi.upload;

import com.nashi.api.PayloadTooLargeException;
import com.nashi.api.RateLimitedException;
import com.nashi.api.ValidationFailedException;
import com.nashi.ratelimit.RateLimitPolicy;
import com.nashi.ratelimit.RateLimiter;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class UploadAdmissionTest {

    private static final long MAX = 20L * 1024 * 1024;

    private final RateLimiter limiter = mock(RateLimiter.class);
    private final UploadService uploads = mock(UploadService.class);
    private final UploadAdmission admission = new UploadAdmission(limiter, uploads);

    private static MockHttpServletRequest post(long length) {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/v2/uploads") {
            @Override
            public long getContentLengthLong() {
                return length;
            }
        };
        request.setRemoteAddr("10.0.0.7");
        return request;
    }

    private boolean admit(MockHttpServletRequest request) {
        when(uploads.maxBytes()).thenReturn(MAX);
        return admission.preHandle(request, new MockHttpServletResponse(), new Object());
    }

    @Test
    void takesAnUploadTokenThenLetsADeclaredBodyThrough() {
        assertThat(admit(post(MAX))).isTrue();
        verify(limiter).check(RateLimitPolicy.UPLOADS, "10.0.0.7");
    }

    @Test
    void aBodyWithoutContentLengthIs400OnFile() {
        assertThatThrownBy(() -> admit(post(-1))).isInstanceOfSatisfying(ValidationFailedException.class,
                e -> assertThat(e.errors().getFirst().field()).isEqualTo("file"));
    }

    @Test
    void aBodyOverTheLargestFileIs413BeforeItIsRead() {
        assertThatThrownBy(() -> admit(post(MAX + UploadAdmission.ENVELOPE_BYTES + 1)))
                .isInstanceOf(PayloadTooLargeException.class);
    }

    @Test
    void theRateLimitComesFirst() {
        doThrow(new RateLimitedException(60)).when(limiter).check(RateLimitPolicy.UPLOADS, "10.0.0.7");

        assertThatThrownBy(() -> admit(post(-1))).isInstanceOf(RateLimitedException.class);
    }

    @Test
    void otherMethodsPass() {
        MockHttpServletRequest delete = new MockHttpServletRequest("DELETE", "/api/v2/uploads/x");
        assertThat(admission.preHandle(delete, new MockHttpServletResponse(), new Object())).isTrue();
        verifyNoInteractions(limiter);
        verify(uploads, never()).maxBytes();
    }
}
