package com.nashi.seo;

import com.nashi.api.NotFoundException;
import com.nashi.artist.MusicianKind;
import com.nashi.config.NashiProperties;
import com.nashi.musician.MusicianDetails;
import com.nashi.musician.MusicianQueryService;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;

/**
 * Maps a raw request URI ({@code $request_uri}) to the {@link SeoHead} of its page. Only a missing musician is "not
 * found"; any other failure propagates to the caller.
 */
@Service
public class SeoHeadService {

    private static final Pattern SLUG = Pattern.compile("^[a-z0-9-]{1,200}$");
    private static final String MUSICIAN_PREFIX = "/m/";
    private static final String SITE_NAME = "Наші";
    private static final String SCHEMA = "https://schema.org";
    private static final int IMAGE_WIDTH = 1200;
    private static final int IMAGE_HEIGHT = 630;

    private final SeoTexts texts;
    private final MusicianQueryService musicians;
    private final String siteBaseUrl;

    public SeoHeadService(SeoTexts texts, MusicianQueryService musicians, NashiProperties properties) {
        this.texts = texts;
        this.musicians = musicians;
        String base = properties.siteBaseUrl();
        this.siteBaseUrl = base.endsWith("/") ? base.substring(0, base.length() - 1) : base;
    }

    /** Never {@code null}; {@code title} and {@code description} are always set. */
    public SeoHead headFor(String requestUri) {
        String path = pathOf(requestUri);
        if (path == null) {
            return notFound();
        }
        return switch (path) {
            case "/" -> home();
            case "/about" -> about();
            case "/suggest" -> suggest();
            default -> path.startsWith(MUSICIAN_PREFIX) ? musician(path.substring(MUSICIAN_PREFIX.length())) : notFound();
        };
    }

    private SeoHead home() {
        Map<String, Object> webSite = new LinkedHashMap<>();
        webSite.put("@context", SCHEMA);
        webSite.put("@type", "WebSite");
        webSite.put("name", SITE_NAME);
        webSite.put("url", siteBaseUrl + "/");
        webSite.put("inLanguage", "uk");
        String url = siteBaseUrl + "/";
        return new SeoHead(texts.title("home"), texts.description("home"), url, false, url, ogImage("og-default"),
                IMAGE_WIDTH, IMAGE_HEIGHT, texts.imageAlt("og-default"), webSite);
    }

    private SeoHead about() {
        String url = siteBaseUrl + "/about";
        return new SeoHead(texts.title("about"), Descriptions.shorten(texts.description("about")), url, false, url,
                ogImage("og-about"), IMAGE_WIDTH, IMAGE_HEIGHT, texts.imageAlt("og-about"), null);
    }

    private SeoHead suggest() {
        return new SeoHead(texts.title("suggest"), texts.description("suggest"), null, true, siteBaseUrl + "/suggest",
                ogImage("og-suggest"), IMAGE_WIDTH, IMAGE_HEIGHT, texts.imageAlt("og-suggest"), null);
    }

    private SeoHead notFound() {
        return new SeoHead(texts.title("notFound"), texts.description("home"), null, true, null, ogImage("og-default"),
                IMAGE_WIDTH, IMAGE_HEIGHT, texts.imageAlt("og-default"), null);
    }

    private SeoHead musician(String slug) {
        if (!SLUG.matcher(slug).matches()) {
            return notFound();
        }
        MusicianDetails m;
        try {
            m = musicians.details(slug);
        } catch (NotFoundException e) {
            return notFound();
        }
        String url = siteBaseUrl + MUSICIAN_PREFIX + m.slug();
        String description = describe(m);
        String photo = photoOf(m);
        Map<String, Object> jsonLd = jsonLd(m, url, description, photo);
        String title = m.name() + " — " + SITE_NAME;
        if (photo != null) {
            return new SeoHead(title, description, url, false, url, photo, null, null, null, jsonLd);
        }
        return new SeoHead(title, description, url, false, url, ogImage("og-default"), IMAGE_WIDTH, IMAGE_HEIGHT,
                texts.imageAlt("og-default"), jsonLd);
    }

    private String describe(MusicianDetails m) {
        for (String candidate : new String[] {m.summary(), m.description(), m.tagline()}) {
            if (Descriptions.present(candidate)) {
                return Descriptions.shorten(candidate);
            }
        }
        return texts.description("home");
    }

    private static String photoOf(MusicianDetails m) {
        List<MusicianDetails.Image> images = m.images();
        if (images == null || images.isEmpty()) {
            return null;
        }
        String url = images.get(0).url();
        return url == null || url.isEmpty() ? null : url;
    }

    private static Map<String, Object> jsonLd(MusicianDetails m, String url, String description, String photo) {
        boolean band = m.kind() == MusicianKind.BAND;
        Map<String, Object> ld = new LinkedHashMap<>();
        ld.put("@context", SCHEMA);
        ld.put("@type", band ? "MusicGroup" : "Person");
        ld.put("name", m.name());
        ld.put("url", url);
        ld.put("description", description);
        if (photo != null) {
            ld.put("image", photo);
        }
        if (m.genres() != null && !m.genres().isEmpty()) {
            ld.put("genre", m.genres());
        }
        if (m.links() != null && !m.links().isEmpty()) {
            ld.put("sameAs", m.links().stream().map(MusicianDetails.LinkDto::url).toList());
        }
        if (m.origin() != null && m.origin().placeName() != null) {
            ld.put(band ? "foundingLocation" : "birthPlace",
                    Map.of("@type", "Place", "name", m.origin().placeName()));
        }
        return ld;
    }

    private String ogImage(String image) {
        return siteBaseUrl + "/og/" + image + ".jpg";
    }

    /** Path without query and fragment, one trailing slash cut (except {@code /}), percent-decoded; {@code null} if unusable. */
    private static String pathOf(String requestUri) {
        if (requestUri == null) {
            return null;
        }
        String path = requestUri;
        int cut = firstOf(path, '?', '#');
        if (cut >= 0) {
            path = path.substring(0, cut);
        }
        if (path.length() > 1 && path.endsWith("/")) {
            path = path.substring(0, path.length() - 1);
        }
        try {
            // URLDecoder is for forms: a literal '+' in a path must stay a '+', not become a space.
            return URLDecoder.decode(path.replace("+", "%2B"), StandardCharsets.UTF_8);
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private static int firstOf(String s, char a, char b) {
        int i = s.indexOf(a);
        int j = s.indexOf(b);
        return i < 0 ? j : j < 0 ? i : Math.min(i, j);
    }
}
