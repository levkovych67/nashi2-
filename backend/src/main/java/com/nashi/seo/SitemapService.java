package com.nashi.seo;

import com.nashi.artist.Artist;
import com.nashi.artist.ArtistStatus;
import com.nashi.config.NashiProperties;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.HexFormat;
import java.util.List;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Service;

/**
 * Builds {@code sitemap.xml}: the home page, {@code /about} and every {@code PUBLISHED} musician. One read of
 * {@code slug} and {@code updatedAt} per call, no caching between calls.
 */
@Service
public class SitemapService {

    /** {@code version} is the ETag value, {@code xml} the document. */
    public record Sitemap(String version, String xml) {
    }

    /** The two fields the sitemap reads; the projection keeps the rest of the document out of the read. */
    record Entry(String slug, Instant updatedAt) {
    }

    private final MongoTemplate mongo;
    private final String siteBaseUrl;

    public SitemapService(MongoTemplate mongo, NashiProperties properties) {
        this.mongo = mongo;
        String base = properties.siteBaseUrl();
        this.siteBaseUrl = base.endsWith("/") ? base.substring(0, base.length() - 1) : base;
    }

    public Sitemap build() {
        Query query = Query.query(Criteria.where("status").is(ArtistStatus.PUBLISHED))
                .with(Sort.by("slug"));
        List<Entry> artists = mongo.query(Artist.class).as(Entry.class).matching(query).all();

        StringBuilder xml = new StringBuilder();
        xml.append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n")
                .append("<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">\n");
        appendUrl(xml, siteBaseUrl + "/", null);
        appendUrl(xml, siteBaseUrl + "/about", null);
        StringBuilder versionInput = new StringBuilder(siteBaseUrl);
        for (Entry artist : artists) {
            String lastmod = artist.updatedAt() == null ? null
                    : artist.updatedAt().atZone(ZoneOffset.UTC).toLocalDate().toString();
            appendUrl(xml, siteBaseUrl + "/m/" + artist.slug(), lastmod);
            versionInput.append('\n').append(artist.slug()).append('|')
                    .append(artist.updatedAt() == null ? "" : artist.updatedAt().toString());
        }
        xml.append("</urlset>\n");
        return new Sitemap(version(versionInput.toString()), xml.toString());
    }

    private static void appendUrl(StringBuilder xml, String loc, String lastmod) {
        xml.append("<url><loc>").append(escape(loc)).append("</loc>");
        if (lastmod != null) {
            xml.append("<lastmod>").append(escape(lastmod)).append("</lastmod>");
        }
        xml.append("</url>\n");
    }

    private static String escape(String text) {
        return text.replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;")
                .replace("\"", "&quot;")
                .replace("'", "&apos;");
    }

    private static String version(String input) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(input.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest).substring(0, 8);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
