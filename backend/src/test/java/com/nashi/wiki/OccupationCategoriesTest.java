package com.nashi.wiki;

import com.nashi.artist.Discipline;
import org.junit.jupiter.api.Test;

import java.util.Arrays;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;

import static com.nashi.artist.Discipline.LITERATURE;
import static com.nashi.artist.Discipline.MUSIC;
import static com.nashi.artist.Discipline.PAINTING;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class OccupationCategoriesTest {

    private static final String SINGER = "Q177220";
    private static final String COMPOSER = "Q36834";
    private static final String POLITICIAN = "Q82955";
    private static final String PAINTER = "Q1028181";
    private static final String POET = "Q49757";
    private static final String LYRICIST = "Q822146";

    private final OccupationCategories kinds = OccupationCategories.fromMusicianTree(List.of("Q639669", SINGER, COMPOSER));

    @Test
    void musicianOccupationIsMusic() {
        assertEquals(List.of(MUSIC), kinds.disciplinesOf(List.of(SINGER, COMPOSER)));
    }

    @Test
    void unknownOccupationIgnored() {
        assertEquals(List.of(MUSIC), kinds.disciplinesOf(List.of(POLITICIAN, SINGER)));
        assertEquals(List.of(), kinds.disciplinesOf(List.of(POLITICIAN)));
    }

    @Test
    void emptyGivesEmpty() {
        assertEquals(List.of(), kinds.disciplinesOf(List.of()));
        assertEquals(List.of(), new OccupationCategories(Map.of()).disciplinesOf(List.of(SINGER)));
    }

    @Test
    void mapGivenToTheConstructorIsUsedAsIs() {
        OccupationCategories direct = new OccupationCategories(Map.of(SINGER, PAINTING, COMPOSER, MUSIC));

        assertEquals(List.of(PAINTING, MUSIC), direct.disciplinesOf(List.of(SINGER, POLITICIAN, COMPOSER)));
    }

    @Test
    void disciplinesFollowTheOrderOfTheOccupationsSoTheMainOneLeads() {
        OccupationCategories trees = OccupationCategories.fromTrees(trees(
                MUSIC, List.of(SINGER), PAINTING, List.of(PAINTER), LITERATURE, List.of(POET)));

        // Taras Shevchenko: poet first, painter second
        assertEquals(List.of(LITERATURE, PAINTING), trees.disciplinesOf(List.of(POET, PAINTER, POET)));
        assertEquals(List.of(PAINTING, LITERATURE, MUSIC), trees.disciplinesOf(List.of(PAINTER, POET, SINGER)));
    }

    @Test
    void anOccupationInTwoTreesGoesToTheFirstDisciplineInContractOrder() {
        OccupationCategories trees = OccupationCategories.fromTrees(trees(
                LITERATURE, List.of(POET, LYRICIST), MUSIC, List.of(SINGER, LYRICIST)));

        assertEquals(List.of(MUSIC), trees.disciplinesOf(List.of(LYRICIST)));
        assertEquals(List.of(LITERATURE, MUSIC), trees.disciplinesOf(List.of(POET, LYRICIST)));
    }

    @Test
    void onlyTheMusicianRootsRemainForMusic() {
        assertEquals(List.of("Q639669", "Q177220", "Q36834"), OccupationCategories.MUSICIAN_ROOTS);
        assertEquals(OccupationCategories.MUSICIAN_ROOTS, OccupationCategories.tree(MUSIC).roots());
    }

    @Test
    void everyDisciplineHasOneTreeWithRootsInContractOrder() {
        assertEquals(Arrays.asList(Discipline.values()),
                OccupationCategories.TREES.stream().map(OccupationCategories.Tree::discipline).toList());
        for (OccupationCategories.Tree tree : OccupationCategories.TREES) {
            assertTrue(!tree.roots().isEmpty(), tree.discipline() + " has roots");
            assertTrue(tree.roots().stream().allMatch(q -> q.matches("Q\\d+")), tree.discipline() + " roots are QIDs");
            assertTrue(tree.excluded().stream().noneMatch(tree.roots()::contains), tree.discipline() + " excludes no root");
        }
        // D-136: painters, graphic artists and illustrators; animators are digital media, not painting
        assertTrue(OccupationCategories.tree(PAINTING).roots().containsAll(List.of(PAINTER, "Q1925963", "Q644687")));
        assertTrue(OccupationCategories.tree(PAINTING).excluded().contains("Q266569"));
        assertTrue(OccupationCategories.tree(Discipline.DIGITAL_MEDIA).roots().contains("Q266569"));
        assertEquals(List.of("Q36180"), OccupationCategories.tree(LITERATURE).roots());
        // checked against the occupations Ukrainians actually hold, 2026-12-01: presenters, porn and KVN are not acting,
        // builders are not design, cartographers are not painting, historians of science are not literature
        assertTrue(OccupationCategories.tree(Discipline.ACTING).excluded().containsAll(List.of("Q947873", "Q98925420", "Q488111")));
        assertTrue(OccupationCategories.tree(Discipline.ARCHITECTURE_DESIGN).excluded().contains("Q1340643"));
        assertTrue(OccupationCategories.tree(PAINTING).excluded().containsAll(List.of("Q1734662", "Q683754")));
        assertTrue(OccupationCategories.tree(LITERATURE).excluded().containsAll(List.of("Q1086863", "Q3589290", "Q16063546")));
    }

    private static Map<Discipline, List<String>> trees(Object... pairs) {
        Map<Discipline, List<String>> trees = new EnumMap<>(Discipline.class);
        for (int i = 0; i < pairs.length; i += 2) {
            @SuppressWarnings("unchecked")
            List<String> occupations = (List<String>) pairs[i + 1];
            trees.put((Discipline) pairs[i], occupations);
        }
        return trees;
    }
}
