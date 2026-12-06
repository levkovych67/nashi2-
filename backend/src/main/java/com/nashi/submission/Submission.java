package com.nashi.submission;

import com.nashi.artist.Discipline;
import com.nashi.artist.MusicianKind;
import lombok.Builder;
import lombok.Data;
import lombok.ToString;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.Version;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.List;

/**
 * A suggested artist ({@code docs/02-contracts.md} section 3, {@code submissions}). The fields of the request are
 * kept as sent, except {@code faxNumber} (never stored) and the consents (become {@code consentAt}, {@code rightsAt}).
 * The client IP is only kept as {@code ipHash}. The {@code submissions/} prefix is private.
 * <p>
 * Two shapes (D-164): {@code schemaVersion} {@code null} is the old multipart form (a musician, {@code imageKeys}
 * lists both the full and the thumbnail key of every photo, {@code contact}); {@code 2} is the profile form
 * ({@code relation}, {@code disciplines}, {@code portrait}, {@code photos}, {@code works}, {@code contactEmail},
 * {@code fileKeys} = every private key, for cleaning up). {@code contactEmail} only the moderation chat sees: it is
 * never copied to the artist, never in an API response and never logged (D-168), hence out of {@code toString}.
 * {@code telegram}, {@code moderationLog}, {@code artistId} and {@code decidedAt} are filled by moderation.
 * {@code version} makes {@code save} with a pre-assigned id an insert.
 */
@Document("submissions")
@Data
@Builder
public class Submission {

    public static final int PROFILE_SCHEMA = 2;

    @Id
    private String id;
    @Version
    private Long version;

    private SubmissionStatus status;
    /** {@code null} = 1, the old multipart form; 2 = the profile form. */
    private Integer schemaVersion;

    private SubmissionRelation relation;
    private List<Discipline> disciplines;
    private String name;
    private MusicianKind kind;
    private String originPlaceId;
    private String birthPlaceId;
    private Integer birthYear;
    private String summary;
    private String biography;
    private List<String> genres;
    private List<String> links;
    private String youtubeChannelUrl;
    private String wikipediaUrl;
    @ToString.Exclude
    private String contact;
    @ToString.Exclude
    private String contactEmail;
    private Instant consentAt;
    private Instant rightsAt;
    private String consentVersion;

    private List<String> imageKeys;
    private StoredFile portrait;
    private List<StoredFile> photos;
    private List<SubmittedWork> works;
    private List<String> fileKeys;
    private String ipHash;
    private String duplicateOfArtistId;

    private TelegramRefs telegram;
    private List<ModerationEntry> moderationLog;
    private String artistId;

    @CreatedDate
    private Instant createdAt;
    private Instant decidedAt;

    /** A submission of the profile form (D-164). */
    public boolean isProfile() {
        return schemaVersion != null && schemaVersion >= PROFILE_SCHEMA;
    }
}
