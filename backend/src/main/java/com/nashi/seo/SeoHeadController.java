package com.nashi.seo;

import io.swagger.v3.oas.annotations.Hidden;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

/**
 * {@code GET /internal/seo/head}: the {@code <head>} fragment nginx includes into the page through SSI. The path comes
 * in the {@code X-Seo-Path} header ({@code $request_uri}). Always {@code 200}: a failure while building the fragment
 * gives an empty body, so the page is served without it, exactly as when the nginx subrequest fails, and an existing
 * page is never marked {@code noindex} by an outage. The not-found fragment comes only from {@link SeoHeadService}.
 */
@Hidden
@RestController
public class SeoHeadController {

    private static final Logger log = LoggerFactory.getLogger(SeoHeadController.class);

    private final SeoHeadService service;
    private final SeoHeadRenderer renderer;

    public SeoHeadController(SeoHeadService service, SeoHeadRenderer renderer) {
        this.service = service;
        this.renderer = renderer;
    }

    @GetMapping(value = "/internal/seo/head", produces = "text/html;charset=UTF-8")
    public ResponseEntity<String> head(@RequestHeader(value = "X-Seo-Path", required = false) String path) {
        try {
            return ResponseEntity.ok(renderer.render(service.headFor(path)));
        } catch (RuntimeException e) {
            log.warn("SEO head fragment failed for path {}: {}", path, e.getClass().getName());
            return ResponseEntity.ok("");
        }
    }
}
