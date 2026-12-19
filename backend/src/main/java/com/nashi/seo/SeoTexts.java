package com.nashi.seo;

import java.io.IOException;
import java.io.InputStream;
import java.util.Map;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * Titles, descriptions and image alt texts of the static pages, read from {@code seo/pages.uk.json} (copied from
 * {@code contracts/seo} by the Gradle build; the web test reads the same file). Fails on startup if the file is
 * missing or broken.
 */
@Component
public class SeoTexts {

    static final String RESOURCE = "seo/pages.uk.json";

    private record Page(String title, String description) {}

    private record Raw(Map<String, Page> pages, Map<String, String> imageAlt) {}

    private final Map<String, Page> pages;
    private final Map<String, String> imageAlt;

    public SeoTexts() {
        Raw raw;
        try (InputStream in = new ClassPathResource(RESOURCE).getInputStream()) {
            raw = JsonMapper.builder().build().readValue(in, Raw.class);
        } catch (IOException | RuntimeException e) {
            throw new IllegalStateException("Cannot read " + RESOURCE, e);
        }
        if (raw.pages() == null || raw.imageAlt() == null) {
            throw new IllegalStateException("Malformed " + RESOURCE + ": expected pages and imageAlt");
        }
        pages = Map.copyOf(raw.pages());
        imageAlt = Map.copyOf(raw.imageAlt());
    }

    public String title(String page) {
        return text(page, page(page).title(), "title");
    }

    public String description(String page) {
        return text(page, page(page).description(), "description");
    }

    public String imageAlt(String image) {
        String alt = imageAlt.get(image);
        if (alt == null) {
            throw new IllegalArgumentException("Unknown image: " + image);
        }
        return alt;
    }

    private static String text(String key, String value, String what) {
        if (value == null) {
            throw new IllegalArgumentException("Page " + key + " has no " + what);
        }
        return value;
    }

    private Page page(String key) {
        Page p = pages.get(key);
        if (p == null) {
            throw new IllegalArgumentException("Unknown page: " + key);
        }
        return p;
    }
}
