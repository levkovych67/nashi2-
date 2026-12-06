package com.nashi.musician;

import com.nashi.artist.Artist;
import com.nashi.artist.AudioClip;
import com.nashi.artist.Discipline;
import com.nashi.artist.ImageAsset;
import com.nashi.artist.LifeDates;
import com.nashi.artist.Link;
import com.nashi.artist.Origin;
import com.nashi.artist.Video;
import com.nashi.artist.Work;
import com.nashi.artist.WorkImage;
import com.nashi.audio.AudioPolicy;
import com.nashi.enrichment.ArtistEnrichment;
import com.nashi.enrichment.MusicEmbedIds;
import com.nashi.media.FileStorage;
import com.nashi.media.ImageUrls;
import org.springframework.data.mongodb.core.geo.GeoJsonPoint;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** {@link Artist} to the public DTOs. Null collections of old documents become empty lists. */
@Component
public class MusicianMapper {

    /** Upper bound of every material type in the public response (D-71, D-75), works aside. */
    public static final int MAX_ITEMS = 20;

    /** Upper bound of the works: as many as the sources name (D-151, the owner's rule of 2026-12-01). */
    public static final int MAX_WORKS = 100;

    private final FileStorage storage;
    private final AudioPolicy audioPolicy;

    public MusicianMapper(FileStorage storage, AudioPolicy audioPolicy) {
        this.storage = storage;
        this.audioPolicy = audioPolicy;
    }

    public MusicianListItem toListItem(Artist a) {
        Origin origin = a.getOrigin();
        return new MusicianListItem(a.getId(), a.getSlug(), a.getName(), a.getKind(),
                ImageUrls.portraitAvatar(a, storage),
                origin == null ? null : origin.placeName(), origin == null ? null : origin.region(),
                a.getLikesCount(), audioPolicy.hasAudio(a),
                a.getPublishedAt() != null ? a.getPublishedAt() : a.getCreatedAt(),
                List.copyOf(Discipline.of(a.getDisciplines())));
    }

    public MusicianDetails toDetails(Artist a) {
        ArtistEnrichment e = a.getEnrichment();
        return new MusicianDetails(a.getId(), a.getSlug(), a.getName(), a.getKind(),
                List.copyOf(Discipline.of(a.getDisciplines())), a.getGender(), a.getTagline(), a.getSummary(),
                a.getDescription(), a.getTextSource(),
                mergedImages(a, e).stream().map(this::toImage).toList(),
                toOrigin(a.getOrigin(), a.getPin()),
                a.getDates() == null ? new LifeDates(null, null, null, null) : a.getDates(),
                orEmpty(a.getGenres()),
                new MusicianDetails.Materials(
                        audioPolicy.playableClips(a.getAudio()).stream().map(MusicianMapper::toClip).toList(),
                        works(a, e).stream().map(this::toWork).toList(),
                        cap(e != null && !orEmpty(e.videos()).isEmpty() ? e.videos() : videosOf(a)),
                        e == null ? List.of() : cap(orEmpty(e.music()).stream()
                                .filter(m -> MusicEmbedIds.isValid(m.provider(), m.kind(), m.externalId())).toList())),
                mergedLinks(a, e).stream()
                        .sorted(Comparator.comparing((Link l) -> l.platform().group()))
                        .map(l -> new MusicianDetails.LinkDto(l.platform(), l.platform().group(), l.url()))
                        .toList(),
                a.getYoutubeChannelUrl(), a.getLikesCount(), audioPolicy.hasAudio(a), a.getUpdatedAt(),
                e == null ? null : e.biography(),
                e == null ? List.of() : cap(e.projects()), e == null ? List.of() : cap(e.products()),
                a.getSource() != null && a.getSource().submitted(), a.getSubmittedBy());
    }

    /**
     * The works uploaded with the submission first (D-165; nothing replaces them), then the enrichment's when it has
     * any, else the artist's own; at most {@link #MAX_WORKS}.
     */
    private static List<Work> works(Artist a, ArtistEnrichment e) {
        List<Work> own = orEmpty(a.getWorks());
        List<Work> works = new ArrayList<>(own.stream().filter(Work::uploaded).toList());
        if (e != null && !orEmpty(e.works()).isEmpty()) {
            works.addAll(e.works());
        } else {
            own.stream().filter(w -> !w.uploaded()).forEach(works::add);
        }
        return cap(works, MAX_WORKS);
    }

    /** A stored work picture gets its public URLs (the keys stay on the server, {@code uploaded} says it is ours). */
    private Work toWork(Work w) {
        WorkImage image = w.image();
        if (image == null || image.key() == null) {
            return w;
        }
        String url = storage.publicUrl(image.key());
        String thumb = image.thumbKey() == null ? url : storage.publicUrl(image.thumbKey());
        return new Work(w.title(), w.year(), w.type(), w.url(),
                new WorkImage(url, thumb, image.credit(), image.key(), image.thumbKey()), w.clipId());
    }

    /** Wikipedia photos first (the first stays the pin portrait), then enrichment photos without duplicates. */
    private static List<ImageAsset> mergedImages(Artist a, ArtistEnrichment e) {
        List<ImageAsset> result = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (ImageAsset i : orEmpty(a.getImages())) {
            result.add(i);
            seen.addAll(imageKeys(i));
        }
        for (ImageAsset i : e == null ? List.<ImageAsset>of() : orEmpty(e.images())) {
            List<String> keys = imageKeys(i);
            if (keys.stream().noneMatch(seen::contains)) {
                result.add(i);
                seen.addAll(keys);
            }
        }
        return cap(result);
    }

    private static List<String> imageKeys(ImageAsset i) {
        List<String> keys = new ArrayList<>(2);
        if (i.credit() != null && i.credit().sourceUrl() != null) {
            keys.add(i.credit().sourceUrl());
        }
        if (i.url() != null) {
            keys.add(i.url());
        }
        return keys;
    }

    /** Union of Wikipedia and enrichment links, deduplicated by normalized URL, at most {@link #MAX_ITEMS}. */
    private static List<Link> mergedLinks(Artist a, ArtistEnrichment e) {
        List<Link> result = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        List<Link> all = new ArrayList<>(orEmpty(a.getLinks()));
        if (e != null) {
            all.addAll(orEmpty(e.links()));
        }
        for (Link l : all) {
            if (result.size() < MAX_ITEMS && seen.add(normalizeUrl(l.url()))) {
                result.add(l);
            }
        }
        return result;
    }

    /** Lower-case host without {@code www.}, scheme ignored, no trailing slash; path case is kept. */
    static String normalizeUrl(String url) {
        String s = url.trim().replaceFirst("(?i)^https?://", "");
        int slash = s.indexOf('/');
        String host = (slash < 0 ? s : s.substring(0, slash)).toLowerCase();
        String rest = slash < 0 ? "" : s.substring(slash);
        if (host.startsWith("www.")) {
            host = host.substring(4);
        }
        while (rest.endsWith("/")) {
            rest = rest.substring(0, rest.length() - 1);
        }
        return host + rest;
    }

    private static <T> List<T> cap(List<T> list) {
        return cap(list, MAX_ITEMS);
    }

    private static <T> List<T> cap(List<T> list, int max) {
        List<T> l = orEmpty(list);
        return l.size() > max ? l.subList(0, max) : l;
    }

    private MusicianDetails.Image toImage(ImageAsset i) {
        String url = i.key() != null ? storage.publicUrl(i.key()) : i.url();
        String thumb = thumbOf(i);
        return new MusicianDetails.Image(url, thumb != null ? thumb : url, i.alt(), i.credit());
    }

    private String thumbOf(ImageAsset i) {
        return ImageUrls.thumb(i, storage);
    }

    private static MusicianDetails.OriginDto toOrigin(Origin o, GeoJsonPoint pin) {
        if (o == null || pin == null) {
            return null;
        }
        return new MusicianDetails.OriginDto(o.placeId(), o.placeName(), o.region(), o.region().uaName(), o.basis(),
                o.precision(), pin.getY(), pin.getX());
    }

    private static MusicianDetails.ClipSummary toClip(AudioClip c) {
        return new MusicianDetails.ClipSummary(c.clipId(), c.title(), c.source(), c.durationSec(), c.externalUrl());
    }

    private static List<Video> videosOf(Artist a) {
        return hasVideos(a) ? a.getVideos() : YoutubeVideos.fromLinks(a.getLinks(), a.getName());
    }

    private static boolean hasVideos(Artist a) {
        return a.getVideos() != null && !a.getVideos().isEmpty();
    }

    private static <T> List<T> orEmpty(List<T> list) {
        return list == null ? List.of() : list;
    }
}
