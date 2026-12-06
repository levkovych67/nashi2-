package com.nashi.api;

import org.springframework.http.HttpStatus;

/** 413 {@code PAYLOAD_TOO_LARGE}: the request as a whole, or one uploaded file, is over the limit. */
public class PayloadTooLargeException extends ApiException {

    static final String DETAIL = "Запит завеликий: зменште кількість або розмір файлів";

    public PayloadTooLargeException() {
        super(DETAIL);
    }

    /** @param detail Ukrainian, safe to show, e.g. «Файл більший за 10 МБ» */
    public PayloadTooLargeException(String detail) {
        super(detail);
    }

    @Override
    public HttpStatus status() {
        return HttpStatus.CONTENT_TOO_LARGE;
    }

    @Override
    public String code() {
        return "PAYLOAD_TOO_LARGE";
    }
}
