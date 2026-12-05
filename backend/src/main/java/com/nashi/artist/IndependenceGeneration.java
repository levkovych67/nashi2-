package com.nashi.artist;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Artists born in independent Ukraine (D-156), whose pins on the map are light blue: {@code dates.birth} from
 * 1991-08-24 (the Act of Declaration of Independence). A date known only to the month counts from 1991-09, only to the
 * year from 1992 (1991 alone may be before the 24th of August); no date is not. The reference is
 * {@code independenceBorn} in {@code contracts/scripts/lib/map-data.mjs}.
 */
public final class IndependenceGeneration {

    private static final Pattern PARTIAL = Pattern.compile("^(\\d{4})(?:-(\\d{2})(?:-(\\d{2}))?)?$");

    private IndependenceGeneration() {
    }

    public static boolean born(LifeDates dates) {
        return dates != null && born(dates.birth());
    }

    /** {@code YYYY-MM-DD}, {@code YYYY-MM} or {@code YYYY}; ISO strings compare in date order. */
    public static boolean born(String birth) {
        if (birth == null) {
            return false;
        }
        Matcher m = PARTIAL.matcher(birth);
        if (!m.matches()) {
            return false;
        }
        if (m.group(3) != null) {
            return birth.compareTo("1991-08-24") >= 0;
        }
        if (m.group(2) != null) {
            return birth.compareTo("1991-09") >= 0;
        }
        return Integer.parseInt(m.group(1)) >= 1992;
    }
}
