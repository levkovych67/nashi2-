package com.nashi.enrichment;

import com.nashi.api.FieldViolation;
import com.nashi.artist.ImageCredit;
import com.nashi.artist.LinkPlatform;
import com.nashi.artist.Video;
import com.nashi.artist.Work;
import com.nashi.artist.WorkImage;
import com.nashi.artist.WorkType;
import com.nashi.enrichment.EnrichmentInput.BiographyInput;
import com.nashi.enrichment.EnrichmentInput.ImageInput;
import com.nashi.enrichment.EnrichmentInput.LinkInput;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.function.Function;

import static org.assertj.core.api.Assertions.assertThat;

class EnrichmentValidatorTest {

    static final String HASH = "a".repeat(64);

    private final EnrichmentValidator validator = new EnrichmentValidator();

    /** A valid input with one item of every kind; tests change one part through {@link Builder}. */
    static Builder valid() {
        return new Builder();
    }

    static ImageInput image() {
        return new ImageInput("https://upload.wikimedia.org/wikipedia/commons/a/a1/Band.jpg", null, "Гурт на сцені",
                new ImageCredit("Автор", "CC BY-SA 4.0", "https://creativecommons.org/licenses/by-sa/4.0/",
                        "https://commons.wikimedia.org/wiki/File:Band.jpg"), true);
    }

    private List<String> fields(EnrichmentInput in) {
        return validator.validate(in).stream().map(FieldViolation::field).toList();
    }

    private static <T> List<T> times(int n, T item) {
        return new ArrayList<>(Collections.nCopies(n, item));
    }

    @Test
    void validInputHasNoErrors() {
        assertThat(validator.validate(valid().build())).isEmpty();
        // nothing but the hash: no biography, empty lists
        assertThat(validator.validate(new EnrichmentInput(HASH, null, null, List.of(), List.of(), List.of(),
                List.of(), List.of(), List.of(), List.of()))).isEmpty();
    }

    @Test
    void twentyOneItemsOfAnyKindAreRejectedWithTheirField() {
        Builder b = valid();
        assertThat(fields(b.images(times(21, image())).build())).containsExactly("images");
        assertThat(fields(valid().works(times(100, b.works.get(0))).build())).isEmpty();
        assertThat(fields(valid().works(times(101, b.works.get(0))).build())).containsExactly("works");
        assertThat(fields(valid().videos(times(21, b.videos.get(0))).build())).containsExactly("videos");
        assertThat(fields(valid().music(times(21, b.music.get(0))).build())).containsExactly("music");
        assertThat(fields(valid().projects(times(21, b.projects.get(0))).build())).containsExactly("projects");
        assertThat(fields(valid().products(times(21, b.products.get(0))).build())).containsExactly("products");
        assertThat(fields(valid().links(times(21, b.links.get(0))).build())).containsExactly("links");
        assertThat(fields(valid().biography(bio -> new BiographyInput(bio.paragraphs(),
                times(21, bio.sources().get(0)), bio.license())).build())).containsExactly("biography.sources");
        assertThat(fields(valid().biography(bio -> new BiographyInput(times(31, "Абзац."), bio.sources(),
                bio.license())).build())).containsExactly("biography.paragraphs");
        // twenty is fine
        assertThat(fields(valid().images(times(20, image())).links(times(20, b.links.get(0))).build())).isEmpty();
    }

    @Test
    void paragraphOver2000CharactersIsRejected() {
        EnrichmentInput in = valid().biography(bio -> new BiographyInput(List.of("ж".repeat(2000), "ж".repeat(2001)),
                bio.sources(), bio.license())).build();

        assertThat(fields(in)).containsExactly("biography.paragraphs[1]");
    }

    @Test
    void paragraphsOver20000CharactersTogetherAreRejected() {
        EnrichmentInput in = valid().biography(bio -> new BiographyInput(times(11, "ж".repeat(2000)), bio.sources(),
                bio.license())).build();

        assertThat(validator.validate(in)).extracting(FieldViolation::field).containsExactly("biography.paragraphs");
        assertThat(fields(valid().biography(bio -> new BiographyInput(times(10, "ж".repeat(2000)), bio.sources(),
                bio.license())).build())).isEmpty();
    }

    @Test
    void emptyBiographyOrBlankParagraphIsRejected() {
        assertThat(fields(valid().biography(bio -> new BiographyInput(List.of(), bio.sources(), null)).build()))
                .containsExactly("biography.paragraphs");
        assertThat(fields(valid().biography(bio -> new BiographyInput(List.of("Абзац.", "  "), bio.sources(), null))
                .build())).containsExactly("biography.paragraphs[1]");
    }

    @Test
    void imageUrlMustBeHttps() {
        ImageInput http = new ImageInput("http://upload.wikimedia.org/a.jpg", "http://upload.wikimedia.org/t.jpg",
                "Фото", image().credit(), false);

        assertThat(fields(valid().images(List.of(http)).build()))
                .containsExactly("images[0].url", "images[0].thumbUrl");
    }

    @Test
    void creditSourceUrlIsRequired() {
        ImageInput noSource = new ImageInput(image().url(), null, "Фото",
                new ImageCredit("Автор", "CC BY 4.0", null, null), true);
        ImageInput noCredit = new ImageInput(image().url(), null, "Фото", null, false);

        assertThat(fields(valid().images(List.of(noSource, noCredit)).build()))
                .containsExactly("images[0].credit.sourceUrl", "images[1].credit");
    }

    @Test
    void altIsRequiredAndAtMost200Characters() {
        ImageInput longAlt = new ImageInput(image().url(), null, "а".repeat(201), image().credit(), true);
        ImageInput noAlt = new ImageInput(image().url(), null, null, image().credit(), true);

        assertThat(fields(valid().images(List.of(longAlt, noAlt)).build()))
                .containsExactly("images[0].alt", "images[1].alt");
    }

    @Test
    void musicEmbedMustHaveAValidIdForItsProviderAndKind() {
        MusicEmbed spotifyShort = new MusicEmbed(MusicProvider.SPOTIFY, MusicEmbedKind.ALBUM, "short", null,
                "https://open.spotify.com/album/short");
        MusicEmbed appleArtist = new MusicEmbed(MusicProvider.APPLE_MUSIC, MusicEmbedKind.ARTIST, "1440857781", null,
                "https://music.apple.com/ua/artist/1440857781");
        MusicEmbed noProvider = new MusicEmbed(null, MusicEmbedKind.ALBUM, "1234567", null,
                "https://www.deezer.com/album/1234567");

        assertThat(fields(valid().music(List.of(spotifyShort, appleArtist, noProvider)).build()))
                .containsExactly("music[0].externalId", "music[1].externalId", "music[2].provider");
    }

    @Test
    void youtubeIdMustBeElevenUrlSafeCharacters() {
        List<Video> videos = List.of(new Video("dQw4w9WgXcQ", "Кліп"), new Video("dQw4w9WgXc", "Коротке"),
                new Video("dQw4w9WgXc!", "Знак"), new Video("https://youtu.be/dQw4w9WgXcQ", "Посилання"));

        assertThat(fields(valid().videos(videos).build()))
                .containsExactly("videos[1].youtubeId", "videos[2].youtubeId", "videos[3].youtubeId");
    }

    @Test
    void nullElementsAndRequiredFieldsAreReportedWithTheirPaths() {
        List<Work> works = new ArrayList<>();
        works.add(null);
        works.add(new Work(" ", 2001, null, null));
        List<LinkInput> links = new ArrayList<>();
        links.add(new LinkInput(LinkPlatform.WEBSITE, null));
        links.add(new LinkInput(null, "https://hurt.example"));
        links.add(null);
        EnrichmentInput in = valid().works(works).links(links).images(null).projects(null).build();

        assertThat(fields(in)).containsExactly("images", "works[0]", "works[1].title", "works[1].type",
                "projects", "links[0].url", "links[1].platform", "links[2]");
    }

    @Test
    void aPictureOfAWorkIsAnHttpsLinkWithItsCredit() {
        ImageCredit credit = new ImageCredit("Автор", "Public domain", null,
                "https://commons.wikimedia.org/wiki/File:Painting.jpg");
        List<Work> works = List.of(
                new Work("Картина", 1905, WorkType.PAINTING, null, new WorkImage(
                        "https://upload.wikimedia.org/a/Painting.jpg", null, credit)),
                new Work("Без https", 1906, WorkType.PAINTING, null, new WorkImage(
                        "http://upload.wikimedia.org/a/P.jpg", "ftp://x", credit)),
                new Work("Без авторства", 1907, WorkType.SCULPTURE, null, new WorkImage(
                        "https://upload.wikimedia.org/a/S.jpg", null, null)));

        assertThat(fields(valid().works(works).build()))
                .containsExactly("works[1].image.url", "works[1].image.thumbUrl", "works[2].image.credit");
    }

    @Test
    void urlsMustBeAbsoluteHttp() {
        List<LinkInput> links = List.of(new LinkInput(LinkPlatform.OTHER, "javascript:alert(1)"),
                new LinkInput(LinkPlatform.WEBSITE, "/relative"),
                new LinkInput(LinkPlatform.WEBSITE, "http://hurt.example"),
                new LinkInput(LinkPlatform.WEBSITE, "https://hurt.example/" + "x".repeat(2048)));
        List<Product> products = List.of(new Product("Платівка", ProductKind.RELEASE, 2020, "ftp://shop.example"));

        assertThat(fields(valid().links(links).products(products).build()))
                .containsExactly("products[0].url", "links[0].url", "links[1].url", "links[3].url");
    }

    /**
     * Parity with the scraper (scraper/src/assemble/schema.ts isWireUrl, assemble.ts wireUrl): it sends
     * {@code new URL(raw).href} and drops what is still refused. Raw forms Node's URL accepts are refused here; their
     * normalized forms are accepted.
     */
    @Test
    void rawUrlsNodeAcceptsAreRejectedButTheScrapersNormalizedFormsAreAccepted() {
        String[][] normalized = {
                {"https://океанельзи.укр/", "https://xn--80ajbifhkof0m.xn--j1amh/"},
                {"https://a.com/a b", "https://a.com/a%20b"},
                {"https://a.com/^x", "https://a.com/%5Ex"},
                {"https://a.com/x|y", "https://a.com/x%7Cy"},
                {"https://a.com/?q={x}", "https://a.com/?q=%7Bx%7D"},
                {"https://a.com/`\"<>", "https://a.com/%60%22%3C%3E"},
                {"https://a.com/%41^%7C", "https://a.com/%41%5E%7C"},
        };
        for (String[] pair : normalized) {
            assertThat(EnrichmentValidator.isUrl(pair[0], false)).as(pair[0]).isFalse();
            assertThat(EnrichmentValidator.isUrl(pair[1], false)).as(pair[1]).isTrue();
        }
        // still refused after normalization: the scraper drops these
        for (String raw : new String[] {"https://my_band.example.com/", "https://a.com/%zz", "https://a.com/[x]", "https://a.com/#a#b",
                "https://-a.com/", "https://a.1com/", "https:a.com"}) {
            assertThat(EnrichmentValidator.isUrl(raw, false)).as(raw).isFalse();
        }
        for (String ok : new String[] {"https://a.com/?q=[1]", "https://a1.bandcamp.com", "http://127.0.0.1:8080/x",
                "https://user@a.com:443/шлях?q=a%20b#frag", "https://a.com./"}) {
            assertThat(EnrichmentValidator.isUrl(ok, false)).as(ok).isTrue();
        }
        List<LinkInput> links = List.of(new LinkInput(LinkPlatform.WEBSITE, "https://океанельзи.укр/"),
                new LinkInput(LinkPlatform.WEBSITE, "https://xn--80ajbifhkof0m.xn--j1amh/"));
        assertThat(fields(valid().links(links).build())).containsExactly("links[0].url");
    }

    @Test
    void biographySourceTitleMustNotBeBlank() {
        assertThat(fields(valid().biography(bio -> new BiographyInput(bio.paragraphs(),
                List.of(new BiographySource(" ", "https://uk.wikipedia.org/wiki/Hurt")), bio.license())).build()))
                .containsExactly("biography.sources[0].title");
    }

    @Test
    void contentHashMustBeLowerCaseSha256Hex() {
        for (String bad : new String[] {null, "", "a".repeat(63), "A".repeat(64), "g".repeat(64)}) {
            assertThat(fields(valid().contentHash(bad).build())).as(String.valueOf(bad)).containsExactly("contentHash");
        }
    }

    /** A mutable copy of a valid input. */
    static final class Builder {
        String contentHash = HASH;
        String aiModel = "claude-opus-5-5";
        BiographyInput biography = new BiographyInput(List.of("Перший абзац.", "Другий абзац."),
                List.of(new BiographySource("Вікіпедія", "https://uk.wikipedia.org/wiki/Hurt")), "CC BY-SA 4.0");
        List<ImageInput> images = List.of(image());
        List<Work> works = List.of(new Work("Альбом", 2020, WorkType.ALBUM, "https://hurt.example/album"));
        List<Video> videos = List.of(new Video("dQw4w9WgXcQ", "Кліп"));
        List<MusicEmbed> music = List.of(new MusicEmbed(MusicProvider.SPOTIFY, MusicEmbedKind.ALBUM,
                "4iV5W9uYEdYUVa79Axb7Rh", "Альбом", "https://open.spotify.com/album/4iV5W9uYEdYUVa79Axb7Rh"));
        List<Project> projects = List.of(new Project("Інший гурт", "вокал", "2001–2005", null, null));
        List<Product> products = List.of(
                new Product("Платівка", ProductKind.RELEASE, 2020, "https://hurt.example/shop"));
        List<LinkInput> links = List.of(new LinkInput(LinkPlatform.BANDCAMP, "https://hurt.bandcamp.com"));

        Builder contentHash(String v) {
            contentHash = v;
            return this;
        }

        Builder biography(Function<BiographyInput, BiographyInput> change) {
            biography = change.apply(biography);
            return this;
        }

        Builder images(List<ImageInput> v) {
            images = v;
            return this;
        }

        Builder works(List<Work> v) {
            works = v;
            return this;
        }

        Builder videos(List<Video> v) {
            videos = v;
            return this;
        }

        Builder music(List<MusicEmbed> v) {
            music = v;
            return this;
        }

        Builder projects(List<Project> v) {
            projects = v;
            return this;
        }

        Builder products(List<Product> v) {
            products = v;
            return this;
        }

        Builder links(List<LinkInput> v) {
            links = v;
            return this;
        }

        EnrichmentInput build() {
            return new EnrichmentInput(contentHash, aiModel, biography, images, works, videos, music, projects,
                    products, links);
        }
    }
}
