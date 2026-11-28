package com.nashi.enrichment;

import com.nashi.api.FieldViolation;
import com.nashi.api.ValidationFailedException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.web.servlet.HandlerInterceptor;

import java.util.List;
import java.util.Set;

/**
 * The body limit of the admin API (D-74), checked before anything is read: a request with a body must declare its
 * size in {@code Content-Length}, and that size must be at most {@code nashi.enrichment.max-body-bytes}. The servlet
 * container never reads past {@code Content-Length}, so the declared size is the most that reaches the JSON parser;
 * a body sent without it (chunked) is refused instead of being read to the end. Both are 400 {@code VALIDATION_FAILED}
 * on the field {@code body}. Runs after {@link AdminTokenInterceptor}, so only a holder of the token learns the limit.
 */
public class AdminBodyLimitInterceptor implements HandlerInterceptor {

    private static final Set<String> WITH_BODY = Set.of("POST", "PUT", "PATCH");

    private final long maxBytes;

    public AdminBodyLimitInterceptor(long maxBytes) {
        this.maxBytes = maxBytes;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        if (!WITH_BODY.contains(request.getMethod())) {
            return true;
        }
        long length = request.getContentLengthLong();
        if (length < 0) {
            throw new ValidationFailedException(List.of(
                    new FieldViolation("body", "Потрібен заголовок Content-Length")));
        }
        if (length > maxBytes) {
            throw new ValidationFailedException(List.of(new FieldViolation("body",
                    "Тіло запиту більше за " + maxBytes / 1024 + " КБ")));
        }
        return true;
    }
}
