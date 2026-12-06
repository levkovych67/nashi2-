package com.nashi.submission;

import com.nashi.artist.Discipline;
import com.nashi.artist.MusicianKind;
import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;

/**
 * The JSON body of {@code POST /api/v2/submissions} from the profile form ({@code SubmissionProfileRequest} of the
 * contract, D-158, D-159). The annotations hold the single-field rules; {@link SubmissionProfileValidator} adds the rules
 * across fields, places and uploads. Every free-text field has an upper bound. {@code faxNumber} is the bot trap and
 * is not validated. {@code contactEmail} is masked in {@link #toString()}: it must never reach a log (D-168).
 */
public record SubmissionProfileRequest(
        @NotNull SubmissionRelation relation,
        @NotNull MusicianKind kind,
        @NotNull @Size(min = 1, max = 3) List<@NotNull Discipline> disciplines,
        @NotBlank @Size(min = 2, max = 100) String name,
        @NotBlank @Size(max = SubmissionRequest.MAX_PLACE_ID) String originPlaceId,
        @Size(max = SubmissionRequest.MAX_PLACE_ID) String birthPlaceId,
        Integer birthYear,
        @NotNull @Size(min = 30, max = 1000) String summary,
        String biography,
        @Size(max = 5) List<@NotNull @Size(min = 2, max = 40) String> genres,
        @NotBlank @Size(max = MAX_UPLOAD_ID) String portraitUploadId,
        List<@NotNull @Size(max = MAX_UPLOAD_ID) String> photoUploadIds,
        @NotNull @Size(min = 1) List<@NotNull @Valid SubmissionWorkRequest> works,
        @NotNull @Size(min = 1, max = 10) List<@NotNull @Size(max = SubmissionRequest.MAX_URL) String> links,
        @Size(max = SubmissionRequest.MAX_URL) String youtubeChannelUrl,
        @Size(max = SubmissionRequest.MAX_URL) String wikipediaUrl,
        @NotBlank @Size(max = 200) String contactEmail,
        @NotNull @AssertTrue Boolean consentPublish,
        @NotNull @AssertTrue Boolean rightsConfirmed,
        @NotBlank @Size(max = 32) String consentVersion,
        String faxNumber) {

    public static final int MAX_UPLOAD_ID = 64;

    /** Every {@code uploadId} the request names, the portrait first; blanks left out. */
    public List<String> uploadIds() {
        java.util.ArrayList<String> ids = new java.util.ArrayList<>();
        if (portraitUploadId != null && !portraitUploadId.isBlank()) {
            ids.add(portraitUploadId);
        }
        if (photoUploadIds != null) {
            photoUploadIds.stream().filter(id -> id != null && !id.isBlank()).forEach(ids::add);
        }
        if (works != null) {
            works.stream().filter(w -> w != null && w.uploadId() != null && !w.uploadId().isBlank())
                    .forEach(w -> ids.add(w.uploadId()));
        }
        return ids;
    }

    @Override
    public String toString() {
        return "SubmissionProfileRequest[relation=" + relation + ", kind=" + kind + ", disciplines=" + disciplines
                + ", name=" + name + ", works=" + (works == null ? 0 : works.size()) + ", contactEmail="
                + Emails.mask(contactEmail) + "]";
    }
}
