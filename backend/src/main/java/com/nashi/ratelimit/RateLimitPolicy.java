package com.nashi.ratelimit;

import java.time.Duration;

/**
 * How many requests one client may make per window. {@code UPLOADS} counts files sent to {@code POST /uploads}
 * (12 works, a portrait, 4 photos and retries, D-167); {@code UPLOAD_MB} counts their megabytes per day, one token per
 * started megabyte.
 */
public enum RateLimitPolicy {
    LIKES(20, Duration.ofSeconds(10)),
    SUBMISSIONS(5, Duration.ofHours(1)),
    UPLOADS(40, Duration.ofHours(1)),
    UPLOAD_MB(300, Duration.ofDays(1));

    private final int capacity;
    private final Duration window;

    RateLimitPolicy(int capacity, Duration window) {
        this.capacity = capacity;
        this.window = window;
    }

    public int capacity() {
        return capacity;
    }

    public Duration window() {
        return window;
    }
}
