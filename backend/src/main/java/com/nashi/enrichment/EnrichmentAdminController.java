package com.nashi.enrichment;

import com.nashi.api.FieldViolation;
import com.nashi.api.ValidationFailedException;
import io.swagger.v3.oas.annotations.Operation;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.ArrayList;
import java.util.List;

/**
 * The admin API of the enrichment scraper ({@code /api/v2/admin/enrichment/artists}, D-74). {@link AdminWebConfig}
 * guards it before any of these methods run (token, body limit). No {@code consumes} on the {@code PUT}: a wrong
 * content type is then reported after the token check, so without the token nothing tells that the API exists.
 */
@RestController
@RequestMapping("/api/v2/admin/enrichment/artists")
public class EnrichmentAdminController {

    static final int MAX_SIZE = 1000;

    private final EnrichmentService service;
    private final EnrichmentValidator validator;

    public EnrichmentAdminController(EnrichmentService service, EnrichmentValidator validator) {
        this.service = service;
        this.validator = validator;
    }

    @Operation(operationId = "listEnrichmentTargets", summary = "Митці для збагачення")
    @GetMapping
    public EnrichmentTarget.Page list(@RequestParam(name = "page", defaultValue = "0") int page,
                                      @RequestParam(name = "size", defaultValue = "500") int size) {
        List<FieldViolation> errors = new ArrayList<>();
        if (page < 0) {
            errors.add(new FieldViolation("page", "Не менше 0"));
        }
        if (size < 1 || size > MAX_SIZE) {
            errors.add(new FieldViolation("size", "Від 1 до " + MAX_SIZE));
        }
        if (!errors.isEmpty()) {
            throw new ValidationFailedException(errors);
        }
        return service.targets(page, size);
    }

    @Operation(operationId = "putArtistEnrichment", summary = "Записати збагачення митця")
    @PutMapping("/{id}")
    public EnrichmentResult put(@PathVariable("id") String id, @RequestBody EnrichmentInput input) {
        List<FieldViolation> errors = validator.validate(input);
        if (!errors.isEmpty()) {
            throw new ValidationFailedException(errors);
        }
        return service.apply(id, input);
    }

    @Operation(operationId = "deleteArtistEnrichment", summary = "Прибрати збагачення митця")
    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable("id") String id) {
        service.remove(id);
    }
}
