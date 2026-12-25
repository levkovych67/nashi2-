package com.nashi.seo;

import io.swagger.v3.oas.annotations.Hidden;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

import com.nashi.api.ConditionalGet;

/**
 * {@code GET /sitemap.xml}, routed here by nginx. Always {@code application/xml;charset=UTF-8}, whatever the
 * {@code Accept} header says, so {@code produces} is deliberately not set on the mapping.
 */
@Hidden
@RestController
public class SitemapController {

    private static final MediaType XML_UTF8 = MediaType.parseMediaType("application/xml;charset=UTF-8");

    private final SitemapService service;

    public SitemapController(SitemapService service) {
        this.service = service;
    }

    @GetMapping("/sitemap.xml")
    public ResponseEntity<String> sitemap(@RequestHeader(value = "If-None-Match", required = false) String ifNoneMatch) {
        SitemapService.Sitemap sitemap = service.build();
        ResponseEntity<String> conditional = ConditionalGet.respond(sitemap.version(), ifNoneMatch, sitemap::xml);
        // ConditionalGet sets no Content-Type, so the result is copied into a response that has one.
        return ResponseEntity.status(conditional.getStatusCode())
                .headers(conditional.getHeaders())
                .contentType(XML_UTF8)
                .body(conditional.getBody());
    }
}
