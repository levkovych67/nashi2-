package com.nashi.seo;

import java.util.regex.Pattern;

/**
 * The 160-character rule for descriptions. The TypeScript {@code shortenDescription} follows the same rule; both run
 * {@code contracts/test-vectors/shorten-description.json}.
 */
public final class Descriptions {

    static final int MAX = 160;

    /** The whitespace set of the rule: exactly these characters, the same regex class as in the TypeScript twin. */
    static final String WHITESPACE = "[ \\t\\n\\r\\u00A0]";

    // The lookbehind keeps the trailing match from starting in the middle of a run (no quadratic scan).
    private static final Pattern TRIM = Pattern.compile("^" + WHITESPACE + "+|(?<!" + WHITESPACE + ")" + WHITESPACE + "+\\z");
    private static final Pattern TRAILING = Pattern.compile("[ \\t\\n\\r\\u00A0,;:.\\-\u2013\u2014]+\\z");

    private Descriptions() {}

    /** {@code null} for {@code null}, empty or whitespace-only text; otherwise the text, cut to 160 characters. */
    public static String shorten(String text) {
        String trimmed = trim(text);
        if (trimmed == null || trimmed.isEmpty()) {
            return null;
        }
        if (trimmed.length() <= MAX) {
            return trimmed;
        }
        String head = trimmed.substring(0, MAX - 1);
        int lastSpace = head.lastIndexOf(' ');
        if (lastSpace >= 0) {
            head = head.substring(0, lastSpace);
        }
        head = TRAILING.matcher(head).replaceAll("");
        if (!head.isEmpty() && Character.isHighSurrogate(head.charAt(head.length() - 1))) {
            head = head.substring(0, head.length() - 1);
        }
        return head + "\u2026";
    }

    /** Not {@code null} and not empty after trimming the whitespace set. */
    public static boolean present(String s) {
        String trimmed = trim(s);
        return trimmed != null && !trimmed.isEmpty();
    }

    private static String trim(String s) {
        return s == null ? null : TRIM.matcher(s).replaceAll("");
    }
}
