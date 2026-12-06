package com.nashi.upload;

import com.nashi.ratelimit.ClientIp;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/**
 * {@code POST /api/v2/uploads} and {@code DELETE /api/v2/uploads/{uploadId}} ({@code docs/02-contracts.md} 2.15,
 * D-160): one file per request, sent as soon as the person picks it; the submission then names it by
 * {@code uploadId}. The rate limit and the size were checked by {@link UploadAdmission} before the body was read.
 */
@RestController
@RequestMapping(UploadController.PATH)
public class UploadController {

    static final String PATH = "/api/v2/uploads";

    private final UploadService service;

    public UploadController(UploadService service) {
        this.service = service;
    }

    @Operation(operationId = "createUpload", summary = "Завантаження одного файла для заявки")
    @ApiResponse(responseCode = "201", description = "Файл прийнято")
    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public UploadAccepted create(@RequestPart("file") MultipartFile file,
                                 @RequestPart("purpose") @Schema(implementation = UploadPurpose.class) String purpose,
                                 HttpServletRequest request) {
        return service.upload(file, purpose, ClientIp.of(request));
    }

    @Operation(operationId = "deleteUpload", summary = "Прибрати завантажений файл")
    @ApiResponse(responseCode = "204", description = "Файлу більше немає (і для невідомого id)")
    @DeleteMapping("/{uploadId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable("uploadId") String uploadId) {
        service.delete(uploadId);
    }
}
