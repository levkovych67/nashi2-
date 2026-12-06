package com.nashi.upload;

import io.swagger.v3.oas.annotations.media.Schema;

/** What an upload holds, as the server recognised it from the bytes (D-161, D-162). */
@Schema(enumAsRef = true)
public enum UploadKind {
    IMAGE, AUDIO
}
