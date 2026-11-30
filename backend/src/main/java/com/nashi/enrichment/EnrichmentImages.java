package com.nashi.enrichment;

import com.nashi.api.UnsupportedMediaException;
import com.nashi.artist.ImageAsset;
import com.nashi.config.NashiProperties;
import com.nashi.enrichment.EnrichmentInput.ImageInput;
import com.nashi.enrichment.EnrichmentResult.SkipReason;
import com.nashi.enrichment.EnrichmentResult.SkippedImage;
import com.nashi.media.FileStorage;
import com.nashi.media.ImageFormat;
import com.nashi.media.ImageProcessor;
import com.nashi.media.ProcessedImage;
import com.nashi.wiki.PoliteWikiHttp;
import com.nashi.wiki.Sleeper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.URISyntaxException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.LongSupplier;
import java.util.stream.Collectors;

/**
 * The photos of an enrichment (D-72). A photo the scraper asks to store ({@code store}) whose license is free
 * ({@link FreeLicense}) and whose URL is on {@code nashi.enrichment.store-image-hosts} is downloaded
 * ({@link ImageDownloader}: at most {@code nashi.enrichment.max-image-bytes}, 30 s), checked by its magic bytes and
 * stored like an uploaded photo ({@link ImageProcessor}: at most 1600 px, a 400 px square thumbnail, no metadata)
 * under {@code artists/{artistId}/e-{16 hex of sha256(credit.sourceUrl)}.jpg} and {@code ...-thumb.jpg} (the pin's
 * avatar, {@code ...-thumb_a96.jpg}, is added later by {@code AvatarBackfillJob} and goes with the photo). The key
 * follows the photo's source page, so the next export of the same photo finds the stored copy in the previous
 * enrichment and is not downloaded again. Every other photo is a link to its original; one that was asked to be
 * stored but could not be is reported in {@code skippedImages}, and dropped when the download itself failed.
 * <p>
 * Downloads run one after another, with the Wikimedia pause between them ({@code nashi.wiki.request-gap}, D-52)
 * and busy answers retried after their {@code Retry-After}. Nothing here deletes a photo the enrichment still shows:
 * {@link #prepare} only names the keys the new enrichment no longer uses, and {@link EnrichmentService} deletes them
 * once the new enrichment is written.
 */
@Component
public class EnrichmentImages {

    private static final Logger log = LoggerFactory.getLogger(EnrichmentImages.class);
    private static final String JPEG = "image/jpeg";

    private final ImageProcessor processor;
    private final FileStorage storage;
    private final Set<String> hosts;
    private final ImageDownloader downloader;

    @Autowired
    public EnrichmentImages(ImageProcessor processor, FileStorage storage, NashiProperties props,
                            @Value("${nashi.http.user-agent:" + PoliteWikiHttp.DEFAULT_USER_AGENT + "}")
                            String userAgent,
                            @Value("${nashi.wiki.request-gap:1s}") Duration requestGap) {
        this(processor, storage, props, userAgent, requestGap, Sleeper.REAL, System::nanoTime);
    }

    EnrichmentImages(ImageProcessor processor, FileStorage storage, NashiProperties props, String userAgent,
                     Duration requestGap, Sleeper sleeper, LongSupplier nanoTime) {
        this.processor = processor;
        this.storage = storage;
        this.hosts = props.enrichment().storeImageHosts().stream()
                .map(h -> h.strip().toLowerCase(Locale.ROOT))
                .filter(h -> !h.isEmpty())
                .collect(Collectors.toUnmodifiableSet());
        this.downloader = new ImageDownloader(userAgent, this::allowed, props.enrichment().maxImageBytes(),
                ImageDownloader.TIMEOUT, requestGap, sleeper, nanoTime);
    }

    /**
     * The photos of a new enrichment.
     *
     * @param assets     what the enrichment stores, in the order of the input, without the dropped photos
     * @param stored     photos kept in our storage (downloaded now or reused)
     * @param linked     photos shown from their original
     * @param skipped    photos asked to be stored that were not, and why
     * @param orphanKeys keys of {@code previous} the new photos no longer use; delete them once the new enrichment
     *                   is written
     */
    public record Prepared(List<ImageAsset> assets, int stored, int linked, List<SkippedImage> skipped,
                           List<String> orphanKeys) {
    }

    /**
     * Downloads and stores what is to be stored and turns the rest into links. A failure of the storage or of the
     * image processing (busy) is thrown, after the keys stored so far in this call are deleted again.
     *
     * @param inputs   the photos of the new enrichment, checked by {@link EnrichmentValidator}
     * @param previous the photos of the enrichment it replaces (empty when there is none)
     */
    public Prepared prepare(String artistId, List<ImageInput> inputs, List<ImageAsset> previous) {
        Map<String, ImageAsset> storedByKey = new HashMap<>();
        for (ImageAsset a : previous) {
            if (a.key() != null) {
                storedByKey.put(a.key(), a);
            }
        }
        List<ImageAsset> assets = new ArrayList<>();
        List<SkippedImage> skipped = new ArrayList<>();
        List<String> created = new ArrayList<>();
        int stored = 0;
        int linked = 0;
        try {
            for (int i = 0; i < inputs.size(); i++) {
                ImageInput in = inputs.get(i);
                if (!in.store()) {
                    assets.add(linked(in));
                    linked++;
                    continue;
                }
                SkipReason refused = !FreeLicense.isFree(in.credit().license()) ? SkipReason.NOT_FREE_LICENSE
                        : !allowed(in.url()) ? SkipReason.HOST_NOT_ALLOWED
                        : null;
                if (refused != null) {
                    assets.add(linked(in));
                    linked++;
                    skipped.add(new SkippedImage(in.url(), refused));
                    continue;
                }
                String key = key(artistId, in.credit().sourceUrl());
                ImageAsset known = storedByKey.get(key);
                if (known != null && known.credit() != null
                        && Objects.equals(known.credit().sourceUrl(), in.credit().sourceUrl())) {
                    // the same source page: the stored copy and its avatar, with the caption and credit of this
                    // export
                    assets.add(new ImageAsset(known.key(), null, known.thumbKey(), null, in.alt(), in.credit(),
                            known.avatarKey()));
                    stored++;
                    continue;
                }
                try {
                    // a key `previous` uses (another photo under the same hash prefix) is never rolled back
                    List<String> rollback = storedByKey.containsKey(key) ? new ArrayList<>() : created;
                    ImageAsset asset = store(in, key, "images[" + i + "]", rollback);
                    storedByKey.put(key, asset);
                    assets.add(asset);
                    stored++;
                } catch (Skipped e) {
                    log.info("Artist {}: photo {} not stored ({}: {})", artistId, in.url(), e.reason,
                            e.getMessage());
                    skipped.add(new SkippedImage(in.url(), e.reason));
                }
            }
        } catch (RuntimeException e) {
            delete(created);
            throw e;
        }
        return new Prepared(List.copyOf(assets), stored, linked, List.copyOf(skipped),
                unreferenced(artistId, previous, assets));
    }

    /** Downloads, checks and stores one photo under {@code key} and its thumbnail; adds the keys to {@code created}. */
    private ImageAsset store(ImageInput in, String key, String field, List<String> created) throws Skipped {
        byte[] bytes;
        try {
            bytes = downloader.download(new URI(in.url()));
        } catch (ImageDownloader.Failed e) {
            throw new Skipped(e.reason(), e.getMessage());
        } catch (URISyntaxException e) {
            throw new Skipped(SkipReason.DOWNLOAD_FAILED, "invalid URL");
        }
        if (ImageFormat.sniff(bytes).isEmpty()) {
            throw new Skipped(SkipReason.NOT_AN_IMAGE, "not JPEG, PNG or WebP");
        }
        ProcessedImage image;
        try {
            image = processor.process(bytes, field);
        } catch (UnsupportedMediaException e) {
            throw new Skipped(SkipReason.NOT_AN_IMAGE, "cannot be decoded");
        }
        String thumbKey = thumbKey(key);
        created.add(key);
        storage.put(key, image.full(), JPEG);
        created.add(thumbKey);
        storage.put(thumbKey, image.thumb(), JPEG);
        return new ImageAsset(key, null, thumbKey, null, in.alt(), in.credit());
    }

    /** Deletes stored photos; a key that cannot be deleted is logged and left behind. */
    void delete(Collection<String> keys) {
        for (String key : keys) {
            try {
                storage.delete(key);
            } catch (RuntimeException e) {
                log.warn("Could not delete enrichment photo {}: {}", key, e.getMessage());
            }
        }
    }

    /**
     * The keys of stored photos among {@code images} that {@code kept} does not use. Only keys this class makes for
     * the artist ({@code artists/{artistId}/e-...}) are named, so nothing else of the artist can be deleted by them.
     */
    static List<String> unreferenced(String artistId, List<ImageAsset> images, List<ImageAsset> kept) {
        Set<String> used = keysOf(kept);
        String prefix = folder(artistId) + "e-";
        return keysOf(images).stream().filter(k -> !used.contains(k) && k.startsWith(prefix)).toList();
    }

    private static Set<String> keysOf(List<ImageAsset> images) {
        Set<String> keys = new LinkedHashSet<>();
        for (ImageAsset i : images) {
            if (i.key() != null) {
                keys.add(i.key());
            }
            if (i.thumbKey() != null) {
                keys.add(i.thumbKey());
            }
            if (i.avatarKey() != null) {
                keys.add(i.avatarKey());
            }
        }
        return keys;
    }

    /** {@code artists/{artistId}/e-{first 16 hex of sha256(sourceUrl)}.jpg} */
    private static String key(String artistId, String sourceUrl) {
        return folder(artistId) + "e-" + sha256Hex(sourceUrl).substring(0, 16) + ".jpg";
    }

    private static String thumbKey(String key) {
        return key.substring(0, key.length() - ".jpg".length()) + "-thumb.jpg";
    }

    private static String folder(String artistId) {
        return "artists/" + artistId + "/";
    }

    private static String sha256Hex(String s) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is part of every JDK", e);
        }
    }

    private boolean allowed(String url) {
        try {
            return allowed(new URI(url));
        } catch (URISyntaxException e) {
            return false;
        }
    }

    /**
     * {@code http(s)} on one of {@code nashi.enrichment.store-image-hosts}, compared exactly (no subdomains). The
     * admin API accepts only {@code https} photo URLs; {@code http} is for the local server of the tests.
     */
    private boolean allowed(URI uri) {
        String scheme = uri.getScheme();
        String host = uri.getHost();
        return ("https".equalsIgnoreCase(scheme) || "http".equalsIgnoreCase(scheme))
                && host != null && hosts.contains(host.toLowerCase(Locale.ROOT));
    }

    /** A photo shown from its original: no keys; the thumbnail falls back to the photo itself. */
    private static ImageAsset linked(ImageInput i) {
        return new ImageAsset(null, i.url(), null, i.thumbUrl() != null ? i.thumbUrl() : i.url(), i.alt(), i.credit());
    }

    /** A photo given up on, with the reason reported to the scraper. */
    private static final class Skipped extends Exception {

        private final SkipReason reason;

        Skipped(SkipReason reason, String message) {
            super(message, null, false, false);
            this.reason = reason;
        }
    }
}
