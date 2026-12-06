package com.nashi.submission;

import com.nashi.artist.WorkType;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * A work of {@link SubmissionProfileRequest} ({@code works[i]}): its type (allowed by the disciplines, D-161), title,
 * year, and an uploaded file ({@code uploadId}) or a link, or both. {@link SubmissionProfileValidator} checks the rules
 * across fields.
 */
public record SubmissionWorkRequest(
        @NotNull WorkType type,
        @NotBlank @Size(max = 200) String title,
        Integer year,
        @Size(max = SubmissionProfileRequest.MAX_UPLOAD_ID) String uploadId,
        @Size(max = SubmissionRequest.MAX_URL) String url,
        @Size(max = 300) String description) {
}
