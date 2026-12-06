package com.nashi.upload;

import io.swagger.v3.oas.annotations.media.Schema;

/**
 * What a file of {@code POST /uploads} is for (D-160): the portrait, one more photo, the picture of a work or a track.
 * The purpose fixes the kind of file the server accepts; a file of another kind is 415.
 */
@Schema(enumAsRef = true)
public enum UploadPurpose {
    PORTRAIT(UploadKind.IMAGE),
    PHOTO(UploadKind.IMAGE),
    WORK_IMAGE(UploadKind.IMAGE),
    WORK_AUDIO(UploadKind.AUDIO);

    private final UploadKind kind;

    UploadPurpose(UploadKind kind) {
        this.kind = kind;
    }

    public UploadKind kind() {
        return kind;
    }
}
