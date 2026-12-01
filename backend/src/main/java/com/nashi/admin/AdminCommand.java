package com.nashi.admin;

import com.nashi.artist.Discipline;

import java.util.Arrays;
import java.util.EnumSet;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * A command sent by an administrator in the moderation group: {@code /hide <slug або Q-id>}, {@code /show ...},
 * {@code /stats}, {@code /wiki_import [дисципліни]}, {@code /audio_resolve}, {@code /ping},
 * {@code /migrate_v1 dry|run}.
 *
 * @param argument the text after the command, trimmed; empty when there is none
 */
public record AdminCommand(Action action, String argument) {

    public enum Action { HIDE, SHOW, STATS, WIKI_IMPORT, AUDIO_RESOLVE, PING, MIGRATE_V1 }

    private static final Pattern COMMAND = Pattern.compile(
            "/(hide|show|stats|wiki_import|audio_resolve|ping|migrate_v1)(?:@\\w+)?(?:\\s+(.*))?", Pattern.DOTALL);

    /** The command in {@code text} ("/hide x", "/show@bot_name x", "/ping"), or empty for any other text. */
    public static Optional<AdminCommand> parse(String text) {
        if (text == null) {
            return Optional.empty();
        }
        Matcher matcher = COMMAND.matcher(text.trim());
        if (!matcher.matches()) {
            return Optional.empty();
        }
        Action action = Action.valueOf(matcher.group(1).toUpperCase(Locale.ROOT));
        String argument = matcher.group(2) == null ? "" : matcher.group(2).trim();
        return Optional.of(new AdminCommand(action, argument));
    }

    /**
     * The disciplines of {@code /wiki_import} (D-136, D-150): none for music, as before; names of {@link Discipline}
     * in any case, separated by spaces or commas, or {@code all}. Empty when a name is unknown.
     */
    public Optional<Set<Discipline>> disciplines() {
        Set<Discipline> disciplines = EnumSet.noneOf(Discipline.class);
        for (String word : argument.split("[\\s,]+")) {
            if (word.isEmpty()) {
                continue;
            }
            String name = word.toUpperCase(Locale.ROOT);
            if (name.equals("ALL")) {
                disciplines.addAll(EnumSet.allOf(Discipline.class));
                continue;
            }
            try {
                disciplines.add(Discipline.valueOf(name));
            } catch (IllegalArgumentException e) {
                return Optional.empty();
            }
        }
        if (disciplines.isEmpty()) {
            disciplines.add(Discipline.MUSIC);
        }
        return Optional.of(disciplines);
    }

    /** How to use the command, for a bare "/hide" or "/show", or a "/migrate_v1" without {@code dry} or {@code run}. */
    public String usage() {
        if (action == Action.MIGRATE_V1) {
            return "Використання: /migrate_v1 dry|run";
        }
        if (action == Action.WIKI_IMPORT) {
            return "Використання: /wiki_import [" + Arrays.stream(Discipline.values()).map(Enum::name)
                    .collect(Collectors.joining("|")) + "|all] — без дисципліни імпортує музику";
        }
        return "Використання: /" + action.name().toLowerCase(Locale.ROOT) + " <slug або Q-id>";
    }
}
