package com.nashi.media;

import com.nashi.artist.Artist;
import com.nashi.artist.ImageAsset;
import com.nashi.enrichment.ArtistEnrichment;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class ImageUrlsTest {

    private static final String DEEZER = "https://cdn-images.dzcdn.net/images/artist/74cd2b569722b663ad2bb2156ca299b7/";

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

    private static Artist withPortrait(ImageAsset portrait) {
        return Artist.builder().id("1").images(List.of(portrait)).build();
    }

    private static Artist enrichedOnly(ImageAsset portrait) {
        return Artist.builder().id("1").enrichment(new ArtistEnrichment(null, null, null, List.of(portrait), null,
                null, null, null, null, null, null)).build();
    }

    @Test
    void theStoredAvatarWins() {
        ImageAsset stored = new ImageAsset("artists/1/0.jpg", null, "artists/1/0-thumb.jpg", null, "alt", null,
                "artists/1/0-thumb_a96.jpg");

        assertThat(ImageUrls.portraitAvatar(withPortrait(stored), storage))
                .isEqualTo("https://cdn.test/artists/1/0-thumb_a96.jpg");
        assertThat(ImageUrls.portraitAvatar(enrichedOnly(stored), storage))
                .isEqualTo("https://cdn.test/artists/1/0-thumb_a96.jpg");
    }

    @Test
    void theProfileKeepsTheThumbnailOfAPhotoWithAnAvatar() {
        ImageAsset stored = new ImageAsset("artists/1/0.jpg", null, "artists/1/0-thumb.jpg", null, "alt", null,
                "artists/1/0-thumb_a96.jpg");

        assertThat(ImageUrls.thumb(stored, storage)).isEqualTo("https://cdn.test/artists/1/0-thumb.jpg");
    }

    @Test
    void aDeezerPhotoIsAskedFromItsCdnAt96() {
        ImageAsset linked = new ImageAsset(null, DEEZER + "1000x1000-000000-80-0-0.jpg", null,
                DEEZER + "250x250-000000-80-0-0.jpg", "alt", null);
        ImageAsset urlOnly = new ImageAsset(null, DEEZER + "1000x1000-000000-80-0-0.jpg", null, null, "alt", null);
        ImageAsset cover = new ImageAsset(null, "https://example.org/a.jpg", null,
                "https://cdn-images.dzcdn.net/images/cover/09d6780b9c51839cacac686731bdda17/500x500-000000-80-0-0.jpg",
                "alt", null);

        assertThat(ImageUrls.portraitAvatar(withPortrait(linked), storage))
                .isEqualTo(DEEZER + "96x96-000000-80-0-0.jpg");
        assertThat(ImageUrls.portraitAvatar(enrichedOnly(urlOnly), storage))
                .isEqualTo(DEEZER + "96x96-000000-80-0-0.jpg");
        assertThat(ImageUrls.portraitAvatar(withPortrait(cover), storage)).isEqualTo(
                "https://cdn-images.dzcdn.net/images/cover/09d6780b9c51839cacac686731bdda17/96x96-000000-80-0-0.jpg");
    }

    @Test
    void anAvatarKeyWinsOverDeezer() {
        ImageAsset both = new ImageAsset(null, DEEZER + "1000x1000-000000-80-0-0.jpg", null,
                DEEZER + "250x250-000000-80-0-0.jpg", "alt", null, "artists/1/x_a96.jpg");

        assertThat(ImageUrls.portraitAvatar(withPortrait(both), storage))
                .isEqualTo("https://cdn.test/artists/1/x_a96.jpg");
    }

    @Test
    void urlsThatOnlyLookLikeDeezerAreNotRewritten() {
        for (String url : List.of(
                "https://cdn-images.dzcdn.net/images/artist/x/1000x1000.jpg",
                "https://evil.example/images/artist/74cd2b569722b663ad2bb2156ca299b7/250x250-000000-80-0-0.jpg",
                "https://cdn-images.dzcdn.net.evil.example/images/artist/74cd/250x250-000000-80-0-0.jpg",
                "http://cdn-images.dzcdn.net/images/artist/74cd/250x250-000000-80-0-0.jpg",
                DEEZER + "250x250-000000-80-0-0.jpg?x=1")) {
            ImageAsset external = new ImageAsset(null, url, null, url, "alt", null);
            assertThat(ImageUrls.portraitAvatar(withPortrait(external), storage)).as(url).isEqualTo(url);
        }
    }

    @Test
    void withoutAnAvatarTheStoredThumbnailElseTheExternalOne() {
        ImageAsset stored = new ImageAsset("artists/1/0.jpg", "https://upload.wikimedia.org/a.jpg",
                "artists/1/0-thumb.jpg", "https://upload.wikimedia.org/thumb/a.jpg", "alt", null);
        ImageAsset commons = new ImageAsset(null, "https://upload.wikimedia.org/a.jpg", null,
                "https://upload.wikimedia.org/thumb/a.jpg", "alt", null);

        assertThat(ImageUrls.portraitAvatar(withPortrait(stored), storage))
                .isEqualTo("https://cdn.test/artists/1/0-thumb.jpg");
        assertThat(ImageUrls.portraitAvatar(withPortrait(commons), storage))
                .isEqualTo("https://upload.wikimedia.org/thumb/a.jpg");
        assertThat(ImageUrls.portraitAvatar(Artist.builder().id("1").build(), storage)).isNull();
    }

    @Test
    void theWikipediaPortraitWinsOverAnEnrichmentAvatar() {
        ImageAsset commons = new ImageAsset(null, "https://upload.wikimedia.org/a.jpg", null,
                "https://upload.wikimedia.org/thumb/a.jpg", "alt", null);
        ImageAsset enriched = new ImageAsset("artists/1/e.jpg", null, "artists/1/e-thumb.jpg", null, "alt", null,
                "artists/1/e-thumb_a96.jpg");
        Artist both = Artist.builder().id("1").images(List.of(commons)).enrichment(new ArtistEnrichment(null, null,
                null, List.of(enriched), null, null, null, null, null, null, null)).build();

        assertThat(ImageUrls.portraitAvatar(both, storage)).isEqualTo("https://upload.wikimedia.org/thumb/a.jpg");
    }

    @Test
    void deezerRewriteIsNullForOtherUrls() {
        assertThat(ImageUrls.deezerAvatar(null)).isNull();
        assertThat(ImageUrls.deezerAvatar("https://upload.wikimedia.org/a.jpg")).isNull();
    }
}
