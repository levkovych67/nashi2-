package com.nashi.moderation;

import com.nashi.artist.Artist;
import com.nashi.artist.ArtistRepository;
import com.nashi.artist.ArtistSource;
import com.nashi.artist.ArtistStatus;
import com.nashi.artist.AudioClip;
import com.nashi.artist.AudioSource;
import com.nashi.artist.Discipline;
import com.nashi.artist.ImageAsset;
import com.nashi.artist.LifeDates;
import com.nashi.artist.Link;
import com.nashi.artist.LinkClassifier;
import com.nashi.artist.MusicianKind;
import com.nashi.artist.Origin;
import com.nashi.artist.OriginBasis;
import com.nashi.artist.PinPrecision;
import com.nashi.artist.SlugAllocator;
import com.nashi.artist.Work;
import com.nashi.artist.WorkImage;
import com.nashi.geo.PinPlacer;
import com.nashi.geo.PlaceRef;
import com.nashi.media.FileStorage;
import com.nashi.place.Place;
import com.nashi.place.PlaceStore;
import com.nashi.submission.StoredFile;
import com.nashi.submission.Submission;
import com.nashi.submission.SubmissionRelation;
import com.nashi.submission.SubmittedWork;
import com.nashi.upload.UploadKind;
import org.bson.types.ObjectId;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Builds the published artist of an approved submission (not saved). The id is assigned here so the pin is placed
 * with the final id. The origin is the birth place when given ({@code BIRTH}, {@code SETTLEMENT}), otherwise the
 * applicant's origin place ({@code ORIGIN} for a person, {@code FORMATION} for a band; {@code CITY}). Both sizes of
 * every photo are copied from the private {@code submissions/{sid}/} to the public {@code artists/{aid}/}.
 * <p>
 * A profile submission (D-165) also brings its disciplines (the main one first), the biography as
 * {@code description}, the birth year, who suggested it ({@code submittedBy}) and its works: a work picture is copied
 * to {@code artists/{aid}/w-{sha8}.jpg} (and {@code -thumb.jpg}) and becomes {@code Work.image} with those keys; a
 * track to {@code artists/{aid}/audio/up_{sha8}.{ext}}, an {@code UPLOAD} clip («Завантажено виконавцем» when the artist
 * sent it, «Надано користувачем» otherwise) that {@code Work.clipId} names. An old submission is built as before.
 */
@Component
public class ArtistFromSubmission {

    private static final Logger log = LoggerFactory.getLogger(ArtistFromSubmission.class);
    private static final String THUMB_SUFFIX = "-thumb.jpg";
    private static final String JPG = ".jpg";

    private final PlaceStore places;
    private final ArtistRepository artists;
    private final FileStorage storage;
    private final Clock clock;

    public ArtistFromSubmission(PlaceStore places, ArtistRepository artists, FileStorage storage, Clock clock) {
        this.places = places;
        this.artists = artists;
        this.storage = storage;
        this.clock = clock;
    }

    /**
     * The new artist with its photos already copied. If a copy fails, the copies made so far are deleted and the
     * exception is rethrown; lookups that can fail run before anything is copied.
     */
    public Artist create(Submission s) {
        if (s.isProfile()) {
            return createProfile(s);
        }
        String id = new ObjectId().toHexString();
        boolean byBirth = s.getBirthPlaceId() != null;
        Place place = place(byBirth ? s.getBirthPlaceId() : s.getOriginPlaceId());
        OriginBasis basis = byBirth ? OriginBasis.BIRTH
                : s.getKind() == MusicianKind.PERSON ? OriginBasis.ORIGIN : OriginBasis.FORMATION;
        PinPrecision precision = byBirth ? PinPrecision.SETTLEMENT : PinPrecision.CITY;
        Artist artist = Artist.builder()
                .id(id)
                .slug(SlugAllocator.allocate(s.getName(), artists::existsBySlug))
                .name(s.getName())
                .disciplines(List.of(Discipline.MUSIC))
                .kind(s.getKind())
                .status(ArtistStatus.PUBLISHED)
                .source(ArtistSource.SUBMISSION)
                .summary(s.getSummary())
                .origin(new Origin(place.id(), place.name(), place.region(), basis, precision, place.point()))
                .pin(PinPlacer.pinFor(id, PlaceRef.of(place), precision))
                .genres(s.getGenres() == null ? List.of() : List.copyOf(s.getGenres()))
                .links(s.getLinks() == null ? List.of()
                        : s.getLinks().stream().map(url -> new Link(LinkClassifier.classify(url), url)).toList())
                .youtubeChannelUrl(s.getYoutubeChannelUrl())
                .submissionId(s.getId())
                .publishedAt(clock.instant())
                .build();
        artist.setImages(copyPhotos(s, id));
        return artist;
    }

    private Artist createProfile(Submission s) {
        String id = new ObjectId().toHexString();
        boolean byBirth = s.getBirthPlaceId() != null;
        Place place = place(byBirth ? s.getBirthPlaceId() : s.getOriginPlaceId());
        OriginBasis basis = byBirth ? OriginBasis.BIRTH
                : s.getKind() == MusicianKind.PERSON ? OriginBasis.ORIGIN : OriginBasis.FORMATION;
        PinPrecision precision = byBirth ? PinPrecision.SETTLEMENT : PinPrecision.CITY;
        Artist artist = Artist.builder()
                .id(id)
                .slug(SlugAllocator.allocate(s.getName(), artists::existsBySlug))
                .name(s.getName())
                .disciplines(List.copyOf(Discipline.of(s.getDisciplines())))
                .kind(s.getKind())
                .status(ArtistStatus.PUBLISHED)
                .source(ArtistSource.SUBMISSION)
                .submittedBy(s.getRelation())
                .summary(s.getSummary())
                .description(s.getBiography())
                .dates(s.getBirthYear() == null ? null
                        : new LifeDates(String.valueOf(s.getBirthYear()), null, null, null))
                .origin(new Origin(place.id(), place.name(), place.region(), basis, precision, place.point()))
                .pin(PinPlacer.pinFor(id, PlaceRef.of(place), precision))
                .genres(s.getGenres() == null ? List.of() : List.copyOf(s.getGenres()))
                .links(s.getLinks() == null ? List.of()
                        : s.getLinks().stream().map(url -> new Link(LinkClassifier.classify(url), url)).toList())
                .youtubeChannelUrl(s.getYoutubeChannelUrl())
                .submissionId(s.getId())
                .publishedAt(clock.instant())
                .build();
        List<String> copied = new ArrayList<>();
        try {
            artist.setImages(copyProfilePhotos(s, id, copied));
            List<AudioClip> clips = new ArrayList<>();
            artist.setWorks(copyWorks(s, id, clips, copied));
            artist.setAudio(List.copyOf(clips));
        } catch (RuntimeException e) {
            deleteQuietly(copied);
            throw e;
        }
        return artist;
    }

    /** The portrait, then the photos, as {@code artists/{aid}/{n}.jpg} with their thumbnails. */
    private List<ImageAsset> copyProfilePhotos(Submission s, String artistId, List<String> copied) {
        List<StoredFile> photos = new ArrayList<>();
        if (s.getPortrait() != null) {
            photos.add(s.getPortrait());
        }
        if (s.getPhotos() != null) {
            photos.addAll(s.getPhotos());
        }
        List<ImageAsset> images = new ArrayList<>();
        for (StoredFile photo : photos) {
            int n = images.size();
            String to = "artists/" + artistId + "/" + n + JPG;
            String thumbTo = "artists/" + artistId + "/" + n + THUMB_SUFFIX;
            copy(photo.key(), to, copied);
            copy(photo.thumbKey() == null ? photo.key() : photo.thumbKey(), thumbTo, copied);
            images.add(new ImageAsset(to, null, thumbTo, null, s.getName(), null));
        }
        return images;
    }

    private List<Work> copyWorks(Submission s, String artistId, List<AudioClip> clips, List<String> copied) {
        List<Work> works = new ArrayList<>();
        Set<String> clipIds = new HashSet<>();
        for (SubmittedWork w : s.getWorks() == null ? List.<SubmittedWork>of() : s.getWorks()) {
            StoredFile file = w.file();
            WorkImage image = null;
            String clipId = null;
            if (file != null && file.kind() == UploadKind.IMAGE) {
                String to = "artists/" + artistId + "/w-" + file.sha8() + JPG;
                String thumbTo = "artists/" + artistId + "/w-" + file.sha8() + THUMB_SUFFIX;
                copy(file.key(), to, copied);
                copy(file.thumbKey() == null ? file.key() : file.thumbKey(), thumbTo, copied);
                image = WorkImage.stored(to, thumbTo);
            } else if (file != null && file.kind() == UploadKind.AUDIO) {
                clipId = "up_" + file.sha8();
                if (clipIds.add(clipId)) {
                    String to = "artists/" + artistId + "/audio/" + clipId + "." + file.extension();
                    copy(file.key(), to, copied);
                    clips.add(new AudioClip(clipId, AudioSource.UPLOAD, null, to, null, w.title(),
                            file.durationSec() == null ? 0 : file.durationSec(), attribution(s.getRelation()), null));
                }
            }
            works.add(new Work(w.title(), w.year(), w.type(), w.url(), image, clipId));
        }
        return works;
    }

    /** Who the track comes from, shown with the fragment (D-165). */
    static String attribution(SubmissionRelation relation) {
        return relation == SubmissionRelation.SELF ? "Завантажено виконавцем" : "Надано користувачем";
    }

    private void copy(String from, String to, List<String> copied) {
        storage.copy(from, to);
        copied.add(to);
    }

    /**
     * Deletes the files {@link #create} copied for this artist (photos, work pictures, tracks); best effort, for an
     * artist that was not saved.
     */
    public void discard(Artist artist) {
        List<String> keys = new ArrayList<>();
        if (artist.getImages() != null) {
            for (ImageAsset image : artist.getImages()) {
                keys.add(image.key());
                keys.add(image.thumbKey());
            }
        }
        if (artist.getWorks() != null) {
            for (Work w : artist.getWorks()) {
                if (w.image() != null && w.image().key() != null) {
                    keys.add(w.image().key());
                    keys.add(w.image().thumbKey());
                }
            }
        }
        if (artist.getAudio() != null) {
            artist.getAudio().stream().filter(c -> c.source() == AudioSource.UPLOAD && c.key() != null)
                    .forEach(c -> keys.add(c.key()));
        }
        deleteQuietly(keys.stream().filter(k -> k != null).distinct().toList());
    }

    /** {@code submissions/{sid}/{n}.jpg} of every photo, in order; the thumbnails are left out. */
    static List<String> fullImageKeys(Submission s) {
        return s.getImageKeys() == null ? List.of()
                : s.getImageKeys().stream().filter(key -> !key.endsWith(THUMB_SUFFIX)).toList();
    }

    private Place place(String placeId) {
        return places.find(placeId)
                .orElseThrow(() -> new IllegalStateException("Place " + placeId + " is not in the gazetteer"));
    }

    private List<ImageAsset> copyPhotos(Submission s, String artistId) {
        List<ImageAsset> images = new ArrayList<>();
        List<String> copied = new ArrayList<>();
        try {
            for (String full : fullImageKeys(s)) {
                String base = full.substring(0, full.length() - JPG.length());
                String n = base.substring(base.lastIndexOf('/') + 1);
                String to = "artists/" + artistId + "/" + n + JPG;
                String thumbTo = "artists/" + artistId + "/" + n + THUMB_SUFFIX;
                storage.copy(full, to);
                copied.add(to);
                storage.copy(base + THUMB_SUFFIX, thumbTo);
                copied.add(thumbTo);
                images.add(new ImageAsset(to, null, thumbTo, null, s.getName(), null));
            }
        } catch (RuntimeException e) {
            deleteQuietly(copied);
            throw e;
        }
        return images;
    }

    private void deleteQuietly(List<String> keys) {
        for (String key : keys) {
            try {
                storage.delete(key);
            } catch (RuntimeException e) {
                log.warn("Could not delete {} of an artist that was not created: {}", key, e.getMessage());
            }
        }
    }
}
