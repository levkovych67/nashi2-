package com.nashi.upload;

import com.nashi.ratelimit.RateLimiter;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/** Puts {@link UploadAdmission} in front of {@code POST /api/v2/uploads}. */
@Configuration
public class UploadWebConfig implements WebMvcConfigurer {

    private final RateLimiter limiter;
    private final UploadService uploads;

    public UploadWebConfig(RateLimiter limiter, UploadService uploads) {
        this.limiter = limiter;
        this.uploads = uploads;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(new UploadAdmission(limiter, uploads)).addPathPatterns(UploadController.PATH);
    }
}
