package com.nashi.seo;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

class SeoHeadControllerTest {

    private static final SeoHead HEAD =
            new SeoHead("Заголовок", "Опис", null, false, null, null, null, null, null, null);

    private SeoHeadService service;
    private SeoHeadRenderer renderer;
    private SeoHeadController controller;

    @BeforeEach
    void setUp() {
        service = mock(SeoHeadService.class);
        renderer = mock(SeoHeadRenderer.class);
        controller = new SeoHeadController(service, renderer);
    }

    @Test
    void rendersTheHeadOfTheRequestedPath() {
        when(service.headFor("/about")).thenReturn(HEAD);
        when(renderer.render(HEAD)).thenReturn("<title data-seo>Заголовок</title>");

        ResponseEntity<String> response = controller.head("/about");

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).isEqualTo("<title data-seo>Заголовок</title>");
    }

    @Test
    void serviceFailureGivesAnEmptyFragmentNotANotFoundPage() {
        when(service.headFor("/m/band-a")).thenThrow(new IllegalStateException("mongo is down"));

        ResponseEntity<String> response = controller.head("/m/band-a");

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).isEmpty();
    }

    @Test
    void rendererFailureGivesAnEmptyFragmentNotANotFoundPage() {
        when(service.headFor("/m/band-a")).thenReturn(HEAD);
        when(renderer.render(HEAD)).thenThrow(new IllegalStateException("cannot render"));

        ResponseEntity<String> response = controller.head("/m/band-a");

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).isEmpty();
    }
}
