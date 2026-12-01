package com.nashi.wiki;

import com.nashi.artist.Discipline;

import java.util.Collection;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Maps a Wikidata occupation (P106 value) to the discipline it makes a person an artist of (D-136). The map comes
 * from the occupation trees: every subclass ({@code wdt:P279*}) of a discipline's roots, without its excluded subtrees
 * ({@link #TREES}). The musician roots were checked against the live API on 2026-11-07, the others on 2026-12-01.
 */
public final class OccupationCategories {

    /** Musician, singer, composer. */
    static final List<String> MUSICIAN_ROOTS = List.of("Q639669", "Q177220", "Q36834");

    /**
     * The roots of a discipline and the subtrees under them that are not of it.
     *
     * @param excluded occupations whose subtree is left out of this discipline's tree
     */
    public record Tree(Discipline discipline, List<String> roots, List<String> excluded) {
    }

    /** One tree per discipline, in {@link Discipline} order. */
    static final List<Tree> TREES = List.of(
            new Tree(Discipline.MUSIC, MUSICIAN_ROOTS, List.of()),
            // painter, graphic artist, illustrator, printmaker, draftsperson, iconographer, cartoonist, caricaturist;
            // animators belong to digital media; cartographer, topographer and technical drafter are not art
            // (Ukrainians with these occupations listed on 2026-12-01)
            new Tree(Discipline.PAINTING, List.of("Q1028181", "Q1925963", "Q644687", "Q11569986", "Q15296811",
                    "Q4199058", "Q1114448", "Q3658608"), List.of("Q266569", "Q1734662", "Q2443377", "Q683754")),
            // sculptor (medalist, carver and gem engraver are under it)
            new Tree(Discipline.SCULPTURE, List.of("Q1281618"), List.of()),
            // architect, designer; not design: builder, make-up artist, florist, perfumer, crossword compiler,
            // cosplayer, automobile designer, video game developer and Q100709388 (unlabelled)
            new Tree(Discipline.ARCHITECTURE_DESIGN, List.of("Q42973", "Q5322166"), List.of("Q1340643", "Q935666",
                    "Q4491179", "Q579021", "Q16157743", "Q18810049", "Q11295636", "Q58287519", "Q100709388")),
            // actor (film, stage, television, voice); not acting: television and news presenter, KVN player,
            // pornographic actor, sports and esports commentator, VJ, weather presenter, sports analyst, cosplayer
            new Tree(Discipline.ACTING, List.of("Q33999"), List.of("Q947873", "Q270389", "Q98925420", "Q488111",
                    "Q66382950", "Q2986228", "Q63349295", "Q6399436", "Q1154500", "Q7579803", "Q18810049")),
            // film director, theatre director, television director
            new Tree(Discipline.DIRECTING, List.of("Q2526255", "Q3387717", "Q2059704"), List.of()),
            // writer (poet, novelist, playwright, screenwriter…); not literature: columnist, correspondent, historian
            // of science, of mathematics and of medicine, speechwriter, crossword compiler, political publicist
            new Tree(Discipline.LITERATURE, List.of("Q36180"), List.of("Q1086863", "Q3589290", "Q16063546",
                    "Q17486330", "Q15985128", "Q175301", "Q16157743", "Q15958642")),
            // digital artist, new media artist, video artist, animator, computer artist, internet artist,
            // multimedia artist
            new Tree(Discipline.DIGITAL_MEDIA, List.of("Q11079476", "Q7016454", "Q18216771", "Q266569", "Q106208189",
                    "Q106208042", "Q6934789"), List.of()));

    private final Map<String, Discipline> byOccupation;

    public OccupationCategories(Map<String, Discipline> byOccupation) {
        this.byOccupation = Map.copyOf(byOccupation);
    }

    /** The tree of a discipline. */
    static Tree tree(Discipline discipline) {
        return TREES.stream().filter(t -> t.discipline() == discipline).findFirst().orElseThrow();
    }

    /** An occupation in several trees goes to the first of their disciplines in {@link Discipline} order. */
    static OccupationCategories fromTrees(Map<Discipline, ? extends Collection<String>> trees) {
        Map<String, Discipline> byOccupation = new HashMap<>();
        for (Discipline discipline : Discipline.values()) {
            Collection<String> tree = trees.get(discipline);
            if (tree != null) {
                tree.forEach(o -> byOccupation.putIfAbsent(o, discipline));
            }
        }
        return new OccupationCategories(byOccupation);
    }

    /** Every occupation of the musician tree is music. */
    static OccupationCategories fromMusicianTree(Collection<String> musician) {
        Map<Discipline, Collection<String>> trees = new EnumMap<>(Discipline.class);
        trees.put(Discipline.MUSIC, musician);
        return fromTrees(trees);
    }

    /**
     * Disciplines in the order their occupations first appear (the preferred occupation first, so the main one
     * leads), each once; occupations outside every tree are ignored.
     */
    public List<Discipline> disciplinesOf(List<String> occupations) {
        Set<Discipline> disciplines = new LinkedHashSet<>();
        for (String occupation : occupations) {
            Discipline discipline = byOccupation.get(occupation);
            if (discipline != null) {
                disciplines.add(discipline);
            }
        }
        return List.copyOf(disciplines);
    }

    int size() {
        return byOccupation.size();
    }
}
