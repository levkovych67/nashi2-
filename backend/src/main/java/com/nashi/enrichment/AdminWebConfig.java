package com.nashi.enrichment;

import com.nashi.config.NashiProperties;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Guards {@code /api/v2/admin/**}: first the token ({@link AdminTokenInterceptor}: 404 when the admin API is off, 401
 * without the right token), then the body limit ({@link AdminBodyLimitInterceptor}). CORS stays as it is (GET and
 * POST only), so browsers on other sites cannot send the admin {@code PUT} and {@code DELETE} at all.
 */
@Configuration
public class AdminWebConfig implements WebMvcConfigurer {

    static final String ADMIN_PATHS = "/api/v2/admin/**";

    private final NashiProperties properties;

    public AdminWebConfig(NashiProperties properties) {
        this.properties = properties;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(new AdminTokenInterceptor(properties.admin().apiToken())).addPathPatterns(ADMIN_PATHS);
        registry.addInterceptor(new AdminBodyLimitInterceptor(properties.enrichment().maxBodyBytes()))
                .addPathPatterns(ADMIN_PATHS);
    }
}
