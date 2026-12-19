package com.nashi.seo;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import tools.jackson.databind.json.JsonMapper;
import org.springframework.stereotype.Component;

/** Renders a {@link SeoHead} as the HTML fragment nginx includes into the page head; every tag has {@code data-seo}. */
@Component
public class SeoHeadRenderer {

    private static final Pattern LINE_BREAKS = Pattern.compile("[\\r\\n]+");

    private final JsonMapper json = JsonMapper.builder().build();

    public String render(SeoHead head) {
        List<String> lines = new ArrayList<>();
        lines.add("<title data-seo>" + escape(head.title()) + "</title>");
        lines.add(meta("name", "description", head.description()));
        if (head.noindex()) {
            lines.add(meta("name", "robots", "noindex"));
        }
        if (head.canonical() != null) {
            lines.add("<link data-seo rel=\"canonical\" href=\"" + escape(head.canonical()) + "\">");
        }
        if (head.ogImage() != null) {
            lines.add(meta("property", "og:title", head.title()));
            lines.add(meta("property", "og:description", head.description()));
            if (head.ogUrl() != null) {
                lines.add(meta("property", "og:url", head.ogUrl()));
            }
            lines.add(meta("property", "og:type", "website"));
            lines.add(meta("property", "og:image", head.ogImage()));
            if (head.ogImageWidth() != null) {
                lines.add(meta("property", "og:image:width", String.valueOf(head.ogImageWidth())));
            }
            if (head.ogImageHeight() != null) {
                lines.add(meta("property", "og:image:height", String.valueOf(head.ogImageHeight())));
            }
            if (head.ogImageAlt() != null) {
                lines.add(meta("property", "og:image:alt", head.ogImageAlt()));
            }
            lines.add(meta("property", "og:site_name", "Наші"));
            lines.add(meta("property", "og:locale", "uk_UA"));
            lines.add(meta("name", "twitter:card", "summary_large_image"));
        }
        if (head.jsonLd() != null) {
            lines.add("<script type=\"application/ld+json\" data-seo>" + jsonLd(head) + "</script>");
        }
        return String.join("\n", lines);
    }

    private String jsonLd(SeoHead head) {
        return json.writeValueAsString(head.jsonLd()).replace("<", "\\u003c");
    }

    private static String meta(String attribute, String key, String content) {
        return "<meta data-seo " + attribute + "=\"" + key + "\" content=\"" + escape(content) + "\">";
    }

    /** Line breaks become one space (a tag stays on one line carrying data-seo), then {@code & < > " '} are escaped. */
    private static String escape(String text) {
        String s = LINE_BREAKS.matcher(text).replaceAll(" ");
        StringBuilder out = new StringBuilder(s.length() + 16);
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '&' -> out.append("&amp;");
                case '<' -> out.append("&lt;");
                case '>' -> out.append("&gt;");
                case '"' -> out.append("&quot;");
                case '\'' -> out.append("&#39;");
                default -> out.append(c);
            }
        }
        return out.toString();
    }
}
