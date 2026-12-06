package com.nashi.moderation;

import com.nashi.artist.Artist;
import com.nashi.artist.ArtistRepository;
import com.nashi.artist.Discipline;
import com.nashi.artist.LinkClassifier;
import com.nashi.artist.MusicianKind;
import com.nashi.artist.WorkType;
import com.nashi.config.NashiProperties;
import com.nashi.place.Place;
import com.nashi.place.PlaceStore;
import com.nashi.submission.StoredFile;
import com.nashi.submission.Submission;
import com.nashi.submission.SubmissionRelation;
import com.nashi.submission.SubmittedWork;
import com.nashi.telegram.CallbackData;
import com.nashi.telegram.Html;
import com.nashi.telegram.InlineButton;
import com.nashi.telegram.Verdict;
import com.nashi.upload.UploadKind;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.stream.Collectors;

/**
 * The moderation card of a submission: Telegram HTML in the plan's template, with the «✅ Так» / «❌ Ні» buttons. A
 * profile submission (D-164) gets the card of D-166 ({@link #formatProfile}); an old one keeps its card.
 * Every value from the applicant is escaped and clipped (URLs to {@value #URL_MAX} characters, the summary to
 * {@value #SUMMARY_MAX} at a word boundary). The summary also gives way when the card would exceed {@code maxLength}:
 * without it a card is at most about 3.4K characters, so it always fits Telegram's 4096 with room for the line that
 * records the decision.
 */
@Component
public class SubmissionCardFormatter {

    /** Telegram's limit for the text of a message. */
    public static final int MAX_LENGTH = 4096;
    static final int SUMMARY_MAX = 1500;
    static final int URL_MAX = 150;
    static final int NAME_MAX = 200;
    private static final int PLACE_MAX = 100;
    private static final int GENRES_MAX = 200;
    private static final int CONTACT_MAX = 250;
    private static final String NONE = "—";
    /** The least of the summary a profile card keeps before it leaves works out. */
    static final int SUMMARY_FLOOR = 200;
    static final int WORK_TITLE_MAX = 120;
    private static final int FILE_NAME_MAX = 60;
    private static final int WORK_DESCRIPTION_MAX = 100;
    private static final String ELLIPSIS = "…";

    private final PlaceStore places;
    private final ArtistRepository artists;
    private final String siteBaseUrl;

    public SubmissionCardFormatter(PlaceStore places, ArtistRepository artists, NashiProperties properties) {
        this.places = places;
        this.artists = artists;
        this.siteBaseUrl = properties.siteBaseUrl();
    }

    public String card(Submission s) {
        return card(s, MAX_LENGTH);
    }

    /** The card of a stored submission; its places and the possible duplicate are looked up. */
    public String card(Submission s, int maxLength) {
        Place origin = place(s.getOriginPlaceId());
        Place birthPlace = place(s.getBirthPlaceId());
        Artist duplicate = s.getDuplicateOfArtistId() == null ? null
                : artists.findById(s.getDuplicateOfArtistId()).orElse(null);
        return format(s, origin, birthPlace, duplicate, siteBaseUrl, maxLength);
    }

    public static String format(Submission s, @Nullable Place origin, @Nullable Place birthPlace,
                                @Nullable Artist duplicate, String siteBaseUrl) {
        return format(s, origin, birthPlace, duplicate, siteBaseUrl, MAX_LENGTH);
    }

    /** The card of either shape: {@link #formatProfile} for a profile submission, the old card otherwise. */
    public static String format(Submission s, @Nullable Place origin, @Nullable Place birthPlace,
                                @Nullable Artist duplicate, String siteBaseUrl, int maxLength) {
        return s.isProfile() ? formatProfile(s, origin, birthPlace, duplicate, siteBaseUrl, maxLength)
                : formatOld(s, origin, birthPlace, duplicate, siteBaseUrl, maxLength);
    }

    private static String formatOld(Submission s, @Nullable Place origin, @Nullable Place birthPlace,
                                    @Nullable Artist duplicate, String siteBaseUrl, int maxLength) {
        String head = "🆕 <b>Нова заявка</b> · " + (s.getKind() == MusicianKind.BAND ? "Гурт" : "Музикант") + "\n"
                + "<b>" + clip(s.getName(), NAME_MAX) + "</b>\n"
                + "📍 Походження: " + origin(s, origin, birthPlace) + "\n"
                + "🎵 Жанри: " + genres(s.getGenres()) + "\n"
                + "📝 ";
        String tail = "\n" + links(s.getLinks()) + "\n"
                + "▶️ YouTube-канал: " + url(s.getYoutubeChannelUrl())
                + " · 📖 Вікіпедія: " + url(s.getWikipediaUrl()) + "\n"
                + "👤 Контакт: " + (isBlank(s.getContact()) ? "не вказано" : clip(s.getContact(), CONTACT_MAX))
                + (duplicate == null ? "" : "\n⚠️ Можливий дублікат: <a href=\""
                        + Html.escape(siteBaseUrl + "/m/" + duplicate.getSlug()) + "\">"
                        + clip(duplicate.getName(), NAME_MAX) + "</a>");
        return head + summary(s.getSummary(), maxLength - head.length() - tail.length()) + tail;
    }

    /**
     * The card of a profile submission (D-166): who suggests, the kind, the disciplines, the origin, the birth year,
     * the genres, the summary, the length of the biography (sent as its own messages), the works one per line with
     * their file or link, the links, the contact e-mail (only the moderators see it, D-168) and a possible duplicate.
     * When the card would exceed {@code maxLength}, the summary gives way first (down to {@value #SUMMARY_FLOOR}
     * characters), then works are left out from the end («… і ще N»).
     */
    public static String formatProfile(Submission s, @Nullable Place origin, @Nullable Place birthPlace,
                                       @Nullable Artist duplicate, String siteBaseUrl, int maxLength) {
        String head = "🆕 <b>Нова заявка</b> · "
                + (s.getRelation() == SubmissionRelation.SELF ? "Сам(а) про себе" : "Пропозиція митця") + "\n"
                + "<b>" + clip(s.getName(), NAME_MAX) + "</b> · "
                + (s.getKind() == MusicianKind.BAND ? "Гурт або колектив" : "Людина") + "\n"
                + "🎨 Види: " + disciplines(s.getDisciplines()) + "\n"
                + "📍 Походження: " + origin(s, origin, birthPlace) + "\n"
                + (s.getBirthYear() == null ? "" : "🎂 Рік народження: " + s.getBirthYear() + "\n")
                + "🏷 Жанри: " + genres(s.getGenres()) + "\n"
                + "📝 ";
        String biography = "\n📚 Біографія: " + (isBlank(s.getBiography()) ? NONE
                : s.getBiography().length() + " симв. (окремим повідомленням)");
        List<String> works = workLines(s.getWorks());
        String tail = "\n" + links(s.getLinks()) + "\n"
                + "▶️ YouTube-канал: " + url(s.getYoutubeChannelUrl())
                + " · 📖 Вікіпедія: " + url(s.getWikipediaUrl()) + "\n"
                + "✉️ " + (isBlank(s.getContactEmail()) ? NONE : clip(s.getContactEmail(), CONTACT_MAX))
                + " (бачать лише модератори)"
                + (duplicate == null ? "" : "\n⚠️ Можливий дублікат: <a href=\""
                        + Html.escape(siteBaseUrl + "/m/" + duplicate.getSlug()) + "\">"
                        + clip(duplicate.getName(), NAME_MAX) + "</a>");
        int shown = works.size();
        String rest = biography + worksBlock(works, shown) + tail;
        while (shown > 0 && head.length() + rest.length() > maxLength - SUMMARY_FLOOR) {
            shown--;
            rest = biography + worksBlock(works, shown) + tail;
        }
        return head + summary(s.getSummary(), maxLength - head.length() - rest.length()) + rest;
    }

    /** «🖼 Роботи (n):» and the first {@code shown} lines, then «… і ще k» for the rest. */
    private static String worksBlock(List<String> lines, int shown) {
        StringBuilder out = new StringBuilder("\n🖼 Роботи (" + lines.size() + "):");
        for (int i = 0; i < shown; i++) {
            out.append('\n').append(lines.get(i));
        }
        if (shown < lines.size()) {
            out.append("\n… і ще ").append(lines.size() - shown);
        }
        return out.toString();
    }

    /** «1. Назва (2021) · Картина · 📎 фото / 🎧 3:15 / 🔗 адреса», each value escaped and clipped. */
    static List<String> workLines(@Nullable List<SubmittedWork> works) {
        List<String> lines = new ArrayList<>();
        if (works == null) {
            return lines;
        }
        for (int i = 0; i < works.size(); i++) {
            SubmittedWork w = works.get(i);
            StringBuilder line = new StringBuilder().append(i + 1).append(". ").append(clip(w.title(), WORK_TITLE_MAX));
            if (w.year() != null) {
                line.append(" (").append(w.year()).append(')');
            }
            line.append(" · ").append(workType(w.type()));
            StoredFile file = w.file();
            if (file != null) {
                line.append(" · ").append(file.kind() == UploadKind.AUDIO
                        ? "🎧 " + duration(file.durationSec()) : "📎 фото");
                if (!isBlank(file.originalName())) {
                    line.append(" «").append(clip(file.originalName(), FILE_NAME_MAX)).append('»');
                }
            }
            if (!isBlank(w.url())) {
                line.append(" · 🔗 ").append(url(w.url()));
            }
            if (!isBlank(w.description())) {
                line.append(" — ").append(clip(w.description(), WORK_DESCRIPTION_MAX));
            }
            lines.add(line.toString());
        }
        return lines;
    }

    /** {@code m:ss}; «—» when unknown. */
    static String duration(@Nullable Integer seconds) {
        return seconds == null ? NONE : seconds / 60 + ":" + String.format("%02d", seconds % 60);
    }

    /** The Ukrainian name of a work type, as the moderators read it. */
    public static String workType(@Nullable WorkType type) {
        if (type == null) {
            return NONE;
        }
        return switch (type) {
            case ALBUM -> "Альбом";
            case SINGLE -> "Сингл";
            case SONG -> "Пісня";
            case COMPOSITION -> "Композиція";
            case OTHER -> "Інше";
            case PAINTING -> "Картина";
            case SCULPTURE -> "Скульптура";
            case BUILDING -> "Споруда";
            case BOOK -> "Книжка";
            case POETRY -> "Поезія";
            case PLAY -> "П'єса";
            case FILM -> "Фільм";
            case ROLE -> "Роль";
            case EXHIBITION -> "Виставка";
            case MEDIA_WORK -> "Медіатвір";
        };
    }

    private static String disciplines(@Nullable List<Discipline> disciplines) {
        return disciplines == null || disciplines.isEmpty() ? NONE
                : disciplines.stream().map(Discipline::uaName).collect(Collectors.joining(", "));
    }

    /** One row: «✅ Так» and «❌ Ні» for this submission. */
    public static List<List<InlineButton>> buttons(String submissionId) {
        return List.of(List.of(
                new InlineButton("✅ Так", new CallbackData(submissionId, Verdict.YES).encode()),
                new InlineButton("❌ Ні", new CallbackData(submissionId, Verdict.NO).encode())));
    }

    /**
     * {@code text} escaped for Telegram HTML and at most {@code max} characters long; a longer text is cut (never
     * inside an entity or a surrogate pair) and ends with «…».
     */
    static String clip(@Nullable String text, int max) {
        String escaped = Html.escape(text);
        if (escaped.length() <= max) {
            return escaped;
        }
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < text.length(); ) {
            int codePoint = text.codePointAt(i);
            String piece = Html.escape(Character.toString(codePoint));
            if (out.length() + piece.length() > max - ELLIPSIS.length()) {
                break;
            }
            out.append(piece);
            i += Character.charCount(codePoint);
        }
        return out.append(ELLIPSIS).toString();
    }

    /** At most {@code max} characters: cut at the last whitespace that fits (or hard, for one long word) plus «…». */
    static String truncate(String text, int max) {
        if (text.length() <= max) {
            return text;
        }
        if (max < 1) {
            return "";
        }
        int end = max - ELLIPSIS.length();
        int cut = end;
        while (cut > 0 && !Character.isWhitespace(text.charAt(cut))) {
            cut--;
        }
        if (cut > 0) {
            end = cut;
        } else if (end > 0 && Character.isHighSurrogate(text.charAt(end - 1))) {
            end--;
        }
        return text.substring(0, end).stripTrailing() + ELLIPSIS;
    }

    /** The summary, escaped, cut to {@value #SUMMARY_MAX} characters and further until it fits {@code room}. */
    private static String summary(@Nullable String text, int room) {
        if (text == null) {
            return "";
        }
        String shown = truncate(text, SUMMARY_MAX);
        String escaped = Html.escape(shown);
        while (escaped.length() > room && !shown.isEmpty()) {
            // shrink in proportion (escaping can make a text up to six times longer), always by at least one
            long proportional = (long) shown.length() * Math.max(room, 0) / escaped.length();
            int limit = (int) Math.min(shown.length() - 1L, proportional);
            shown = truncate(text, limit);
            escaped = Html.escape(shown);
        }
        return escaped;
    }

    private static String origin(Submission s, @Nullable Place origin, @Nullable Place birthPlace) {
        String text;
        if (origin == null) {
            text = isBlank(s.getOriginPlaceId()) ? NONE : clip(s.getOriginPlaceId(), PLACE_MAX);
        } else {
            text = clip(origin.name(), PLACE_MAX) + (origin.region() == null ? "" : ", " + origin.region().uaName());
        }
        return birthPlace == null ? text : text + " · народження: " + clip(birthPlace.name(), PLACE_MAX);
    }

    private static String genres(@Nullable List<String> genres) {
        return genres == null || genres.isEmpty() ? NONE : clip(String.join(", ", genres), GENRES_MAX);
    }

    private static String links(@Nullable List<String> links) {
        if (links == null || links.isEmpty()) {
            return "🔗 " + NONE;
        }
        return links.stream().map(link -> "🔗 " + platform(link) + ": " + url(link)).collect(Collectors.joining("\n"));
    }

    private static String url(@Nullable String url) {
        return isBlank(url) ? NONE : clip(url, URL_MAX);
    }

    private static String platform(String url) {
        return switch (LinkClassifier.classify(url)) {
            case SPOTIFY -> "Spotify";
            case APPLE_MUSIC -> "Apple Music";
            case DEEZER -> "Deezer";
            case YOUTUBE_MUSIC -> "YouTube Music";
            case SOUNDCLOUD -> "SoundCloud";
            case BANDCAMP -> "Bandcamp";
            case YOUTUBE -> "YouTube";
            case WIKIPEDIA -> "Вікіпедія";
            case WEBSITE -> "Сайт";
            case INSTAGRAM -> "Instagram";
            case FACEBOOK -> "Facebook";
            case TIKTOK -> "TikTok";
            case TELEGRAM -> "Telegram";
            case X -> "X";
            case OTHER -> "Посилання";
        };
    }

    private @Nullable Place place(@Nullable String placeId) {
        return placeId == null ? null : places.find(placeId).orElse(null);
    }

    private static boolean isBlank(@Nullable String s) {
        return s == null || s.isBlank();
    }
}
