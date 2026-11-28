package com.nashi.enrichment;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(enumAsRef = true)
public enum MusicEmbedKind { ARTIST, ALBUM, TRACK, PLAYLIST }
