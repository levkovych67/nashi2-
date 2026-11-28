package com.nashi.enrichment;

import com.nashi.enrichment.EnrichmentResult.SkipReason;

import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.ByteBuffer;
import java.time.Duration;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Flow;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Predicate;

/**
 * Downloads one enrichment photo for {@link EnrichmentImages}, defensively, since the URL comes from outside:
 * <ul>
 *   <li>only URLs {@code allowed} accepts are requested, the first one and every redirect (at most
 *       {@value #MAX_REDIRECTS}, on the scheme of the first URL), so a redirect never leads off the allowed hosts or
 *       from {@code https} to {@code http};</li>
 *   <li>at most {@code maxBytes}: a larger declared {@code Content-Length} is refused before the body, and a body
 *       without one is counted while it streams in and the connection dropped once it passes the limit;</li>
 *   <li>everything, redirects and body included, within one {@code timeout}: the JDK's request timeout covers only
 *       the wait for the headers, so the whole exchange runs against a deadline and is cancelled at it.</li>
 * </ul>
 * The project User-Agent identifies the requests (as {@code PoliteWikiHttp}'s). What the bytes are is not decided
 * here: the caller checks them by their magic bytes, never by {@code Content-Type}.
 */
final class ImageDownloader {

    static final Duration TIMEOUT = Duration.ofSeconds(30);
    static final int MAX_REDIRECTS = 3;
    private static final Set<Integer> REDIRECTS = Set.of(301, 302, 303, 307, 308);

    private final HttpClient client;
    private final String userAgent;
    private final Predicate<URI> allowed;
    private final long maxBytes;
    private final Duration timeout;

    ImageDownloader(String userAgent, Predicate<URI> allowed, long maxBytes, Duration timeout) {
        this.client = HttpClient.newBuilder()
                .followRedirects(HttpClient.Redirect.NEVER)
                .connectTimeout(timeout)
                .build();
        this.userAgent = Objects.requireNonNull(userAgent);
        this.allowed = Objects.requireNonNull(allowed);
        this.maxBytes = maxBytes;
        this.timeout = timeout;
    }

    /** Why a photo could not be downloaded: {@link SkipReason#TOO_LARGE} or {@link SkipReason#DOWNLOAD_FAILED}. */
    static final class Failed extends Exception {

        private final SkipReason reason;

        Failed(SkipReason reason, String message) {
            super(message);
            this.reason = reason;
        }

        SkipReason reason() {
            return reason;
        }
    }

    /** @return the body of the {@code 200} answer, at most {@code maxBytes} */
    byte[] download(URI uri) throws Failed {
        long deadline = System.nanoTime() + timeout.toNanos();
        URI current = uri;
        for (int redirects = 0; ; redirects++) {
            if (!allowed.test(current) || !uri.getScheme().equalsIgnoreCase(current.getScheme())) {
                throw new Failed(SkipReason.DOWNLOAD_FAILED, "not an allowed address: " + current);
            }
            HttpResponse<byte[]> response = send(current, deadline);
            int status = response.statusCode();
            if (status == 200) {
                return response.body();
            }
            if (!REDIRECTS.contains(status)) {
                throw new Failed(SkipReason.DOWNLOAD_FAILED, "HTTP " + status);
            }
            if (redirects == MAX_REDIRECTS) {
                throw new Failed(SkipReason.DOWNLOAD_FAILED, "more than " + MAX_REDIRECTS + " redirects");
            }
            current = location(current, response);
        }
    }

    private static URI location(URI from, HttpResponse<?> response) throws Failed {
        String location = response.headers().firstValue("Location")
                .orElseThrow(() -> new Failed(SkipReason.DOWNLOAD_FAILED, "a redirect without Location"));
        try {
            return from.resolve(location);
        } catch (IllegalArgumentException e) {
            throw new Failed(SkipReason.DOWNLOAD_FAILED, "a redirect to an invalid address");
        }
    }

    private HttpResponse<byte[]> send(URI uri, long deadline) throws Failed {
        long left = deadline - System.nanoTime();
        if (left <= 0) {
            throw new Failed(SkipReason.DOWNLOAD_FAILED, "no answer within " + timeout);
        }
        HttpRequest request = HttpRequest.newBuilder(uri)
                .timeout(Duration.ofNanos(left))
                .header("User-Agent", userAgent)
                .header("Accept", "image/jpeg, image/png, image/webp, image/*;q=0.8")
                .GET()
                .build();
        AtomicBoolean tooLarge = new AtomicBoolean();
        CompletableFuture<HttpResponse<byte[]>> exchange = client.sendAsync(request, info -> info.statusCode() == 200
                ? new CappedBody(maxBytes, info.headers().firstValueAsLong("Content-Length").orElse(-1), tooLarge)
                : CappedBody.skipped());
        try {
            return exchange.get(left, TimeUnit.NANOSECONDS);
        } catch (TimeoutException e) {
            exchange.cancel(true);
            throw new Failed(SkipReason.DOWNLOAD_FAILED, "no answer within " + timeout);
        } catch (InterruptedException e) {
            exchange.cancel(true);
            Thread.currentThread().interrupt();
            throw new Failed(SkipReason.DOWNLOAD_FAILED, "interrupted");
        } catch (ExecutionException e) {
            if (tooLarge.get()) {
                throw new Failed(SkipReason.TOO_LARGE, "over " + maxBytes + " bytes");
            }
            throw new Failed(SkipReason.DOWNLOAD_FAILED, String.valueOf(e.getCause()));
        }
    }

    /**
     * Collects the body up to {@code limit} bytes and drops the connection past it, or (for an answer whose body is
     * of no use: an error, a redirect) drops it at once.
     */
    private static final class CappedBody implements HttpResponse.BodySubscriber<byte[]> {

        private final long limit;
        private final long declared;
        private final AtomicBoolean tooLarge;
        private final boolean read;
        private final CompletableFuture<byte[]> body = new CompletableFuture<>();
        private final ByteArrayOutputStream bytes;
        private Flow.Subscription subscription;

        CappedBody(long limit, long declared, AtomicBoolean tooLarge) {
            this(limit, declared, tooLarge, true);
        }

        private CappedBody(long limit, long declared, AtomicBoolean tooLarge, boolean read) {
            this.limit = limit;
            this.declared = declared;
            this.tooLarge = tooLarge;
            this.read = read;
            this.bytes = new ByteArrayOutputStream(
                    (int) Math.min(declared >= 0 && declared <= limit ? declared : 64 * 1024, Integer.MAX_VALUE - 8));
        }

        static CappedBody skipped() {
            return new CappedBody(0, -1, new AtomicBoolean(), false);
        }

        @Override
        public CompletionStage<byte[]> getBody() {
            return body;
        }

        @Override
        public void onSubscribe(Flow.Subscription subscription) {
            this.subscription = subscription;
            if (!read) {
                subscription.cancel();
                body.complete(null);
            } else if (declared > limit) {
                overLimit();
            } else {
                subscription.request(Long.MAX_VALUE);
            }
        }

        @Override
        public void onNext(List<ByteBuffer> buffers) {
            if (body.isDone()) {
                return;
            }
            for (ByteBuffer buffer : buffers) {
                int n = buffer.remaining();
                if (bytes.size() + (long) n > limit) {
                    overLimit();
                    return;
                }
                byte[] chunk = new byte[n];
                buffer.get(chunk);
                bytes.write(chunk, 0, n);
            }
        }

        private void overLimit() {
            tooLarge.set(true);
            subscription.cancel();
            body.completeExceptionally(new IllegalStateException("body over " + limit + " bytes"));
        }

        @Override
        public void onError(Throwable error) {
            body.completeExceptionally(error);
        }

        @Override
        public void onComplete() {
            body.complete(bytes.toByteArray());
        }
    }
}
