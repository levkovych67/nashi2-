package com.nashi.api;

import org.springframework.http.HttpStatus;

/**
 * 401 {@code UNAUTHORIZED}: an admin request without the bearer token or with another one. The response carries
 * {@code WWW-Authenticate: Bearer}; the detail never says what was wrong with the token.
 */
public class UnauthorizedException extends ApiException {

    public UnauthorizedException() {
        super("Потрібен правильний токен доступу");
    }

    @Override
    public HttpStatus status() {
        return HttpStatus.UNAUTHORIZED;
    }

    @Override
    public String code() {
        return "UNAUTHORIZED";
    }
}
