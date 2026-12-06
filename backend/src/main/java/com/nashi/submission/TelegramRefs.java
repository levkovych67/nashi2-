package com.nashi.submission;

import java.util.List;

/**
 * Where the submission's messages are in the moderation chat. {@code albumMessageIds}: the photos (of a profile
 * submission: the portrait and photos), the card replies to the first. A profile submission sends more before its
 * card (D-166): the work pictures, the tracks, the biography; {@code mediaMessageIds} are all the ids sent so far,
 * the album's included, and {@code mediaSteps} how many of those sends are done, so a retry sends only the rest.
 */
public record TelegramRefs(long chatId, Integer threadId, List<Integer> albumMessageIds, Integer controlMessageId,
                           List<Integer> mediaMessageIds, Integer mediaSteps) {

    /** The refs of an old submission: the album and the card. */
    public TelegramRefs(long chatId, Integer threadId, List<Integer> albumMessageIds, Integer controlMessageId) {
        this(chatId, threadId, albumMessageIds, controlMessageId, null, null);
    }
}
