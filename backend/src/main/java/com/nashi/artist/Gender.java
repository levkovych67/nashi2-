package com.nashi.artist;

import io.swagger.v3.oas.annotations.media.Schema;

/** Sex or gender of a person by Wikidata (P21), so the profile names the kind of artist right («художниця»). */
@Schema(enumAsRef = true)
public enum Gender {
    FEMALE, MALE
}
