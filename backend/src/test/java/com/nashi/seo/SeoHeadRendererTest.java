package com.nashi.seo;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;

class SeoHeadRendererTest {

    private final SeoHeadRenderer renderer = new SeoHeadRenderer();

    private static SeoHead head(String title, String description, Map<String, Object> jsonLd) {
        return new SeoHead(title, description, "https://nashi.now/m/x", false, "https://nashi.now/m/x",
                "https://nashi.now/og/og-default.jpg", 1200, 630, "Карта", jsonLd);
    }

    private static int count(String text, String part) {
        int n = 0;
        for (int i = text.indexOf(part); i >= 0; i = text.indexOf(part, i + 1)) {
            n++;
        }
        return n;
    }

    @Test
    void rendersEveryTagOfAFullHead() {
        Map<String, Object> ld = new LinkedHashMap<>();
        ld.put("@type", "Person");
        String html = renderer.render(head("Т", "Опис", ld));

        assertThat(html.split("\n")).containsExactly(
                "<title data-seo>Т</title>",
                "<meta data-seo name=\"description\" content=\"Опис\">",
                "<link data-seo rel=\"canonical\" href=\"https://nashi.now/m/x\">",
                "<meta data-seo property=\"og:title\" content=\"Т\">",
                "<meta data-seo property=\"og:description\" content=\"Опис\">",
                "<meta data-seo property=\"og:url\" content=\"https://nashi.now/m/x\">",
                "<meta data-seo property=\"og:type\" content=\"website\">",
                "<meta data-seo property=\"og:image\" content=\"https://nashi.now/og/og-default.jpg\">",
                "<meta data-seo property=\"og:image:width\" content=\"1200\">",
                "<meta data-seo property=\"og:image:height\" content=\"630\">",
                "<meta data-seo property=\"og:image:alt\" content=\"Карта\">",
                "<meta data-seo property=\"og:site_name\" content=\"Наші\">",
                "<meta data-seo property=\"og:locale\" content=\"uk_UA\">",
                "<meta data-seo name=\"twitter:card\" content=\"summary_large_image\">",
                "<script type=\"application/ld+json\" data-seo>{\"@type\":\"Person\"}</script>");
    }

    @Test
    void scriptInDescriptionNeverOpensASecondScriptTag() {
        String evil = "</script><script>alert(1)</script>";
        Map<String, Object> ld = new LinkedHashMap<>();
        ld.put("@type", "Person");
        ld.put("description", evil);

        String html = renderer.render(head("Т", evil, ld));

        assertThat(count(html, "<script")).isEqualTo(1);
        assertThat(html).contains("<script type=\"application/ld+json\" data-seo>");
        assertThat(html).contains("\\u003c/script>");
        assertThat(html).contains("content=\"&lt;/script&gt;&lt;script&gt;alert(1)&lt;/script&gt;\"");
    }

    @Test
    void escapesQuotesAmpersandsAndAnglesInTitleAndAttributes() {
        String html = renderer.render(head("Rock \"n\" Roll & <Co> it's", "a\"b'c", null));

        assertThat(html).contains("<title data-seo>Rock &quot;n&quot; Roll &amp; &lt;Co&gt; it&#39;s</title>");
        assertThat(html).contains("<meta data-seo name=\"description\" content=\"a&quot;b&#39;c\">");
        assertThat(html).contains("property=\"og:title\" content=\"Rock &quot;n&quot; Roll &amp; &lt;Co&gt; it&#39;s\"");
    }

    @Test
    void noindexAddsTheRobotsTagOnlyWhenSet() {
        SeoHead base = head("Т", "О", null);
        SeoHead noindex = new SeoHead(base.title(), base.description(), base.canonical(), true, base.ogUrl(),
                base.ogImage(), base.ogImageWidth(), base.ogImageHeight(), base.ogImageAlt(), null);

        assertThat(renderer.render(noindex)).contains("<meta data-seo name=\"robots\" content=\"noindex\">");
        assertThat(renderer.render(base)).doesNotContain("robots");
    }

    @Test
    void nullCanonicalOmitsTheLink() {
        SeoHead h = new SeoHead("Т", "О", null, true, null, "https://nashi.now/og/og-default.jpg", 1200, 630, "A", null);

        String html = renderer.render(h);

        assertThat(html).doesNotContain("canonical").doesNotContain("og:url");
        assertThat(html).contains("og:image");
    }

    @Test
    void nullImageDimensionsAndAltOmitOnlyThoseTags() {
        SeoHead h = new SeoHead("Т", "О", "https://nashi.now/m/x", false, "https://nashi.now/m/x",
                "https://nashi.now/photo.jpg", null, null, null, null);

        String html = renderer.render(h);

        assertThat(html).contains("property=\"og:image\" content=\"https://nashi.now/photo.jpg\"");
        assertThat(html).doesNotContain("og:image:width").doesNotContain("og:image:height")
                .doesNotContain("og:image:alt");
    }

    @Test
    void nullImageWidthOnlyOmitsTheWidthTag() {
        SeoHead h = new SeoHead("Т", "О", null, false, null, "https://nashi.now/og/og-default.jpg", null, 630, "A",
                null);

        String html = renderer.render(h);

        assertThat(html).doesNotContain("og:image:width").contains("og:image:height").contains("og:image:alt");
    }

    @Test
    void nullOgImageDropsEveryOgTag() {
        SeoHead h = new SeoHead("Т", "О", "https://nashi.now/m/x", false, "https://nashi.now/m/x", null, null, null,
                null, null);

        String html = renderer.render(h);

        assertThat(html).doesNotContain("og:").doesNotContain("twitter:card");
        assertThat(html).contains("<title data-seo>Т</title>").contains("rel=\"canonical\"");
    }

    @Test
    void nullJsonLdOmitsTheScript() {
        assertThat(renderer.render(head("Т", "О", null))).doesNotContain("<script");
    }

    @Test
    void everyLineCarriesDataSeo() {
        Map<String, Object> ld = new LinkedHashMap<>();
        ld.put("@type", "WebSite");
        ld.put("name", "Line\nBreak");

        String html = renderer.render(head("Т", "О", ld));

        for (String line : html.split("\n")) {
            assertThat(line).contains("data-seo");
        }
        assertThat(html).contains("\"Line\\nBreak\"");
    }

    @Test
    void lineBreaksInTextBecomeASingleSpaceSoEveryTagStaysOnOneLine() {
        String html = renderer.render(head("Т", "line one\nline two\r\nline three", null));

        assertThat(html).contains("<meta data-seo name=\"description\" content=\"line one line two line three\">");
        for (String line : html.split("\n")) {
            assertThat(line).contains("data-seo");
        }
    }
}
