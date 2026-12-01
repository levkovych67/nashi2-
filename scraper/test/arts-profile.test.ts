import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { assemble } from "../src/assemble/assemble.ts";
import { validateEnrichmentInput } from "../src/assemble/schema.ts";
import { DISCIPLINES, type Discipline, type EnrichmentTarget } from "../src/backend/types.ts";
import { collectBatches, readBatches, submitBatch } from "../src/claude/batch.ts";
import { interpretMessage } from "../src/claude/direct.ts";
import { readDraft } from "../src/claude/drafts.ts";
import { promptVersionFor } from "../src/claude/profiles.ts";
import { ARTS_PROMPT_VERSION, PROMPT_VERSION, requestParams, systemPrompt, userMessage } from "../src/claude/prompt.ts";
import { ArtsProfileDraft, profileDraftFormat, ProfileDraft, type ArtsProfileDraft as ArtsDraft } from "../src/claude/schema.ts";
import { needsSynthesis } from "../src/claude/synthesize.ts";
import { bundleHash, bundlePath } from "../src/collect/collect.ts";
import type { ArtistBundle } from "../src/sources/types.ts";
import { writeJsonAtomic } from "../src/store/files.ts";
import { readState, writeState } from "../src/store/state.ts";
import { FakeClaude, fakeMessage, makeBundle, okMessage, succeeded, validDraft } from "./helpers/claude.ts";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const cfg = { model: "claude-opus-5-5", effort: "medium" as const };

/** A painter's bundle: the musicians' test bundle plus works, a work image, ranks and depicts. */
function artsBundle(id = "p1", disciplines: Discipline[] = ["PAINTING"]): ArtistBundle {
  const b = makeBundle(id, { kind: "PERSON", name: "Марія Малярка", disciplines } as Partial<EnrichmentTarget>);
  b.documents.push({ id: "wp-en", kind: "WIKIPEDIA", title: "Mariia Maliarka", url: "https://en.wikipedia.org/wiki/Mariia_Maliarka", lang: "en", license: "CC BY-SA 4.0", text: "Her painting Beasts (1936) was shown in Paris." });
  b.candidates.photos[0] = { ...b.candidates.photos[0]!, rank: 1 };
  b.candidates.photos.push({ id: "photo-commons-9", url: "https://upload.wikimedia.org/beasts.jpg", thumbUrl: null, credit: { author: null, license: "Public domain", licenseUrl: null, sourceUrl: "https://commons.wikimedia.org/wiki/File:Beasts.jpg" }, storeAllowed: true, origin: "COMMONS", sourceId: "commons", role: "WORK", workId: "work-wd-Q201", depicts: ["Q5"] });
  b.candidates.works = [{ id: "work-wd-Q201", title: "Звірі", year: 1936, type: "PAINTING", url: "https://uk.wikipedia.org/wiki/Zviri", sourceId: "wikidata", wikidataId: "Q201", relations: ["P800", "P170"] }];
  b.candidates.music = [];
  return b;
}

function artsDraft(over: Partial<ArtsDraft> = {}): ArtsDraft {
  return {
    ...validDraft(),
    sourceChecks: [{ documentId: "wp-uk", verdict: "SAME" }, { documentId: "site", verdict: "SAME" }, { documentId: "wp-en", verdict: "SAME" }],
    photos: [{ candidateId: "photo-commons-1", alt: "Марія Малярка" }, { candidateId: "photo-commons-9", alt: "«Звірі», 1936" }],
    music: [],
    works: [
      { candidateId: "work-wd-Q201", title: null, type: "PAINTING", year: null, documentIds: [] },
      { candidateId: null, title: "Квіти", type: "PAINTING", year: 1950, documentIds: ["wp-en"] },
      { candidateId: null, title: "Вигаданий цикл", type: "PAINTING", year: 1960, documentIds: [] },
      { candidateId: null, title: "  ", type: "BOOK", year: null, documentIds: ["wp-uk"] },
      { candidateId: null, title: "Звірі", type: "PAINTING", year: 1936, documentIds: ["wp-uk"] },
      { candidateId: null, title: "Спогади", type: "BOOK", year: 3000, documentIds: ["wp-uk"] },
      { candidateId: "work-nope", title: null, type: "PAINTING", year: null, documentIds: [] },
    ],
    ...over,
  };
}

describe("the musicians' request does not change (no paid re-synthesis of 4483 profiles)", () => {
  it("system prompt, schema and the whole request are byte-identical to the pre-disciplines version", () => {
    expect(sha(systemPrompt())).toBe("9a993bb054490f0488af192e4e33dc6eaabbe227b0c219087088db5f85e39d0c");
    expect(sha(JSON.stringify(profileDraftFormat()))).toBe("d122028d45bd6824349c0df3ccd547fcc486cbe7ca4e5e66ceb05db9295ee23c");
    expect(sha(userMessage(makeBundle("a1")))).toBe("fcd12dcaead39124bed076f5d3840e61a5683e32bb6e7887f7e3c072443ce871");
    expect(sha(JSON.stringify(requestParams(makeBundle("a1"), cfg)))).toBe("7707b692f91f420f4ce6a00b1fc91c75e4e6c8ac57bf5fdffa43b823bd2351be");
    // and the same once the backend sends disciplines: [MUSIC]
    expect(requestParams(makeBundle("a1", { disciplines: ["MUSIC"] } as Partial<EnrichmentTarget>), cfg)).toEqual(requestParams(makeBundle("a1"), cfg));
  });

  it("keeps the musicians' prompt version; the arts profile has its own", () => {
    expect(promptVersionFor("music")).toBe(PROMPT_VERSION);
    expect(PROMPT_VERSION).toBe("2026-11-28.2");
    expect(promptVersionFor("arts")).toBe(ARTS_PROMPT_VERSION);
    expect(ARTS_PROMPT_VERSION).not.toBe(PROMPT_VERSION);
  });

  it("a synthesized musician is not selected again; an arts artist synthesized with another version is", () => {
    const synth = (promptVersion: string) => ({ at: "x", bundleHash: "h", promptVersion, model: "claude-opus-5-5", status: "done" });
    const musician = { id: "m", slug: "m", collect: { at: "x", bundleHash: "h", errors: [] }, synthesize: synth(PROMPT_VERSION) };
    expect(needsSynthesis(musician, cfg)).toBe(false);
    expect(needsSynthesis({ ...musician, collect: { ...musician.collect, disciplines: ["MUSIC"] } }, cfg)).toBe(false);
    const painter = { ...musician, collect: { ...musician.collect, disciplines: ["PAINTING" as const] } };
    expect(needsSynthesis(painter, cfg)).toBe(true);
    expect(needsSynthesis({ ...painter, synthesize: synth(ARTS_PROMPT_VERSION) }, cfg)).toBe(false);
  });
});

describe("the arts request (D-141)", () => {
  it("uses the arts prompt: a full 6–12 paragraph biography by periods, sources only, contradictions flagged, D-142 portrait order", () => {
    const params = requestParams(artsBundle(), cfg);
    const system = (params.system as { text: string; cache_control?: unknown }[])[0]!;
    expect(system.text).toBe(systemPrompt("arts"));
    expect(system.cache_control).toEqual({ type: "ephemeral" });
    for (const phrase of ["від 6 до 12 абзаців", "освіта", "творчий шлях за періодами", "ключові твори", "стиль", "визнання", "вплив і спадщина", "Не додавай нічого зі своїх знань", "Суперечність:", "Перше фото — портрет митця", "ROLE", "EXHIBITION", "MEDIA_WORK"]) {
      expect(system.text, phrase).toContain(phrase);
    }
    expect(systemPrompt("arts")).not.toMatch(/\d{4}-\d{2}-\d{2}|p1/); // byte-stable: nothing per artist or per day
    expect(params.output_config?.format).toEqual(profileDraftFormat("arts"));
    expect(JSON.stringify(params.output_config?.format)).toContain("MEDIA_WORK");
    expect(params).not.toHaveProperty("thinking");
    expect(params).not.toHaveProperty("temperature");
  });

  it("tells Claude the disciplines and shows the portrait priority, depicts, works of images and Wikidata relations", () => {
    const m = userMessage(artsBundle("p1", ["LITERATURE", "PAINTING"]));
    expect(m).toContain("Дисципліни: література (LITERATURE, основна), живопис і графіка (PAINTING)");
    expect(m).toContain("| id | джерело | походження | пріоритет | зображує | твір | зберігати |");
    expect(m).toMatch(/\| photo-commons-9 \| commons \| COMMONS \| — \| Q5 \| work-wd-Q201 \| так \|/);
    expect(m).toMatch(/\| work-wd-Q201 \| wikidata \| PAINTING \| 1936 \| Звірі \| P800 P170 \|/);
    expect(m).toContain("P800 — визначний твір");
  });
});

describe("draft schema per discipline", () => {
  it("every non-music discipline is checked with the arts schema; a music draft is not an arts draft", () => {
    for (const d of DISCIPLINES.filter((x) => x !== "MUSIC")) {
      const b = artsBundle("p1", [d]);
      const r = interpretMessage(okMessage(artsDraft()), "direct", "claude-opus-5-5", "arts");
      expect(r.status, d).toBe("OK");
      const { input } = assemble(b, r.draft!, "claude-opus-5-5");
      expect(validateEnrichmentInput(input), d).toBeNull();
    }
    expect(interpretMessage(okMessage(validDraft()), "direct", "claude-opus-5-5", "arts").status).toBe("INVALID");
    expect(interpretMessage(okMessage(artsDraft()), "direct", "claude-opus-5-5", "music").status).toBe("INVALID");
  });

  it("rejects an invented work type", () => {
    const bad = { ...artsDraft(), works: [{ candidateId: null, title: "Роман", type: "NOVEL", year: null, documentIds: ["wp-uk"] }] };
    expect(ArtsProfileDraft.safeParse(bad).success).toBe(false);
    expect(ProfileDraft.safeParse(validDraft()).success).toBe(true);
  });
});

describe("assemble for the arts profile", () => {
  it("takes table works with Claude's type, document works with a SAME source, drops the rest with reasons", () => {
    const { input, dropped } = assemble(artsBundle(), artsDraft(), "claude-opus-5-5");
    expect(input.works).toEqual([
      { title: "Звірі", year: 1936, type: "PAINTING", url: "https://uk.wikipedia.org/wiki/Zviri" },
      { title: "Квіти", year: 1950, type: "PAINTING", url: null },
      { title: "Спогади", year: null, type: "BOOK", url: null }, // year 3000 is a slip
    ]);
    const reasons = dropped.filter((d) => d.kind === "works").map((d) => d.reason);
    expect(reasons).toEqual(["немає джерела з вердиктом SAME", "порожня назва", "повтор", "невідомий candidateId"]);
    expect(input.images.map((i) => [i.alt, i.store])).toEqual([["Марія Малярка", true], ["«Звірі», 1936", true]]);
    expect(validateEnrichmentInput(input)).toBeNull();
  });

  it("a work from a document whose verdict is not SAME is dropped", () => {
    const d = artsDraft({ sourceChecks: [{ documentId: "wp-uk", verdict: "SAME" }, { documentId: "site", verdict: "SAME" }, { documentId: "wp-en", verdict: "DIFFERENT" }] });
    expect(assemble(artsBundle(), d, "m").input.works.map((w) => w.title)).not.toContain("Квіти");
  });

  it("keeps up to 100 works and a valid wire input (D-151)", () => {
    const works = Array.from({ length: 120 }, (_, i) => ({ candidateId: null, title: `Твір ${i}`, type: "PAINTING" as const, year: 1900 + i, documentIds: ["wp-uk"] }));
    const { input, dropped } = assemble(artsBundle(), artsDraft({ works }), "m");
    expect(input.works).toHaveLength(100);
    expect(dropped.filter((d) => d.kind === "works" && d.reason === "понад 100")).toHaveLength(20);
    expect(validateEnrichmentInput(input)).toBeNull();
  });

  it("a musician's draft assembles exactly as before (the contentHash of exported profiles stays)", () => {
    const b = makeBundle("a1");
    const r = assemble(b, validDraft(), "claude-opus-5-5");
    expect(r.input.works).toEqual([{ title: "Там, | де нас нема", year: 1998, type: "ALBUM", url: "https://musicbrainz.org/release-group/1" }]);
  });
});

describe("batches by profile", () => {
  let dir = "";
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "scraper-arts-batch-"));
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  async function seed(bundles: ArtistBundle[]): Promise<void> {
    for (const b of bundles) {
      await writeJsonAtomic(bundlePath(dir, b.artist.id), b);
      await writeState({ id: b.artist.id, slug: b.artist.slug, collect: { at: b.collectedAt, bundleHash: bundleHash(b), errors: [] } }, dir);
    }
  }

  it("puts musicians and arts artists in separate batches, each with its prompt version, and checks results with the right schema", async () => {
    const bundles = [makeBundle("m1"), artsBundle("p1"), makeBundle("m2"), artsBundle("p2", ["LITERATURE"])];
    await seed(bundles);
    const client = new FakeClaude();
    const c = { ...cfg, dataDir: dir, confirmUsd: 5 };
    const ids = await submitBatch(bundles, c, client);
    expect(ids).toEqual(["msgbatch_1", "msgbatch_2"]);
    const records = await readBatches(dir);
    expect(records.map((r) => [r.artistIds, r.promptVersion, r.profile ?? null])).toEqual([
      [["m1", "m2"], PROMPT_VERSION, null],
      [["p1", "p2"], ARTS_PROMPT_VERSION, "arts"],
    ]);
    expect(client.created[1]!.params.requests[0]!.params.system).toEqual(requestParams(artsBundle("p1"), cfg).system);

    client.end("msgbatch_1", [succeeded("m1", okMessage()), succeeded("m2", okMessage())]);
    client.end("msgbatch_2", [succeeded("p1", okMessage(artsDraft())), succeeded("p2", fakeMessage({ text: JSON.stringify(validDraft()) }))]);
    client.directReply = () => okMessage(artsDraft()); // p2's music-shaped answer is invalid for the arts schema: retried directly
    const s = await collectBatches(c, client);
    expect(s).toMatchObject({ done: 4, failed: 0, retried: 1 });
    expect((await readDraft(dir, "p1"))?.promptVersion).toBe(ARTS_PROMPT_VERSION);
    expect((await readDraft(dir, "p2"))?.promptVersion).toBe(ARTS_PROMPT_VERSION);
    expect((await readDraft(dir, "m1"))?.promptVersion).toBe(PROMPT_VERSION);
    expect((await readState("p2", dir))?.synthesize).toMatchObject({ status: "done", promptVersion: ARTS_PROMPT_VERSION });
  });
});
