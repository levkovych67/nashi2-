package com.nashi.submission;

import com.nashi.artist.Discipline;
import com.nashi.artist.MusicianKind;
import com.nashi.artist.WorkType;

import java.util.ArrayList;
import java.util.List;

/** Profile submissions for the tests: a valid painter by default, each field replaceable. */
public final class ProfileRequests {

    public static final String SUMMARY = "Художниця пише великі полотна про степ і море.";
    public static final String PORTRAIT = "PPPPPPPPPPPPPPPPPPPPPP";
    public static final String PAINTING = "WWWWWWWWWWWWWWWWWWWWWW";

    private ProfileRequests() {
    }

    /** A mutable copy of every field, so a test changes one and builds the request. */
    public static final class Builder {
        public SubmissionRelation relation = SubmissionRelation.SELF;
        public MusicianKind kind = MusicianKind.PERSON;
        public List<Discipline> disciplines = new ArrayList<>(List.of(Discipline.PAINTING));
        public String name = "Марія Степова";
        public String originPlaceId = "Q36036";
        public String birthPlaceId = null;
        public Integer birthYear = 1994;
        public String summary = SUMMARY;
        public String biography = "Народилася у Львові.\n\nВчилася в академії мистецтв.";
        public List<String> genres = new ArrayList<>(List.of("пейзаж"));
        public String portraitUploadId = PORTRAIT;
        public List<String> photoUploadIds = new ArrayList<>();
        public List<SubmissionWorkRequest> works = new ArrayList<>(List.of(
                new SubmissionWorkRequest(WorkType.PAINTING, "Степ", 2021, PAINTING, null, "олія, полотно")));
        public List<String> links = new ArrayList<>(List.of("https://www.instagram.com/maria"));
        public String youtubeChannelUrl = null;
        public String wikipediaUrl = null;
        public String contactEmail = "maria@example.com";
        public Boolean consentPublish = true;
        public Boolean rightsConfirmed = true;
        public String consentVersion = "2026-12";
        public String faxNumber = "";

        public SubmissionProfileRequest build() {
            return new SubmissionProfileRequest(relation, kind, disciplines, name, originPlaceId, birthPlaceId,
                    birthYear, summary, biography, genres, portraitUploadId, photoUploadIds, works, links,
                    youtubeChannelUrl, wikipediaUrl, contactEmail, consentPublish, rightsConfirmed, consentVersion,
                    faxNumber);
        }
    }

    public static Builder painter() {
        return new Builder();
    }
}
