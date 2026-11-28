package com.nashi.enrichment;

import com.nashi.api.NotFoundException;
import com.nashi.api.UnauthorizedException;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class AdminTokenInterceptorTest {

    private static final String TOKEN = "0123456789abcdef0123456789abcdef";

    private static boolean handle(AdminTokenInterceptor interceptor, String authorization) {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/v2/admin/enrichment/artists");
        if (authorization != null) {
            request.addHeader("Authorization", authorization);
        }
        return interceptor.preHandle(request, new MockHttpServletResponse(), new Object());
    }

    @Test
    void withoutATokenTheAdminApiDoesNotExist() {
        for (String token : new String[] {null, "", "   "}) {
            AdminTokenInterceptor off = new AdminTokenInterceptor(token);
            assertThatThrownBy(() -> handle(off, "Bearer " + TOKEN)).isInstanceOf(NotFoundException.class);
            assertThatThrownBy(() -> handle(off, null)).isInstanceOf(NotFoundException.class);
        }
    }

    @Test
    void onlyTheConfiguredBearerTokenPasses() {
        AdminTokenInterceptor on = new AdminTokenInterceptor(" " + TOKEN + "\n");

        assertThat(handle(on, "Bearer " + TOKEN)).isTrue();
        assertThat(handle(on, "bearer  " + TOKEN + " ")).isTrue();
        for (String wrong : new String[] {null, "", "Bearer", "Bearer ", "Bearer " + TOKEN.substring(1),
                "Bearer " + TOKEN + "0", "Basic " + TOKEN, TOKEN}) {
            assertThatThrownBy(() -> handle(on, wrong)).as(String.valueOf(wrong))
                    .isInstanceOf(UnauthorizedException.class);
        }
    }

    @Test
    void aTokenShorterThan32CharactersStopsTheStartupWithoutShowingIt() {
        assertThatThrownBy(() -> new AdminTokenInterceptor("short-secret-value"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("nashi.admin.api-token")
                .hasMessageContaining("32")
                .hasMessageNotContaining("short-secret-value");
    }
}
