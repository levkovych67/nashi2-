import { describe, expect, it } from "vitest";
import { WORK_TYPES } from "../src/backend/types.ts";
import { EnrichmentInputSchema } from "../src/assemble/schema.ts";
import { bundleHash } from "../src/collect/collect.ts";
import { countByDiscipline, defaultBudget, disciplinesOf, inDisciplines, parseDisciplines, primaryDiscipline, profileOf } from "../src/disciplines.ts";
import { makeBundle } from "./helpers/claude.ts";

describe("disciplines of an artist", () => {
  it("an artist without disciplines (today's backend) is a musician", () => {
    expect(disciplinesOf({})).toEqual(["MUSIC"]);
    expect(disciplinesOf({ disciplines: null })).toEqual(["MUSIC"]);
    expect(disciplinesOf({ disciplines: [] })).toEqual(["MUSIC"]);
    expect(disciplinesOf(null)).toEqual(["MUSIC"]);
    expect(primaryDiscipline({})).toBe("MUSIC");
  });

  it("keeps the order (the first is primary), drops unknown values and repeats", () => {
    expect(disciplinesOf({ disciplines: ["LITERATURE", "BOGUS", "PAINTING", "LITERATURE"] })).toEqual(["LITERATURE", "PAINTING"]);
    expect(primaryDiscipline({ disciplines: ["ACTING", "DIRECTING"] })).toBe("ACTING");
    expect(disciplinesOf({ disciplines: ["BOGUS"] })).toEqual(["MUSIC"]);
  });

  it("only MUSIC alone keeps the musicians' pipeline; any other discipline gets the arts one", () => {
    expect(profileOf(["MUSIC"])).toBe("music");
    expect(profileOf(["PAINTING"])).toBe("arts");
    expect(profileOf(["MUSIC", "LITERATURE"])).toBe("arts");
  });

  it("parses --discipline case-insensitively and rejects unknown names with the list", () => {
    expect(parseDisciplines("painting, LITERATURE,painting")).toEqual(["PAINTING", "LITERATURE"]);
    expect(parseDisciplines("architecture-design")).toEqual(["ARCHITECTURE_DESIGN"]);
    expect(() => parseDisciplines("poetry")).toThrow(/Невідома дисципліна «POETRY».*LITERATURE/);
    expect(() => parseDisciplines(" , ")).toThrow(/--discipline/);
  });

  it("selects by primary discipline, so a person is counted once", () => {
    const poetPainter = { disciplines: ["LITERATURE", "PAINTING"] };
    expect(inDisciplines(poetPainter, ["LITERATURE"])).toBe(true);
    expect(inDisciplines(poetPainter, ["PAINTING"])).toBe(false);
    expect(inDisciplines({}, ["MUSIC"])).toBe(true);
    expect(inDisciplines(poetPainter, null)).toBe(true);
    const counts = countByDiscipline([poetPainter, {}, { disciplines: ["MUSIC"] }]);
    expect(counts).toMatchObject({ LITERATURE: 1, MUSIC: 2, PAINTING: 0 });
    expect(Object.keys(counts)).toHaveLength(8);
  });

  it("names the default budget after the selection", () => {
    expect(defaultBudget(["PAINTING", "SCULPTURE"])).toBe("painting+sculpture");
    expect(defaultBudget(null)).toBe("all");
  });
});

describe("work types of D-140", () => {
  it("the contract mirror accepts every new work type and still rejects an invented one", () => {
    const input = (type: string) => ({ contentHash: "a".repeat(64), aiModel: null, biography: null, images: [], works: [{ title: "Кобзар", year: 1840, type, url: null }], videos: [], music: [], projects: [], products: [], links: [] });
    for (const t of WORK_TYPES) expect(EnrichmentInputSchema.safeParse(input(t)).success, t).toBe(true);
    expect(EnrichmentInputSchema.safeParse(input("NOVEL")).success).toBe(false);
  });
});

describe("bundleHash and disciplines", () => {
  it("a musician's bundle hashes the same with or without disciplines: [MUSIC] (no paid re-synthesis after the contract change)", () => {
    const legacy = makeBundle("a1");
    const withField = makeBundle("a1", { disciplines: ["MUSIC"] });
    expect(bundleHash(withField)).toBe(bundleHash(legacy));
  });

  it("another discipline, or a second one, changes the hash", () => {
    const legacy = makeBundle("a1");
    expect(bundleHash(makeBundle("a1", { disciplines: ["PAINTING"] }))).not.toBe(bundleHash(legacy));
    expect(bundleHash(makeBundle("a1", { disciplines: ["MUSIC", "LITERATURE"] }))).not.toBe(bundleHash(legacy));
  });
});
