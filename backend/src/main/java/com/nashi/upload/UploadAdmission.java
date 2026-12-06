package com.nashi.upload;

import com.nashi.api.FieldViolation;
import com.nashi.api.PayloadTooLargeException;
import com.nashi.api.ValidationFailedException;
import com.nashi.ratelimit.ClientIp;
import com.nashi.ratelimit.RateLimitPolicy;
import com.nashi.ratelimit.RateLimiter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.web.servlet.HandlerInterceptor;

import java.util.List;

/**
 * What {@code POST /uploads} checks before the body is read (multipart is resolved lazily,
 * {@code spring.servlet.multipart.resolve-lazily}): the request count per IP ({@code UPLOADS}, 429 with
 * {@code Retry-After}), a declared {@code Content-Length} (a chunked body is 400 on the field {@code file}) and that
 * length against the largest file plus the multipart envelope (413). A flooding client is turned away without the
 * server writing its file to disk.
 */
public class UploadAdmission implements HandlerInterceptor {

    /** Room for the multipart boundaries, headers and the {@code purpose} part. */
    static final long ENVELOPE_BYTES = 64 * 1024;

    private final RateLimiter limiter;
    private final UploadService uploads;

    public UploadAdmission(RateLimiter limiter, UploadService uploads) {
        this.limiter = limiter;
        this.uploads = uploads;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        if (!"POST".equals(request.getMethod())) {
            return true;
        }
        limiter.check(RateLimitPolicy.UPLOADS, ClientIp.of(request));
        long length = request.getContentLengthLong();
        if (length < 0) {
            throw new ValidationFailedException(List.of(
                    new FieldViolation(UploadService.FIELD, "Потрібен заголовок Content-Length")));
        }
        if (length > uploads.maxBytes() + ENVELOPE_BYTES) {
            throw new PayloadTooLargeException("Файл більший за " + uploads.maxBytes() / (1024 * 1024) + " МБ");
        }
        return true;
    }
}
