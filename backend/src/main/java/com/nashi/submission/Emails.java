package com.nashi.submission;

import java.util.regex.Pattern;

/** The contact e-mail of a profile submission (D-159, D-168): its check and its masked form for logs. */
public final class Emails {

    /** One {@code @}, a local part and a domain with a dot, no spaces; the rest is the moderators' business. */
    private static final Pattern EMAIL = Pattern.compile("^[^@\\s]{1,64}@[^@\\s.]+(\\.[^@\\s.]+)+$");

    private Emails() {
    }

    public static boolean valid(String email) {
        return email != null && EMAIL.matcher(email.trim()).matches();
    }

    /** {@code a***@example.com}; {@code null} stays {@code null}, anything without {@code @} becomes {@code ***}. */
    public static String mask(String email) {
        if (email == null) {
            return null;
        }
        int at = email.indexOf('@');
        if (at <= 0) {
            return "***";
        }
        return email.charAt(0) + "***" + email.substring(at);
    }
}
