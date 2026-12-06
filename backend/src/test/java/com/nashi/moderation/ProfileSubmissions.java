package com.nashi.moderation;

import com.nashi.artist.Discipline;
import com.nashi.artist.MusicianKind;
import com.nashi.artist.WorkType;
import com.nashi.submission.StoredFile;
import com.nashi.submission.Submission;
import com.nashi.submission.SubmissionRelation;
import com.nashi.submission.SubmissionStatus;
import com.nashi.submission.SubmittedWork;
import com.nashi.upload.UploadKind;

import java.util.List;

/** Profile submissions (schema 2, D-164) as stored, for the moderation tests. */
final class ProfileSubmissions {

    static final String SID = "6560a1b2c3d4e5f6a7b8c9d1";
    static final String EMAIL = "maria@example.com";

    private ProfileSubmissions() {
    }

    static StoredFile image(String uploadId, String sha) {
        String base = "submissions/" + SID + "/" + uploadId;
        return new StoredFile(UploadKind.IMAGE, base + ".jpg", base + "-thumb.jpg", "image/jpeg", 2_000_000L,
                sha + "0".repeat(64 - sha.length()), 1600, 1200, null, uploadId + ".png");
    }

    static StoredFile track(String uploadId, String sha, int seconds) {
        return new StoredFile(UploadKind.AUDIO, "submissions/" + SID + "/" + uploadId + ".mp3", null, "audio/mpeg",
                5_000_000L, sha + "0".repeat(64 - sha.length()), null, null, seconds, "song.mp3");
    }

    /** A painter and musician suggested by herself: portrait, a photo, a painting, a song and a link-only work. */
    static Submission.SubmissionBuilder painter() {
        return Submission.builder().id(SID).status(SubmissionStatus.PENDING).schemaVersion(Submission.PROFILE_SCHEMA)
                .relation(SubmissionRelation.SELF).kind(MusicianKind.PERSON)
                .disciplines(List.of(Discipline.PAINTING, Discipline.MUSIC))
                .name("Марія Степова").originPlaceId("Q36036").birthPlaceId("Q465104").birthYear(1994)
                .summary("Художниця пише великі полотна про степ і море.")
                .biography("Народилася у Бродах.\n\nВчилася у Львові.")
                .genres(List.of("пейзаж"))
                .portrait(image("portrait", "aa11"))
                .photos(List.of(image("photo1", "bb22")))
                .works(List.of(
                        new SubmittedWork("Степ", 2021, WorkType.PAINTING, null, "олія, полотно", image("w1", "cc33")),
                        new SubmittedWork("Колискова", 2022, WorkType.SONG, null, null, track("w2", "dd44", 195)),
                        new SubmittedWork("Виставка «Море»", 2023, WorkType.EXHIBITION, "https://gallery.example/sea",
                                null, null)))
                .links(List.of("https://www.instagram.com/maria"))
                .contactEmail(EMAIL)
                .fileKeys(List.of())
                .moderationLog(List.of());
    }
}
