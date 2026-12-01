package com.nashi.wiki;

import com.nashi.artist.WorkType;

/**
 * A work of an artist, as collected from Wikidata (D-140).
 *
 * @param wikidataId  QID of the work
 * @param imageUrl    the picture's thumbnail, about 400 px; null without one
 * @param fullImageUrl the picture, about 800 px
 * @param imageCredit its author and license on Commons
 * @param articleUrl  article about the work
 * @param type        what kind of work it is
 */
public record WikiWork(String wikidataId, String title, Integer year, String imageUrl, String fullImageUrl,
                       WikiImageCredit imageCredit, String articleUrl, WorkType type) {

    /** An album of the music import. */
    public WikiWork(String wikidataId, String title, Integer year, String imageUrl, String fullImageUrl,
                    WikiImageCredit imageCredit, String articleUrl) {
        this(wikidataId, title, year, imageUrl, fullImageUrl, imageCredit, articleUrl, WorkType.ALBUM);
    }
}
