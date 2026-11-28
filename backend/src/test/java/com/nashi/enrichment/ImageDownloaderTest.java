package com.nashi.enrichment;

import com.nashi.enrichment.EnrichmentResult.SkipReason;
import com.nashi.wiki.Sleeper;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URI;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

import static org.assertj.core.api.Assertions.assertThat;

class ImageDownloaderTest {

    private static final String UA = "NashiBot/2.0 (+https://nashi.example/about)";
    private static final int LIMIT = 1000;
    private static final Duration GAP = Duration.ofSeconds(1);

    private HttpServer server;
    private ExecutorService serverThreads;
    private final CountDownLatch release = new CountDownLatch(1);
    private final Map<String, AtomicInteger> hits = new ConcurrentHashMap<>();
    private final List<String> userAgents = new CopyOnWriteArrayList<>();
    private final AtomicLong bytesSent = new AtomicLong();
    private final CountDownLatch largeDone = new CountDownLatch(1);
    /** What the downloader slept for; the clock only moves when it sleeps, so the gap arithmetic is exact. */
    private final List<Long> sleeps = new ArrayList<>();
    private final AtomicLong nanos = new AtomicLong(1_000_000_000L);
    private final Sleeper sleeper = millis -> {
        sleeps.add(millis);
        nanos.addAndGet(millis * 1_000_000L);
    };

    @BeforeEach
    void setUp() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        serverThreads = Executors.newCachedThreadPool();
        server.setExecutor(serverThreads);
        server.start();
    }

    @AfterEach
    void tearDown() {
        release.countDown();
        server.stop(0);
        serverThreads.shutdownNow();
    }

    /**
     * Only {@code 127.0.0.1} is allowed; {@code localhost} reaches the same server under a name that is not. A gap of
     * one second between requests, waited for on the fake clock.
     */
    private ImageDownloader downloader(Duration timeout) {
        return new ImageDownloader(UA, uri -> "127.0.0.1".equals(uri.getHost()), LIMIT, timeout, GAP, sleeper,
                nanos::get);
    }

    private ImageDownloader downloader() {
        return downloader(Duration.ofSeconds(10));
    }

    private URI uri(String host, String path) {
        return URI.create("http://" + host + ":" + server.getAddress().getPort() + path);
    }

    private URI uri(String path) {
        return uri("127.0.0.1", path);
    }

    private int hits(String path) {
        AtomicInteger n = hits.get(path);
        return n == null ? 0 : n.get();
    }

    private void count(HttpExchange exchange) {
        hits.computeIfAbsent(exchange.getRequestURI().getPath(), p -> new AtomicInteger()).incrementAndGet();
        userAgents.add(exchange.getRequestHeaders().getFirst("User-Agent"));
    }

    private void serve(String path, int status, byte[] body) {
        server.createContext(path, exchange -> {
            count(exchange);
            exchange.sendResponseHeaders(status, body.length == 0 ? -1 : body.length);
            try (OutputStream out = exchange.getResponseBody()) {
                out.write(body);
            }
        });
    }

    /** Answers {@code statuses} in turn (the last one repeats), with {@code Retry-After} where one is given. */
    private void serveInTurn(String path, int[] statuses, String[] retryAfter, byte[] body) {
        AtomicInteger n = new AtomicInteger();
        server.createContext(path, exchange -> {
            count(exchange);
            int i = Math.min(n.getAndIncrement(), statuses.length - 1);
            if (retryAfter[i] != null) {
                exchange.getResponseHeaders().add("Retry-After", retryAfter[i]);
            }
            byte[] answer = statuses[i] == 200 ? body : "busy".getBytes();
            exchange.sendResponseHeaders(statuses[i], answer.length);
            try (OutputStream out = exchange.getResponseBody()) {
                out.write(answer);
            }
        });
    }

    private void redirect(String path, String location) {
        server.createContext(path, exchange -> {
            count(exchange);
            exchange.getResponseHeaders().add("Location", location);
            exchange.sendResponseHeaders(302, -1);
            exchange.close();
        });
    }

    /** {@code total} bytes, chunked or with the length declared; counts what actually went out. */
    private void serveLarge(String path, long total, boolean declareLength) {
        server.createContext(path, exchange -> {
            count(exchange);
            exchange.sendResponseHeaders(200, declareLength ? total : 0);
            byte[] chunk = new byte[100];
            try (OutputStream out = exchange.getResponseBody()) {
                for (long sent = 0; sent < total; sent += chunk.length) {
                    out.write(chunk);
                    out.flush();
                    bytesSent.addAndGet(chunk.length);
                }
            } catch (IOException e) {
                // the client hung up
            } finally {
                largeDone.countDown();
            }
        });
    }

    private static SkipReason reasonOf(ThrowingDownload download) {
        try {
            download.run();
        } catch (ImageDownloader.Failed e) {
            return e.reason();
        }
        throw new AssertionError("the download did not fail");
    }

    private interface ThrowingDownload {
        void run() throws ImageDownloader.Failed;
    }

    @Test
    void returnsTheBodyAndSendsTheProjectUserAgent() throws Exception {
        serve("/a.jpg", 200, new byte[] {1, 2, 3});

        assertThat(downloader().download(uri("/a.jpg"))).containsExactly(1, 2, 3);
        assertThat(userAgents).containsExactly(UA);
    }

    @Test
    void aBodyUpToTheLimitIsAccepted() throws Exception {
        serveLarge("/exact.jpg", LIMIT, false);

        assertThat(downloader().download(uri("/exact.jpg"))).hasSize(LIMIT);
    }

    @Test
    void aBodyOverTheLimitWithoutContentLengthIsAbortedWhileStreaming() throws Exception {
        serveLarge("/chunked.jpg", 50L * 1024 * 1024, false);

        assertThat(reasonOf(() -> downloader().download(uri("/chunked.jpg")))).isEqualTo(SkipReason.TOO_LARGE);
        // the client hung up: the server could not send the 50 MB (a client reading on would take them all)
        assertThat(largeDone.await(10, TimeUnit.SECONDS)).isTrue();
        assertThat(bytesSent.get()).isLessThan(25L * 1024 * 1024);
    }

    @Test
    void aDeclaredLengthOverTheLimitIsRefusedBeforeTheBody() {
        serveLarge("/declared.jpg", LIMIT + 1, true);

        assertThat(reasonOf(() -> downloader().download(uri("/declared.jpg")))).isEqualTo(SkipReason.TOO_LARGE);
    }

    @Test
    void anErrorStatusFailsWithoutARetry() {
        serve("/missing.jpg", 404, "Not Found".getBytes());
        serve("/broken.jpg", 500, new byte[0]);

        assertThat(reasonOf(() -> downloader().download(uri("/missing.jpg")))).isEqualTo(SkipReason.DOWNLOAD_FAILED);
        assertThat(reasonOf(() -> downloader().download(uri("/broken.jpg")))).isEqualTo(SkipReason.DOWNLOAD_FAILED);
        assertThat(hits("/missing.jpg")).isEqualTo(1);
        assertThat(hits("/broken.jpg")).isEqualTo(1);
    }

    // -- politeness (D-52) --------------------------------------------------------------------------------------

    @Test
    void consecutiveDownloadsKeepAGapOfOneSecond() throws Exception {
        serve("/a.jpg", 200, new byte[] {1});
        serve("/b.jpg", 200, new byte[] {2});
        ImageDownloader downloader = downloader();

        downloader.download(uri("/a.jpg"));
        downloader.download(uri("/b.jpg"));
        assertThat(sleeps).containsExactly(1000L);

        // time that has passed since the last request counts towards the gap
        nanos.addAndGet(400_000_000L);
        downloader.download(uri("/a.jpg"));
        assertThat(sleeps).containsExactly(1000L, 600L);
        nanos.addAndGet(5_000_000_000L);
        downloader.download(uri("/b.jpg"));
        assertThat(sleeps).containsExactly(1000L, 600L);
    }

    @Test
    void aBusyAnswerIsRetriedAfterItsRetryAfter() throws Exception {
        serveInTurn("/busy.jpg", new int[] {429, 200}, new String[] {"3", null}, new byte[] {9});

        assertThat(downloader().download(uri("/busy.jpg"))).containsExactly(9);
        assertThat(hits("/busy.jpg")).isEqualTo(2);
        // three seconds as asked; the one-second gap has passed with them
        assertThat(sleeps).containsExactly(3000L);
    }

    @Test
    void aRetryAfterShorterThanTheGapStillKeepsTheGap() throws Exception {
        serveInTurn("/busy.jpg", new int[] {503, 200}, new String[] {"0", null}, new byte[] {9});

        assertThat(downloader().download(uri("/busy.jpg"))).containsExactly(9);
        assertThat(sleeps).containsExactly(1000L);
    }

    @Test
    void aBusyAnswerWithoutRetryAfterIsRetriedAfterABackoff() throws Exception {
        serveInTurn("/busy.jpg", new int[] {503, 503, 200}, new String[] {null, null, null}, new byte[] {9});

        assertThat(downloader().download(uri("/busy.jpg"))).containsExactly(9);
        assertThat(hits("/busy.jpg")).isEqualTo(3);
        assertThat(sleeps).containsExactly(1000L, 2000L);
    }

    @Test
    void aPhotoStillBusyAfterTwoRetriesFails() {
        serveInTurn("/busy.jpg", new int[] {429}, new String[] {"1"}, new byte[0]);

        assertThat(reasonOf(() -> downloader().download(uri("/busy.jpg")))).isEqualTo(SkipReason.DOWNLOAD_FAILED);
        assertThat(hits("/busy.jpg")).isEqualTo(1 + ImageDownloader.MAX_RETRIES);
    }

    @Test
    void aRetryAfterOverTenSecondsIsNotWaitedForNorAskedEarlier() {
        serveInTurn("/busy.jpg", new int[] {429, 200}, new String[] {"11", null}, new byte[] {9});

        assertThat(reasonOf(() -> downloader().download(uri("/busy.jpg")))).isEqualTo(SkipReason.DOWNLOAD_FAILED);
        assertThat(hits("/busy.jpg")).isEqualTo(1);
        assertThat(sleeps).isEmpty();
    }

    @Test
    void aRetryAfterPastTheDeadlineIsNotWaitedFor() {
        serveInTurn("/busy.jpg", new int[] {429, 200}, new String[] {"6", null}, new byte[] {9});

        assertThat(reasonOf(() -> downloader(Duration.ofSeconds(5)).download(uri("/busy.jpg"))))
                .isEqualTo(SkipReason.DOWNLOAD_FAILED);
        assertThat(hits("/busy.jpg")).isEqualTo(1);
        assertThat(sleeps).isEmpty();
    }

    @Test
    void aRedirectOnAnAllowedHostIsFollowed() throws Exception {
        redirect("/moved.jpg", "/a.jpg");
        serve("/a.jpg", 200, new byte[] {7});

        assertThat(downloader().download(uri("/moved.jpg"))).containsExactly(7);
        assertThat(userAgents).containsExactly(UA, UA);
    }

    @Test
    void aRedirectOffTheAllowedHostsIsNotFollowed() {
        redirect("/away.jpg", uri("localhost", "/b.jpg").toString());
        serve("/b.jpg", 200, new byte[] {7});

        assertThat(reasonOf(() -> downloader().download(uri("/away.jpg")))).isEqualTo(SkipReason.DOWNLOAD_FAILED);
        assertThat(hits("/b.jpg")).isZero();
    }

    @Test
    void aRedirectToAnotherSchemeIsNotFollowed() {
        redirect("/upgrade.jpg", "https://127.0.0.1:" + server.getAddress().getPort() + "/a.jpg");

        assertThat(reasonOf(() -> downloader().download(uri("/upgrade.jpg")))).isEqualTo(SkipReason.DOWNLOAD_FAILED);
        assertThat(hits("/upgrade.jpg")).isEqualTo(1);
    }

    @Test
    void endlessRedirectsStop() {
        redirect("/loop.jpg", "/loop.jpg");

        assertThat(reasonOf(() -> downloader().download(uri("/loop.jpg")))).isEqualTo(SkipReason.DOWNLOAD_FAILED);
        assertThat(hits("/loop.jpg")).isEqualTo(ImageDownloader.MAX_REDIRECTS + 1);
    }

    @Test
    void aUrlOffTheAllowedHostsIsNeverRequested() {
        serve("/a.jpg", 200, new byte[] {1});

        assertThat(reasonOf(() -> downloader().download(uri("localhost", "/a.jpg"))))
                .isEqualTo(SkipReason.DOWNLOAD_FAILED);
        assertThat(hits).isEmpty();
    }

    @Test
    void aBodyThatStallsFailsAtTheTimeout() {
        server.createContext("/slow.jpg", exchange -> {
            count(exchange);
            exchange.sendResponseHeaders(200, 0);
            try (OutputStream out = exchange.getResponseBody()) {
                out.write(new byte[] {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF});
                out.flush();
                release.await(30, TimeUnit.SECONDS);
            } catch (IOException | InterruptedException e) {
                // released or hung up
            }
        });
        long start = System.nanoTime();

        assertThat(reasonOf(() -> downloader(Duration.ofMillis(500)).download(uri("/slow.jpg"))))
                .isEqualTo(SkipReason.DOWNLOAD_FAILED);
        assertThat(Duration.ofNanos(System.nanoTime() - start)).isLessThan(Duration.ofSeconds(5));
    }

    @Test
    void headersThatNeverComeFailAtTheTimeout() {
        server.createContext("/silent.jpg", exchange -> {
            count(exchange);
            try {
                release.await(30, TimeUnit.SECONDS);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            exchange.close();
        });
        long start = System.nanoTime();

        assertThat(reasonOf(() -> downloader(Duration.ofMillis(500)).download(uri("/silent.jpg"))))
                .isEqualTo(SkipReason.DOWNLOAD_FAILED);
        assertThat(Duration.ofNanos(System.nanoTime() - start)).isLessThan(Duration.ofSeconds(5));
    }

    @Test
    void productionLimits() {
        assertThat(ImageDownloader.TIMEOUT).isEqualTo(Duration.ofSeconds(30));
        assertThat(ImageDownloader.MAX_RETRIES).isEqualTo(2);
        assertThat(ImageDownloader.MAX_RETRY_WAIT).isEqualTo(Duration.ofSeconds(10));
    }
}
