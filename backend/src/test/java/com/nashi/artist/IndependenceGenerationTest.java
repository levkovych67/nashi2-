package com.nashi.artist;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** D-156: who is born in independent Ukraine, the same cases as the reference in contracts/scripts/lib/map-data.mjs. */
class IndependenceGenerationTest {

    @Test
    void aFullDateCountsFromTheTwentyFourthOfAugust1991() {
        assertThat(IndependenceGeneration.born("1991-08-23")).isFalse();
        assertThat(IndependenceGeneration.born("1991-08-24")).isTrue();
        assertThat(IndependenceGeneration.born("2003-01-01")).isTrue();
        assertThat(IndependenceGeneration.born("1972-09-23")).isFalse();
    }

    @Test
    void aYearAloneCountsFrom1992AndAMonthFromSeptember1991() {
        assertThat(IndependenceGeneration.born("1991")).isFalse();
        assertThat(IndependenceGeneration.born("1992")).isTrue();
        assertThat(IndependenceGeneration.born("1991-08")).isFalse();
        assertThat(IndependenceGeneration.born("1991-09")).isTrue();
    }

    @Test
    void noDateOrNotADateIsNot() {
        assertThat(IndependenceGeneration.born((String) null)).isFalse();
        assertThat(IndependenceGeneration.born((LifeDates) null)).isFalse();
        assertThat(IndependenceGeneration.born(new LifeDates(null, null, "1999", null))).as("a band's formation").isFalse();
        assertThat(IndependenceGeneration.born("невідомо")).isFalse();
        assertThat(IndependenceGeneration.born("1995-1-1")).isFalse();
    }
}
