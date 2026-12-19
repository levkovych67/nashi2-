package com.nashi.seo;

import java.util.Map;

/**
 * Everything the {@code <head>} fragment of a page carries. {@code canonical}, {@code ogUrl}, {@code ogImageWidth},
 * {@code ogImageHeight}, {@code ogImageAlt} and {@code jsonLd} may be {@code null}: the matching tag is then not
 * rendered. A {@code null} {@code ogImage} means no Open Graph tags at all.
 */
public record SeoHead(
        String title,
        String description,
        String canonical,
        boolean noindex,
        String ogUrl,
        String ogImage,
        Integer ogImageWidth,
        Integer ogImageHeight,
        String ogImageAlt,
        Map<String, Object> jsonLd) {}
