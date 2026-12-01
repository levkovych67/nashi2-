package com.nashi.enrichment;

import com.nashi.api.FieldViolation;
import com.nashi.artist.ImageCredit;
import com.nashi.artist.Video;
import com.nashi.artist.Work;
import com.nashi.enrichment.EnrichmentInput.BiographyInput;
import com.nashi.enrichment.EnrichmentInput.ImageInput;
import com.nashi.enrichment.EnrichmentInput.LinkInput;
import com.nashi.musician.MusicianMapper;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.function.BiConsumer;
import java.util.regex.Pattern;

/**
 * Every rule of {@code EnrichmentInput} (D-75, contract): at most {@value #MAX_ITEMS} items of each kind (works:
 * {@value #MAX_WORKS}, D-151), biography
 * limits, absolute {@code http(s)} URLs ({@code https} for photos), YouTube ids and music embed ids, and every
 * required field and list element present. Field paths are the contract's ({@code images[2].credit.sourceUrl}).
 * Nothing invalid reaches the database, so {@code MusicianMapper} never meets a null element or URL.
 */
@Component
public class EnrichmentValidator {

    static final int MAX_ITEMS = MusicianMapper.MAX_ITEMS;
    static final int MAX_WORKS = MusicianMapper.MAX_WORKS;
    static final int MAX_PARAGRAPHS = 30;
    static final int MAX_PARAGRAPH = 2000;
    static final int MAX_BIOGRAPHY = 20_000;
    static final int MAX_ALT = 200;
    static final int MAX_AI_MODEL = 100;
    static final int MAX_URL = 2048;
    private static final Pattern CONTENT_HASH = Pattern.compile("^[0-9a-f]{64}$");
    private static final Pattern YOUTUBE_ID = Pattern.compile("^[A-Za-z0-9_-]{11}$");

    private static final String REQUIRED = "Обов'язкове поле";
    private static final String EMPTY_ITEM = "Порожній елемент";
    private static final String URL = "Потрібне повне посилання http(s) до " + MAX_URL + " символів";
    private static final String HTTPS_URL = "Потрібне повне посилання https до " + MAX_URL + " символів";

    public List<FieldViolation> validate(EnrichmentInput in) {
        Errors e = new Errors();
        if (in.contentHash() == null || !CONTENT_HASH.matcher(in.contentHash()).matches()) {
            e.add("contentHash", "Потрібен SHA-256: 64 символи 0-9a-f");
        }
        if (in.aiModel() != null && length(in.aiModel()) > MAX_AI_MODEL) {
            e.add("aiModel", "Не більше " + MAX_AI_MODEL + " символів");
        }
        if (in.biography() != null) {
            biography(in.biography(), e);
        }
        list(in.images(), "images", MAX_ITEMS, e, (i, p) -> image(i, p, e));
        list(in.works(), "works", MAX_WORKS, e, (w, p) -> work(w, p, e));
        list(in.videos(), "videos", MAX_ITEMS, e, (v, p) -> video(v, p, e));
        list(in.music(), "music", MAX_ITEMS, e, (m, p) -> music(m, p, e));
        list(in.projects(), "projects", MAX_ITEMS, e, (pr, p) -> project(pr, p, e));
        list(in.products(), "products", MAX_ITEMS, e, (pr, p) -> product(pr, p, e));
        list(in.links(), "links", MAX_ITEMS, e, (l, p) -> link(l, p, e));
        return e.list;
    }

    private static void biography(BiographyInput b, Errors e) {
        List<String> paragraphs = b.paragraphs();
        if (paragraphs != null && paragraphs.isEmpty()) {
            e.add("biography.paragraphs", "Потрібен щонайменше один абзац");
        }
        list(paragraphs, "biography.paragraphs", MAX_PARAGRAPHS, e, (text, path) -> {
            if (text.isBlank()) {
                e.add(path, "Порожній абзац");
            } else if (length(text) > MAX_PARAGRAPH) {
                e.add(path, "Не більше " + MAX_PARAGRAPH + " символів");
            }
        });
        long total = paragraphs == null ? 0
                : paragraphs.stream().filter(Objects::nonNull).mapToLong(EnrichmentValidator::length).sum();
        if (total > MAX_BIOGRAPHY) {
            e.add("biography.paragraphs", "Разом не більше " + MAX_BIOGRAPHY + " символів");
        }
        list(b.sources(), "biography.sources", MAX_ITEMS, e, (s, path) -> {
            notBlank(s.title(), path + ".title", e);
            url(s.url(), path + ".url", false, e);
        });
    }

    private static void image(ImageInput i, String path, Errors e) {
        url(i.url(), path + ".url", true, e);
        if (i.thumbUrl() != null) {
            url(i.thumbUrl(), path + ".thumbUrl", true, e);
        }
        if (i.alt() == null) {
            e.add(path + ".alt", REQUIRED);
        } else if (length(i.alt()) > MAX_ALT) {
            e.add(path + ".alt", "Не більше " + MAX_ALT + " символів");
        }
        ImageCredit credit = i.credit();
        if (credit == null) {
            e.add(path + ".credit", REQUIRED);
            return;
        }
        url(credit.sourceUrl(), path + ".credit.sourceUrl", false, e);
        if (credit.licenseUrl() != null) {
            url(credit.licenseUrl(), path + ".credit.licenseUrl", false, e);
        }
    }

    private static void work(Work w, String path, Errors e) {
        notBlank(w.title(), path + ".title", e);
        required(w.type(), path + ".type", e);
        optionalUrl(w.url(), path + ".url", e);
        if (w.image() != null) {
            // a picture of the work by link (D-140), never stored: https only, with its credit
            String image = path + ".image";
            url(w.image().url(), image + ".url", true, e);
            if (w.image().thumbUrl() != null) {
                url(w.image().thumbUrl(), image + ".thumbUrl", true, e);
            }
            ImageCredit credit = w.image().credit();
            if (credit == null) {
                e.add(image + ".credit", REQUIRED);
            } else {
                url(credit.sourceUrl(), image + ".credit.sourceUrl", false, e);
                if (credit.licenseUrl() != null) {
                    url(credit.licenseUrl(), image + ".credit.licenseUrl", false, e);
                }
            }
        }
    }

    private static void video(Video v, String path, Errors e) {
        if (v.youtubeId() == null || !YOUTUBE_ID.matcher(v.youtubeId()).matches()) {
            e.add(path + ".youtubeId", "Потрібен ідентифікатор відео YouTube з 11 символів");
        }
        notBlank(v.title(), path + ".title", e);
    }

    private static void music(MusicEmbed m, String path, Errors e) {
        required(m.provider(), path + ".provider", e);
        required(m.kind(), path + ".kind", e);
        if (m.provider() != null && m.kind() != null
                && !MusicEmbedIds.isValid(m.provider(), m.kind(), m.externalId())) {
            e.add(path + ".externalId", "Ідентифікатор не підходить для цього сервісу й виду");
        }
        url(m.url(), path + ".url", false, e);
    }

    private static void project(Project p, String path, Errors e) {
        notBlank(p.name(), path + ".name", e);
        optionalUrl(p.url(), path + ".url", e);
    }

    private static void product(Product p, String path, Errors e) {
        notBlank(p.title(), path + ".title", e);
        required(p.kind(), path + ".kind", e);
        optionalUrl(p.url(), path + ".url", e);
    }

    private static void link(LinkInput l, String path, Errors e) {
        required(l.platform(), path + ".platform", e);
        url(l.url(), path + ".url", false, e);
    }

    /** A required list: absent, over {@code max} or with a null element is an error; each element is checked. */
    private static <T> void list(List<T> items, String path, int max, Errors e, BiConsumer<T, String> check) {
        if (items == null) {
            e.add(path, REQUIRED);
            return;
        }
        if (items.size() > max) {
            e.add(path, "Не більше " + max + " елементів");
        }
        for (int i = 0; i < items.size(); i++) {
            String itemPath = path + "[" + i + "]";
            T item = items.get(i);
            if (item == null) {
                e.add(itemPath, EMPTY_ITEM);
            } else {
                check.accept(item, itemPath);
            }
        }
    }

    private static void required(Object value, String path, Errors e) {
        if (value == null) {
            e.add(path, REQUIRED);
        }
    }

    private static void notBlank(String value, String path, Errors e) {
        if (value == null || value.isBlank()) {
            e.add(path, REQUIRED);
        }
    }

    private static void optionalUrl(String value, String path, Errors e) {
        if (value != null) {
            url(value, path, false, e);
        }
    }

    private static void url(String value, String path, boolean httpsOnly, Errors e) {
        if (value == null) {
            e.add(path, REQUIRED);
        } else if (!isUrl(value, httpsOnly)) {
            e.add(path, httpsOnly ? HTTPS_URL : URL);
        }
    }

    /** An absolute {@code http(s)} URL with a host, at most {@value #MAX_URL} characters. */
    static boolean isUrl(String value, boolean httpsOnly) {
        if (value.length() > MAX_URL) {
            return false;
        }
        try {
            URI uri = new URI(value);
            String scheme = uri.getScheme();
            boolean schemeOk = "https".equalsIgnoreCase(scheme) || (!httpsOnly && "http".equalsIgnoreCase(scheme));
            return schemeOk && uri.getHost() != null && !uri.getHost().isEmpty();
        } catch (URISyntaxException ex) {
            return false;
        }
    }

    /** Length in characters (code points), as JSON Schema's {@code maxLength} counts. */
    private static long length(String s) {
        return s.codePointCount(0, s.length());
    }

    private static final class Errors {
        final List<FieldViolation> list = new ArrayList<>();

        void add(String field, String message) {
            list.add(new FieldViolation(field, message));
        }
    }
}
