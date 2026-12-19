package com.nashi.seo;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.nashi.api.NotFoundException;
import com.nashi.artist.LinkGroup;
import com.nashi.artist.LinkPlatform;
import com.nashi.artist.MusicianKind;
import com.nashi.config.NashiProperties;
import com.nashi.musician.MusicianDetails;
import com.nashi.musician.MusicianQueryService;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class SeoHeadServiceTest {

    private static final String SITE = "https://nashi.now";
    private static final String HOME_DESCRIPTION =
            "Інтерактивна карта українських митців за місцем походження: музиканти, художники, актори, письменники та інші.";
    private static final String NOT_FOUND_TITLE = "Сторінку не знайдено — Наші";

    private final SeoTexts texts = new SeoTexts();
    private MusicianQueryService musicians;
    private SeoHeadService service;

    @BeforeEach
    void setUp() {
        musicians = mock(MusicianQueryService.class);
        service = new SeoHeadService(texts, musicians, properties(SITE));
    }

    private static NashiProperties properties(String siteBaseUrl) {
        return new NashiProperties(null, null, null, null, null, null, null, null, null, siteBaseUrl);
    }

    private static MusicianDetails musician(String slug, String name, MusicianKind kind, String tagline, String summary,
                                            String description, List<MusicianDetails.Image> images,
                                            MusicianDetails.OriginDto origin, List<String> genres,
                                            List<MusicianDetails.LinkDto> links) {
        return new MusicianDetails("id-" + slug, slug, name, kind, List.of(), null, tagline, summary, description, null,
                images, origin, null, genres, null, links, null, 0, false, null, null, null, null, false, null);
    }

    private static MusicianDetails plain(String slug, String summary, String description, String tagline) {
        return musician(slug, "Гурт", MusicianKind.PERSON, tagline, summary, description, List.of(), null, List.of(),
                List.of());
    }

    private void assertNotFound(SeoHead head) {
        assertThat(head.title()).isEqualTo(NOT_FOUND_TITLE);
        assertThat(head.description()).isEqualTo(HOME_DESCRIPTION);
        assertThat(head.noindex()).isTrue();
        assertThat(head.canonical()).isNull();
        assertThat(head.ogUrl()).isNull();
        assertThat(head.jsonLd()).isNull();
        assertThat(head.ogImage()).isEqualTo(SITE + "/og/og-default.jpg");
        assertThat(head.ogImageWidth()).isEqualTo(1200);
        assertThat(head.ogImageHeight()).isEqualTo(630);
        assertThat(head.ogImageAlt()).isEqualTo(texts.imageAlt("og-default"));
    }

    @Test
    void aboutWithTrailingSlashAndQueryHasCleanCanonical() {
        SeoHead head = service.headFor("/about/?ref=tg");

        assertThat(head.canonical()).isEqualTo("https://nashi.now/about");
        assertThat(head.ogUrl()).isEqualTo("https://nashi.now/about");
        assertThat(head.noindex()).isFalse();
        assertThat(head.jsonLd()).isNull();
    }

    @Test
    void aboutQueryWithMarkupDoesNotThrow() {
        assertThat(service.headFor("/about?a=1&b=<x>").canonical()).isEqualTo("https://nashi.now/about");
    }

    @Test
    void aboutFragmentIsDropped() {
        assertThat(service.headFor("/about#top").canonical()).isEqualTo("https://nashi.now/about");
    }

    @Test
    void aboutTextsAndPreviewImage() {
        SeoHead head = service.headFor("/about");

        assertThat(head.title()).isEqualTo("Про проєкт — Наші");
        assertThat(head.description()).isEqualTo(Descriptions.shorten(texts.description("about")));
        assertThat(head.description()).hasSizeLessThanOrEqualTo(160).endsWith("…");
        assertThat(head.ogImage()).isEqualTo("https://nashi.now/og/og-about.jpg");
        assertThat(head.ogImageWidth()).isEqualTo(1200);
        assertThat(head.ogImageHeight()).isEqualTo(630);
        assertThat(head.ogImageAlt()).isEqualTo(texts.imageAlt("og-about"));
    }

    @Test
    void homeWithDeepLinkQueryIsTheHomePageWithWebSiteJsonLd() {
        SeoHead head = service.headFor("/?musician=x");

        assertThat(head.title()).isEqualTo("Наші — карта українських митців");
        assertThat(head.description()).isEqualTo(HOME_DESCRIPTION);
        assertThat(head.canonical()).isEqualTo("https://nashi.now/");
        assertThat(head.ogUrl()).isEqualTo("https://nashi.now/");
        assertThat(head.noindex()).isFalse();
        assertThat(head.ogImage()).isEqualTo("https://nashi.now/og/og-default.jpg");
        assertThat(head.ogImageWidth()).isEqualTo(1200);
        assertThat(head.ogImageHeight()).isEqualTo(630);
        assertThat(head.ogImageAlt()).isEqualTo(texts.imageAlt("og-default"));
        assertThat(head.jsonLd()).containsExactly(
                Map.entry("@context", "https://schema.org"),
                Map.entry("@type", "WebSite"),
                Map.entry("name", "Наші"),
                Map.entry("url", "https://nashi.now/"),
                Map.entry("inLanguage", "uk"));
    }

    @Test
    void suggestIsNoindexWithoutCanonicalButWithOgUrl() {
        SeoHead head = service.headFor("/suggest");

        assertThat(head.title()).isEqualTo("Запропонувати митця — Наші");
        assertThat(head.description()).isEqualTo("Додайте митця до карти України.");
        assertThat(head.noindex()).isTrue();
        assertThat(head.canonical()).isNull();
        assertThat(head.ogUrl()).isEqualTo("https://nashi.now/suggest");
        assertThat(head.ogImage()).endsWith("/og/og-suggest.jpg");
        assertThat(head.ogImageWidth()).isEqualTo(1200);
        assertThat(head.ogImageHeight()).isEqualTo(630);
        assertThat(head.ogImageAlt()).isEqualTo(texts.imageAlt("og-suggest"));
        assertThat(head.jsonLd()).isNull();
    }

    @Test
    void bandWithOriginAndLinksIsMusicGroup() {
        when(musicians.details("band-a")).thenReturn(musician("band-a", "Гурт А", MusicianKind.BAND, null,
                "Про гурт", null, List.of(), new MusicianDetails.OriginDto("p1", "Львів", null, null, null, null, 49.8, 24.0),
                List.of("rock", "folk"),
                List.of(new MusicianDetails.LinkDto(LinkPlatform.WEBSITE, LinkGroup.REFERENCE, "https://a.example"),
                        new MusicianDetails.LinkDto(LinkPlatform.INSTAGRAM, LinkGroup.SOCIAL, "https://i.example/a"))));

        SeoHead head = service.headFor("/m/band-a");

        assertThat(head.title()).isEqualTo("Гурт А — Наші");
        assertThat(head.description()).isEqualTo("Про гурт");
        assertThat(head.canonical()).isEqualTo("https://nashi.now/m/band-a");
        assertThat(head.ogUrl()).isEqualTo("https://nashi.now/m/band-a");
        assertThat(head.noindex()).isFalse();
        assertThat(head.jsonLd()).containsExactly(
                Map.entry("@context", "https://schema.org"),
                Map.entry("@type", "MusicGroup"),
                Map.entry("name", "Гурт А"),
                Map.entry("url", "https://nashi.now/m/band-a"),
                Map.entry("description", "Про гурт"),
                Map.entry("genre", List.of("rock", "folk")),
                Map.entry("sameAs", List.of("https://a.example", "https://i.example/a")),
                Map.entry("foundingLocation", Map.of("@type", "Place", "name", "Львів")));
    }

    @Test
    void personWithoutOriginAndPhotoHasNoBirthPlaceAndFallsBackToDefaultImage() {
        when(musicians.details("person-x")).thenReturn(musician("person-x", "Іван", MusicianKind.PERSON, null, "Опис",
                null, List.of(), null, List.of(), List.of()));

        SeoHead head = service.headFor("/m/person-x");

        assertThat(head.jsonLd()).containsEntry("@type", "Person")
                .doesNotContainKeys("birthPlace", "foundingLocation", "image", "genre", "sameAs");
        assertThat(head.ogImage()).isEqualTo("https://nashi.now/og/og-default.jpg");
        assertThat(head.ogImageWidth()).isEqualTo(1200);
        assertThat(head.ogImageHeight()).isEqualTo(630);
        assertThat(head.ogImageAlt()).isEqualTo(texts.imageAlt("og-default"));
    }

    @Test
    void personWithOriginHasBirthPlace() {
        when(musicians.details("person-y")).thenReturn(musician("person-y", "Марія", MusicianKind.PERSON, null, "Опис",
                null, List.of(), new MusicianDetails.OriginDto("p2", "Київ", null, null, null, null, 50.4, 30.5),
                List.of(), List.of()));

        assertThat(service.headFor("/m/person-y").jsonLd())
                .containsEntry("birthPlace", Map.of("@type", "Place", "name", "Київ"))
                .doesNotContainKey("foundingLocation");
    }

    @Test
    void musicianPhotoIsOgImageWithoutDimensionsAndGoesIntoJsonLd() {
        String photo = "https://nashi.now/s3/nashi-v2/artists/X/0.jpg";
        when(musicians.details("with-photo")).thenReturn(musician("with-photo", "Фотогенік", MusicianKind.PERSON, null,
                "Опис", null,
                List.of(new MusicianDetails.Image(photo, "https://t.example/0.jpg", null, null),
                        new MusicianDetails.Image("https://nashi.now/s3/other.jpg", null, null, null)),
                null, List.of(), List.of()));

        SeoHead head = service.headFor("/m/with-photo");

        assertThat(head.ogImage()).isEqualTo(photo);
        assertThat(head.ogImageWidth()).isNull();
        assertThat(head.ogImageHeight()).isNull();
        assertThat(head.ogImageAlt()).isNull();
        assertThat(head.jsonLd()).containsEntry("image", photo);
    }

    @Test
    void invalidSlugsAreNotFoundWithoutAskingTheDatabase() {
        assertNotFound(service.headFor("/m/%D0%BE%D0%BA"));
        assertNotFound(service.headFor("/m/A_B"));
        assertNotFound(service.headFor("/m/%3Cscript%3E"));
        assertNotFound(service.headFor("/m/"));
        assertNotFound(service.headFor("/m/" + "a".repeat(201)));

        verify(musicians, never()).details(anyString());
    }

    @Test
    void slugOf200CharactersIsLookedUp() {
        String slug = "a".repeat(200);
        when(musicians.details(slug)).thenReturn(plain(slug, "Опис", null, null));

        assertThat(service.headFor("/m/" + slug).canonical()).isEqualTo(SITE + "/m/" + slug);
    }

    @Test
    void missingMusicianIsNotFound() {
        when(musicians.details("ghost")).thenThrow(new NotFoundException("musician"));

        assertNotFound(service.headFor("/m/ghost"));
    }

    @Test
    void otherFailuresPropagate() {
        when(musicians.details("boom")).thenThrow(new IllegalStateException("mongo is down"));

        assertThatThrownBy(() -> service.headFor("/m/boom")).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void pathsOutsideTheRoutesAreNotFound() {
        assertNotFound(service.headFor("/m/a/b"));
        assertNotFound(service.headFor("/xyz"));
        assertNotFound(service.headFor("/about/x"));
        assertNotFound(service.headFor(null));
        assertNotFound(service.headFor(""));

        verify(musicians, never()).details(anyString());
    }

    @Test
    void brokenPercentEncodingIsNotFoundWithoutException() {
        assertNotFound(service.headFor("/m/%zz"));
        assertNotFound(service.headFor("/a%"));

        verify(musicians, never()).details(anyString());
    }

    @Test
    void encodedRouteIsDecoded() {
        assertThat(service.headFor("/%61bout").canonical()).isEqualTo("https://nashi.now/about");
    }

    @Test
    void musicianPathWithTrailingSlashAndQueryIsLookedUp() {
        when(musicians.details("band-a")).thenReturn(plain("band-a", "Опис", null, null));

        assertThat(service.headFor("/m/band-a/?utm=1").canonical()).isEqualTo("https://nashi.now/m/band-a");
    }

    @Test
    void canonicalComesFromTheSlugOfTheResponse() {
        when(musicians.details("old-slug")).thenReturn(plain("new-slug", "Опис", null, null));

        assertThat(service.headFor("/m/old-slug").canonical()).isEqualTo("https://nashi.now/m/new-slug");
    }

    @Test
    void descriptionPrefersSummary() {
        when(musicians.details("m1")).thenReturn(plain("m1", "саммарі", "опис", "слоган"));

        assertThat(service.headFor("/m/m1").description()).isEqualTo("саммарі");
    }

    @Test
    void descriptionFallsBackToDescriptionWhenSummaryIsNull() {
        when(musicians.details("m1")).thenReturn(plain("m1", null, "опис", "слоган"));

        assertThat(service.headFor("/m/m1").description()).isEqualTo("опис");
    }

    @Test
    void descriptionFallsBackToDescriptionWhenSummaryIsBlank() {
        when(musicians.details("m1")).thenReturn(plain("m1", "  ", "опис", "слоган"));

        assertThat(service.headFor("/m/m1").description()).isEqualTo("опис");
    }

    @Test
    void descriptionFallsBackToDescriptionWhenSummaryIsOnlyNbspAndTabs() {
        when(musicians.details("m1")).thenReturn(plain("m1", "\u00A0\t\n", "опис", null));

        assertThat(service.headFor("/m/m1").description()).isEqualTo("опис");
    }

    @Test
    void descriptionFallsBackToTagline() {
        when(musicians.details("m1")).thenReturn(plain("m1", null, " ", "слоган"));

        assertThat(service.headFor("/m/m1").description()).isEqualTo("слоган");
    }

    @Test
    void descriptionFallsBackToHomeWhenAllThreeAreNull() {
        when(musicians.details("m1")).thenReturn(plain("m1", null, null, null));

        SeoHead head = service.headFor("/m/m1");

        assertThat(head.description()).isEqualTo(HOME_DESCRIPTION);
        assertThat(head.jsonLd()).containsEntry("description", HOME_DESCRIPTION);
    }

    @Test
    void descriptionFallsBackToHomeWhenAllThreeAreBlank() {
        when(musicians.details("m1")).thenReturn(plain("m1", "", " ", "\u00A0"));

        assertThat(service.headFor("/m/m1").description()).isEqualTo(HOME_DESCRIPTION);
    }

    @Test
    void longDescriptionIsShortenedInMetaAndJsonLd() {
        String longText = "слово ".repeat(80);
        when(musicians.details("m1")).thenReturn(plain("m1", longText, null, null));

        SeoHead head = service.headFor("/m/m1");

        assertThat(head.description()).isEqualTo(Descriptions.shorten(longText)).endsWith("…")
                .hasSizeLessThanOrEqualTo(160);
        assertThat(head.jsonLd()).containsEntry("description", head.description());
    }

    @Test
    void trailingSlashOfTheSiteBaseUrlDoesNotDoubleUpInUrls() {
        SeoHeadService slashed = new SeoHeadService(texts, musicians, properties(SITE + "/"));
        when(musicians.details("m1")).thenReturn(plain("m1", "Опис", null, null));

        assertThat(slashed.headFor("/").canonical()).isEqualTo("https://nashi.now/");
        assertThat(slashed.headFor("/about").canonical()).isEqualTo("https://nashi.now/about");
        assertThat(slashed.headFor("/m/m1").canonical()).isEqualTo("https://nashi.now/m/m1");
        assertThat(slashed.headFor("/about").ogImage()).isEqualTo("https://nashi.now/og/og-about.jpg");
    }
}
