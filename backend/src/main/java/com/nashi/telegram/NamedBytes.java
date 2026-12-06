package com.nashi.telegram;

/** A file to upload: its name, content and an optional plain-text caption ({@code null}: none). */
public record NamedBytes(String filename, byte[] bytes, String caption) {

    public NamedBytes(String filename, byte[] bytes) {
        this(filename, bytes, null);
    }
}
