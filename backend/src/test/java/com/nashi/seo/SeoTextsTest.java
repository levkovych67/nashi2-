package com.nashi.seo;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

class SeoTextsTest {

    private static SeoTexts texts;

    @BeforeAll
    static void load() {
        texts = new SeoTexts();
    }

    @Test
    void homeTitle() {
        assertThat(texts.title("home")).isEqualTo("Наші — карта українських митців");
    }

    @Test
    void homeDescription() {
        assertThat(texts.description("home")).isEqualTo(
                "Інтерактивна карта українських митців за місцем походження: музиканти, художники, актори, письменники та інші.");
    }

    @Test
    void aboutTitleAndFullIntro() {
        assertThat(texts.title("about")).isEqualTo("Про проєкт — Наші");
        assertThat(texts.description("about")).isEqualTo(
                "Інтерактивна карта українських митців за місцем походження: музиканти й гурти, художники, скульптори, архітектори й дизайнери, актори, режисери, письменники й поети, цифрові та медіамитці.");
    }

    @Test
    void suggestTexts() {
        assertThat(texts.title("suggest")).isEqualTo("Запропонувати митця — Наші");
        assertThat(texts.description("suggest")).isEqualTo("Додайте митця до карти України.");
    }

    @Test
    void notFoundTitle() {
        assertThat(texts.title("notFound")).isEqualTo("Сторінку не знайдено — Наші");
    }

    @Test
    void notFoundHasNoDescriptionOfItsOwn() {
        assertThatThrownBy(() -> texts.description("notFound")).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void imageAltTexts() {
        assertThat(texts.imageAlt("og-default")).isEqualTo("Нічна карта України з бурштиновими звуковими сигналами");
        assertThat(texts.imageAlt("og-about")).isEqualTo("Шари карти з пінами над звуковою хвилею");
        assertThat(texts.imageAlt("og-suggest")).isEqualTo("Порожній пін із плюсом і звуковою хвилею");
    }

    @Test
    void unknownKeysThrow() {
        assertThatThrownBy(() -> texts.title("missing")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> texts.description("missing")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> texts.imageAlt("missing")).isInstanceOf(IllegalArgumentException.class);
    }
}
