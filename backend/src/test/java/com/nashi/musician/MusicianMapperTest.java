package com.nashi.musician;

import com.nashi.artist.Artist;
import com.nashi.audio.AudioPolicy;
import com.nashi.artist.AudioClip;
import com.nashi.artist.AudioSource;
import com.nashi.artist.ImageAsset;
import com.nashi.artist.ImageCredit;
import com.nashi.artist.Work;
import com.nashi.artist.WorkType;
import com.nashi.enrichment.*;
import com.nashi.artist.Link;
import com.nashi.artist.LinkPlatform;
import com.nashi.artist.Origin;
import com.nashi.artist.Video;
import com.nashi.artist.OriginBasis;
import com.nashi.artist.PinPrecision;
import com.nashi.geo.Region;
import com.nashi.media.FileStorage;
import org.junit.jupiter.api.Test;
import org.springframework.data.mongodb.core.geo.GeoJsonPoint;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class MusicianMapperTest {

    private final FileStorage storage = new FileStorage() {
        public void put(String key, byte[] bytes, String contentType) {
        }

        public byte[] get(String key) {
            return new byte[0];
        }

        public void copy(String fromKey, String toKey) {
        }

        public void delete(String key) {
        }

        public String publicUrl(String key) {
            return "https://cdn.test/" + key;
        }
    };
    private final MusicianMapper mapper = new MusicianMapper(storage, AudioPolicy.of(true, true, true));

    private static Artist.ArtistBuilder base() {
        return Artist.builder().id("1").slug("s").name("N").likesCount(3);
    }

    @Test
    void thumbPrefersStoredKeyOverExternalUrl() {
        Artist a = base().images(List.of(new ImageAsset("artists/1/a.jpg", "https://ext/a.jpg", "artists/1/a_t.jpg",
                "https://ext/a_t.jpg", "alt", null))).build();

        assertThat(mapper.toListItem(a).thumbUrl()).isEqualTo("https://cdn.test/artists/1/a_t.jpg");
        assertThat(mapper.toDetails(a).images().get(0).url()).isEqualTo("https://cdn.test/artists/1/a.jpg");
    }

    @Test
    void thumbFallsBackToExternalUrlAndIsNullWithoutImages() {
        Artist ext = base().images(List.of(new ImageAsset(null, "https://ext/a.jpg", null, "https://ext/a_t.jpg",
                "alt", null))).build();

        assertThat(mapper.toListItem(ext).thumbUrl()).isEqualTo("https://ext/a_t.jpg");
        assertThat(mapper.toListItem(base().build()).thumbUrl()).isNull();
    }

    @Test
    void thumbFallsBackToTheFirstEnrichmentPhotoWithoutAWikipediaOne() {
        ImageAsset stored = new ImageAsset("artists/1/e.jpg", null, "artists/1/e_t.jpg", null, "alt", null);
        ImageAsset second = new ImageAsset(null, "https://ext/2.jpg", null, "https://ext/2_t.jpg", "alt", null);
        Artist enrichedOnly = base().enrichment(enrichment(List.of(stored, second), List.of(), List.of(), List.of(),
                List.of())).build();
        Artist both = base().images(List.of(new ImageAsset(null, "https://ext/w.jpg", null, "https://ext/w_t.jpg",
                "alt", null))).enrichment(enrichment(List.of(stored), List.of(), List.of(), List.of(), List.of())).build();

        assertThat(mapper.toListItem(enrichedOnly).thumbUrl()).isEqualTo("https://cdn.test/artists/1/e_t.jpg");
        assertThat(mapper.toListItem(both).thumbUrl()).isEqualTo("https://ext/w_t.jpg");
    }

    @Test
    void theListShowsTheAvatarWhileTheProfileKeepsThePhotoAndItsThumbnail() {
        Artist a = base().images(List.of(new ImageAsset("artists/1/a.jpg", null, "artists/1/a_t.jpg", null, "alt",
                null, "artists/1/a_t_a96.jpg"))).build();

        assertThat(mapper.toListItem(a).thumbUrl()).isEqualTo("https://cdn.test/artists/1/a_t_a96.jpg");
        MusicianDetails.Image profile = mapper.toDetails(a).images().get(0);
        assertThat(profile.url()).isEqualTo("https://cdn.test/artists/1/a.jpg");
        assertThat(profile.thumbUrl()).isEqualTo("https://cdn.test/artists/1/a_t.jpg");
    }

    @Test
    void originUsesPinCoordinates() {
        Origin o = new Origin("Q1", "Львів", Region.LVIV, OriginBasis.BIRTH, PinPrecision.CITY,
                new GeoJsonPoint(24.0, 49.8));
        Artist a = base().origin(o).pin(new GeoJsonPoint(24.1, 49.9)).build();

        MusicianDetails.OriginDto origin = mapper.toDetails(a).origin();

        assertThat(origin.lat()).isEqualTo(49.9);
        assertThat(origin.lon()).isEqualTo(24.1);
        assertThat(origin.regionName()).isEqualTo("Львівська область");
    }

    @Test
    void originIsNullWithoutPin() {
        Origin o = new Origin("Q1", "Львів", Region.LVIV, OriginBasis.BIRTH, PinPrecision.CITY, null);

        assertThat(mapper.toDetails(base().origin(o).build()).origin()).isNull();
    }

    @Test
    void linksSortedByGroupThenStored() {
        Artist a = base().links(List.of(
                new Link(LinkPlatform.INSTAGRAM, "https://i"),
                new Link(LinkPlatform.WEBSITE, "https://w"),
                new Link(LinkPlatform.YOUTUBE, "https://y"),
                new Link(LinkPlatform.BANDCAMP, "https://b"),
                new Link(LinkPlatform.SPOTIFY, "https://s"))).build();

        assertThat(mapper.toDetails(a).links()).extracting(MusicianDetails.LinkDto::platform)
                .containsExactly(LinkPlatform.BANDCAMP, LinkPlatform.SPOTIFY, LinkPlatform.YOUTUBE,
                        LinkPlatform.WEBSITE, LinkPlatform.INSTAGRAM);
    }

    @Test
    void clipsHaveNoPlaybackUrl() {
        Artist a = base().audio(List.of(new AudioClip("c1", AudioSource.UPLOAD, null, "k", "https://play", "T", 12,
                "attr", "https://ext"))).build();

        MusicianDetails d = mapper.toDetails(a);

        assertThat(d.hasAudio()).isTrue();
        assertThat(d.materials().clips()).containsExactly(
                new MusicianDetails.ClipSummary("c1", "T", AudioSource.UPLOAD, 12, "https://ext"));
        assertThat(MusicianDetails.ClipSummary.class.getRecordComponents()).extracting("name")
                .doesNotContain("url", "key");
    }

    @Test
    void videosDerivedFromYoutubeLinksWhenNoneStored() {
        Artist a = base().links(List.of(new Link(LinkPlatform.YOUTUBE, "https://youtu.be/aaaaaaaaaaa"),
                new Link(LinkPlatform.YOUTUBE_MUSIC, "https://music.youtube.com/watch?v=bbbbbbbbbbb"))).build();

        assertThat(mapper.toDetails(a).materials().videos())
                .containsExactly(new Video("aaaaaaaaaaa", "N"));
    }

    @Test
    void textSourceNullForSubmission() {
        assertThat(mapper.toDetails(base().build()).textSource()).isNull();
    }

    @Test
    void clipsOfADisabledSourceAreHiddenAndDoNotLightUpHasAudio() {
        MusicianMapper deezerOff = new MusicianMapper(storage, AudioPolicy.of(false, true, true));
        AudioClip deezer = new AudioClip("dz_1", AudioSource.DEEZER, "1", null, null, "D", 30, "a", null);
        AudioClip itunes = new AudioClip("it_1", AudioSource.ITUNES, "2", null, "https://p", "I", 30, "a", null);

        Artist onlyDeezer = base().audio(List.of(deezer)).build();
        assertThat(deezerOff.toListItem(onlyDeezer).hasAudio()).isFalse();
        assertThat(deezerOff.toDetails(onlyDeezer).hasAudio()).isFalse();
        assertThat(deezerOff.toDetails(onlyDeezer).materials().clips()).isEmpty();

        Artist both = base().audio(List.of(deezer, itunes)).build();
        assertThat(deezerOff.toListItem(both).hasAudio()).isTrue();
        assertThat(deezerOff.toDetails(both).materials().clips()).extracting(MusicianDetails.ClipSummary::clipId)
                .containsExactly("it_1");
    }

    private static ArtistEnrichment enrichment(List<ImageAsset> images, List<Work> works, List<Video> videos,
                                               List<MusicEmbed> music, List<Link> links) {
        return new ArtistEnrichment("h", "m", new Biography(List.of("P1"), List.of(new BiographySource("S", "https://s")),
                "CC BY-SA 4.0", "m", Instant.parse("2026-01-01T00:00:00Z")), images, works, videos, music,
                List.of(new Project("Гурт", null, "2000-2005", null, null)),
                List.of(new Product("Альбом", ProductKind.RELEASE, 2020, null)), links, Instant.parse("2026-01-01T00:00:00Z"));
    }

    private static ImageAsset linked(String url, String sourceUrl) {
        return new ImageAsset(null, url, null, url, "alt", new ImageCredit("a", "CC0", null, sourceUrl));
    }

    @Test
    void detailsWithoutEnrichmentKeepCurrentShape() {
        MusicianDetails d = mapper.toDetails(base().build());

        assertThat(d.biography()).isNull();
        assertThat(d.projects()).isEmpty();
        assertThat(d.products()).isEmpty();
        assertThat(d.materials().music()).isEmpty();
        assertThat(d.images()).isEmpty();
        assertThat(d.materials().works()).isEmpty();
    }

    @Test
    void enrichmentImagesFollowWikipediaPortraitWithoutDuplicates() {
        List<ImageAsset> extra = new ArrayList<>();
        extra.add(linked("https://x/dup-url.jpg", "https://commons/dup"));
        for (int i = 0; i < 25; i++) {
            extra.add(linked("https://x/" + i + ".jpg", "https://commons/" + i));
        }
        Artist a = base().images(List.of(linked("https://x/portrait.jpg", "https://commons/dup")))
                .enrichment(enrichment(extra, List.of(), List.of(), List.of(), List.of())).build();

        List<MusicianDetails.Image> images = mapper.toDetails(a).images();

        assertThat(images).hasSize(MusicianMapper.MAX_ITEMS);
        assertThat(images.get(0).url()).isEqualTo("https://x/portrait.jpg");
        assertThat(images).extracting(MusicianDetails.Image::url).doesNotContain("https://x/dup-url.jpg");
        assertThat(images.get(1).url()).isEqualTo("https://x/0.jpg");
    }

    @Test
    void worksGoUpToTheirOwnCapOfAHundredWhileOtherMaterialsStayAtTwenty() {
        List<Work> works = new ArrayList<>();
        List<Video> videos = new ArrayList<>();
        for (int i = 0; i < 120; i++) {
            works.add(new Work("Твір " + i, 1900 + i, WorkType.PAINTING, null));
            videos.add(new Video(String.format("%011d", i), "v" + i));
        }
        Artist a = base().enrichment(enrichment(List.of(), works, videos, List.of(), List.of())).build();

        MusicianDetails d = mapper.toDetails(a);

        assertThat(d.materials().works()).hasSize(MusicianMapper.MAX_WORKS).containsExactlyElementsOf(works.subList(0, 100));
        assertThat(d.materials().videos()).hasSize(MusicianMapper.MAX_ITEMS);
    }

    @Test
    void enrichmentWorksAndVideosReplaceWikipediaOnes() {
        Work w = new Work("Новий", 2020, WorkType.ALBUM, null);
        Artist a = base().works(List.of(new Work("Старий", 2000, WorkType.ALBUM, null)))
                .videos(List.of(new Video("aaaaaaaaaaa", "old")))
                .enrichment(enrichment(List.of(), List.of(w), List.of(new Video("bbbbbbbbbbb", "new")), List.of(),
                        List.of())).build();

        MusicianDetails d = mapper.toDetails(a);

        assertThat(d.materials().works()).containsExactly(w);
        assertThat(d.materials().videos()).containsExactly(new Video("bbbbbbbbbbb", "new"));
    }

    @Test
    void emptyEnrichmentWorksFallBackToWikipedia() {
        Work old = new Work("Старий", 2000, WorkType.ALBUM, null);
        Artist a = base().works(List.of(old)).videos(List.of(new Video("aaaaaaaaaaa", "old")))
                .enrichment(enrichment(List.of(), List.of(), List.of(), List.of(), List.of())).build();

        MusicianDetails d = mapper.toDetails(a);

        assertThat(d.materials().works()).containsExactly(old);
        assertThat(d.materials().videos()).containsExactly(new Video("aaaaaaaaaaa", "old"));
    }

    @Test
    void linksAreUnionDeduplicatedByNormalizedUrlCappedAt20() {
        List<Link> extra = new ArrayList<>();
        extra.add(new Link(LinkPlatform.WEBSITE, "http://www.X.com/a"));
        for (int i = 0; i < 30; i++) {
            extra.add(new Link(LinkPlatform.WEBSITE, "https://site" + i + ".com"));
        }
        Artist a = base().links(List.of(new Link(LinkPlatform.WEBSITE, "https://x.com/a/")))
                .enrichment(enrichment(List.of(), List.of(), List.of(), List.of(), extra)).build();

        List<MusicianDetails.LinkDto> links = mapper.toDetails(a).links();

        assertThat(links).hasSize(MusicianMapper.MAX_ITEMS);
        assertThat(links).filteredOn(l -> l.url().toLowerCase().contains("x.com/a")).hasSize(1);
        assertThat(links.get(0).url()).isEqualTo("https://x.com/a/");
    }

    @Test
    void storedEnrichmentImageUsesStoragePublicUrl() {
        ImageAsset stored = new ImageAsset("artists/1/e.jpg", "https://ext/e.jpg", "artists/1/e_t.jpg", null, "alt", null);
        Artist a = base().enrichment(enrichment(List.of(stored), List.of(), List.of(), List.of(), List.of())).build();

        MusicianDetails.Image img = mapper.toDetails(a).images().get(0);

        assertThat(img.url()).isEqualTo("https://cdn.test/artists/1/e.jpg");
        assertThat(img.thumbUrl()).isEqualTo("https://cdn.test/artists/1/e_t.jpg");
    }

    @Test
    void invalidMusicEmbedIsDropped() {
        MusicEmbed ok = new MusicEmbed(MusicProvider.DEEZER, MusicEmbedKind.ALBUM, "123", null, "https://deezer.com/album/123");
        MusicEmbed bad = new MusicEmbed(MusicProvider.DEEZER, MusicEmbedKind.ALBUM, "\"><script>", null, "https://d");
        Artist a = base().enrichment(enrichment(List.of(), List.of(), List.of(), List.of(bad, ok), List.of())).build();

        MusicianDetails d = mapper.toDetails(a);

        assertThat(d.materials().music()).containsExactly(ok);
        assertThat(d.biography()).isNotNull();
        assertThat(d.projects()).hasSize(1);
        assertThat(d.products()).hasSize(1);
    }

    @Test
    void uploadedWorksGetPublicUrlsAndComeBeforeTheEnrichmentOnes() {
        Work painting = new Work("Степ", 2021, WorkType.PAINTING, null,
                com.nashi.artist.WorkImage.stored("artists/1/w-cc330000.jpg", "artists/1/w-cc330000-thumb.jpg"), null);
        Work song = new Work("Колискова", 2022, WorkType.SONG, null, null, "up_dd440000");
        Work scraped = new Work("Зі збагачення", 2010, WorkType.PAINTING, null);
        Artist a = base().works(List.of(painting, song))
                .enrichment(enrichment(List.of(), List.of(scraped), List.of(), List.of(), List.of())).build();

        List<Work> works = mapper.toDetails(a).materials().works();

        assertThat(works).extracting(Work::title).containsExactly("Степ", "Колискова", "Зі збагачення");
        Work shown = works.get(0);
        assertThat(shown.image().url()).isEqualTo("https://cdn.test/artists/1/w-cc330000.jpg");
        assertThat(shown.image().thumbUrl()).isEqualTo("https://cdn.test/artists/1/w-cc330000-thumb.jpg");
        assertThat(shown.image().uploaded()).isTrue();
        assertThat(shown.image().credit()).isNull();
        assertThat(works.get(1).clipId()).isEqualTo("up_dd440000");
        assertThat(works.get(2).image()).isNull();
    }

    @Test
    void submittedAndWhoSuggested() {
        assertThat(mapper.toDetails(base().source(com.nashi.artist.ArtistSource.SUBMISSION)
                .submittedBy(com.nashi.submission.SubmissionRelation.OTHER).build()))
                .extracting(MusicianDetails::submitted, MusicianDetails::submittedBy)
                .containsExactly(true, com.nashi.submission.SubmissionRelation.OTHER);
        assertThat(mapper.toDetails(base().source(com.nashi.artist.ArtistSource.V1_MIGRATION).build()))
                .extracting(MusicianDetails::submitted, MusicianDetails::submittedBy).containsExactly(true, null);
        assertThat(mapper.toDetails(base().source(com.nashi.artist.ArtistSource.WIKIPEDIA).build()).submitted())
                .isFalse();
        assertThat(mapper.toDetails(base().build()).submitted()).isFalse();
    }
}
