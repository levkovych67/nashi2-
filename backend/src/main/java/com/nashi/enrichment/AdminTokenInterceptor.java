package com.nashi.enrichment;

import com.nashi.api.NotFoundException;
import com.nashi.api.UnauthorizedException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpHeaders;
import org.springframework.web.servlet.HandlerInterceptor;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;

/**
 * The bearer token guard of {@code /api/v2/admin/**} (D-74). Without a configured token the admin API does not exist:
 * every request is a 404, as for an unknown path. With one, a request without {@code Authorization: Bearer <token>}
 * or with another token is a 401. The tokens are compared as SHA-256 digests with {@link MessageDigest#isEqual}, so
 * neither the time taken nor the length says anything about the token. Only the digest is kept, and neither token is
 * ever logged or put into an error.
 */
public class AdminTokenInterceptor implements HandlerInterceptor {

    static final int MIN_TOKEN_LENGTH = 32;
    private static final String BEARER = "Bearer ";

    /** {@code null} when the admin API is off. */
    private final byte[] tokenDigest;

    /**
     * @param token {@code nashi.admin.api-token}; blank turns the admin API off
     * @throws IllegalStateException when the token is shorter than {@value #MIN_TOKEN_LENGTH} characters (stops the
     *                               startup; the message names the key, not the value)
     */
    public AdminTokenInterceptor(String token) {
        if (token == null || token.isBlank()) {
            this.tokenDigest = null;
            return;
        }
        String trimmed = token.strip();
        if (trimmed.length() < MIN_TOKEN_LENGTH) {
            throw new IllegalStateException("nashi.admin.api-token must be at least " + MIN_TOKEN_LENGTH
                    + " characters (generate one with: openssl rand -hex 32), or empty to turn the admin API off");
        }
        this.tokenDigest = sha256(trimmed);
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        if (tokenDigest == null) {
            throw new NotFoundException("admin API");
        }
        String header = request.getHeader(HttpHeaders.AUTHORIZATION);
        if (header == null || !header.regionMatches(true, 0, BEARER, 0, BEARER.length())
                || !MessageDigest.isEqual(tokenDigest, sha256(header.substring(BEARER.length()).strip()))) {
            throw new UnauthorizedException();
        }
        return true;
    }

    private static byte[] sha256(String value) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is part of every JDK", e);
        }
    }
}
