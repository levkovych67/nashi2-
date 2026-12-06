package com.nashi.api;

import org.springframework.http.HttpStatus;

import java.util.List;

/**
 * 415 {@code UNSUPPORTED_MEDIA_TYPE} for one uploaded file (a photo of the old form, contract 2.10, or a file of
 * {@code POST /uploads}); {@code errors[]} names its field ({@code images[2]}, {@code file}) with a message listing the
 * accepted formats.
 */
public class UnsupportedMediaException extends ApiException {

    static final String IMAGES_ONLY = "Підтримуються лише JPEG, PNG і WebP";

    private final String field;
    private final String hint;

    public UnsupportedMediaException(String field) {
        this(field, IMAGES_ONLY);
    }

    /** @param hint for {@code errors[0].message}: what is accepted instead */
    public UnsupportedMediaException(String field, String hint) {
        super("Формат файлу не підтримується");
        this.field = field;
        this.hint = hint;
    }

    public String field() {
        return field;
    }

    @Override
    public HttpStatus status() {
        return HttpStatus.UNSUPPORTED_MEDIA_TYPE;
    }

    @Override
    public String code() {
        return "UNSUPPORTED_MEDIA_TYPE";
    }

    @Override
    public List<FieldViolation> errors() {
        return List.of(new FieldViolation(field, hint));
    }
}
