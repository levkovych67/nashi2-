package com.nashi.seo;

import static org.assertj.core.api.Assertions.assertThat;

import com.nashi.artist.TestVectors;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

class DescriptionsTest {

    static Stream<Arguments> vectors() {
        return TestVectors.read("shorten-description.json").stream()
                .map(v -> Arguments.of(v.get("input"), v.get("expected")));
    }

    @ParameterizedTest
    @MethodSource("vectors")
    void shortensAsTheSharedVectorsSay(String input, String expected) {
        assertThat(Descriptions.shorten(input)).isEqualTo(expected);
    }

    @Test
    void vectorFileIsNotEmpty() {
        List<Map<String, String>> all = TestVectors.read("shorten-description.json");
        assertThat(all).hasSizeGreaterThanOrEqualTo(15);
        assertThat(all).anyMatch(v -> v.get("expected") == null);
    }

    @Test
    void nullInputGivesNull() {
        assertThat(Descriptions.shorten(null)).isNull();
    }

    @Test
    void presentIsFalseForNullEmptyAndWhitespaceOnly() {
        assertThat(Descriptions.present(null)).isFalse();
        assertThat(Descriptions.present("")).isFalse();
        assertThat(Descriptions.present(" \t\r\n\u00A0")).isFalse();
    }

    @Test
    void presentIsTrueForAnyOtherText() {
        assertThat(Descriptions.present("a")).isTrue();
        assertThat(Descriptions.present("  a ")).isTrue();
    }

    @Test
    void presentDoesNotTreatOtherUnicodeSpacesAsWhitespace() {
        assertThat(Descriptions.present("\u2003")).isTrue();
    }
}
