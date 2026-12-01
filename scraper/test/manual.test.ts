import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Discipline, EnrichmentTarget } from "../src/backend/types.ts";
import { draftPath, readDraft } from "../src/claude/drafts.ts";
import { checkManual, ingestManual, prepareManual, previousPath, proRussianHits, responsePath, skipPath, taskPath } from "../src/claude/manual.ts";
import { ARTS_PROMPT_VERSION } from "../src/claude/prompt.ts";
import type { ArtsProfileDraft } from "../src/claude/schema.ts";
import { readSpend } from "../src/claude/spend.ts";
import { needsSynthesis } from "../src/claude/synthesize.ts";
import { bundleHash, bundlePath } from "../src/collect/collect.ts";
import type { ArtistBundle } from "../src/sources/types.ts";
import { writeJsonAtomic } from "../src/store/files.ts";
import { readState, writeState } from "../src/store/state.ts";
import { makeBundle, validDraft } from "./helpers/claude.ts";

const MODEL = "claude-opus-5-5";

/** A painter with a ranked portrait, three works in the table and a work image. */
function painterBundle(id = "p1", over: { text?: string; disciplines?: Discipline[]; portrait?: boolean } = {}): ArtistBundle {
  const b = makeBundle(id, { kind: "PERSON", name: `Марія Малярка ${id}`, disciplines: over.disciplines ?? ["PAINTING"] } as Partial<EnrichmentTarget>);
  if (over.text) b.documents[0] = { ...b.documents[0]!, text: over.text };
  if (over.portrait !== false) b.candidates.photos[0] = { ...b.candidates.photos[0]!, rank: 1 };
  b.candidates.works = [
    { id: "work-wd-Q201", title: "Звірі", year: 1936, type: "PAINTING", url: "https://www.wikidata.org/wiki/Q201", sourceId: "wikidata", wikidataId: "Q201", relations: ["P800"] },
    { id: "work-wd-Q202", title: "Квіти", year: 1950, type: "PAINTING", url: "https://www.wikidata.org/wiki/Q202", sourceId: "wikidata", wikidataId: "Q202", relations: ["P170"] },
    { id: "work-wd-Q203", title: "Птахи", year: 1960, type: "PAINTING", url: "https://www.wikidata.org/wiki/Q203", sourceId: "wikidata", wikidataId: "Q203", relations: ["P170"] },
  ];
  b.candidates.music = [];
  return b;
}

function answer(over: Partial<ArtsProfileDraft> = {}): ArtsProfileDraft {
  return {
    ...validDraft(),
    music: [],
    photos: [{ candidateId: "photo-commons-1", alt: "Марія Малярка" }],
    works: ["work-wd-Q201", "work-wd-Q202", "work-wd-Q203"].map((candidateId) => ({ candidateId, title: null, type: "PAINTING" as const, year: null, documentIds: [] })),
    ...over,
  };
}

let dir: string;
let cfg: { model: string; dataDir: string };

async function seed(b: ArtistBundle): Promise<void> {
  await writeJsonAtomic(bundlePath(dir, b.artist.id), b);
  await writeState({ id: b.artist.id, slug: b.artist.slug, collect: { at: b.collectedAt, bundleHash: bundleHash(b), errors: [], disciplines: b.artist.disciplines ?? undefined } }, dir);
}

const write = (path: string, value: unknown) => writeFile(path, JSON.stringify(value), "utf8");

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "manual-"));
  cfg = { model: MODEL, dataDir: dir };
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("pro-Russian pre-scan", () => {
  const hits = (text: string) => proRussianHits(painterBundle("x", { text }));

  it("catches Russian state titles and prizes, support of the war, Myrotvorets, entry bans, collaboration", () => {
    for (const text of [
      "У 2008 році отримав звання Народний артист Росії.",
      "Заслужений художник Російської Федерації (2003).",
      "He was named People's Artist of Russia in 2010.",
      "Нагороджений орденом Дружби (2015).",
      "In 2014 she publicly supported the annexation of Crimea.",
      "У 2022 році підтримав російське вторгнення в Україну.",
      "Внесений до бази «Миротворець».",
      "СБУ заборонила йому в'їзд в Україну на п'ять років.",
      "He was banned from entering Ukraine.",
      "Проросійська колаборантка, «депутатка» так званої «ДНР».",
      "Пізніше став колаборантом окупаційної влади.",
    ]) expect(hits(text), text).not.toHaveLength(0);
  });

  it("does not take Soviet titles, the Ukrainian ones or condemnation for signs", () => {
    for (const text of [
      "Народний художник РРФСР (1965), Народний художник СРСР.",
      "Нагороджений орденом Дружби народів (1981).",
      "Народна художниця України, лауреатка Шевченківської премії.",
      "Засудила анексію Криму і вторгнення Росії.",
      "Order of Friendship of Peoples (1980).",
      "З 2017 року утримувався проросійською терористичною організацією «ДНР».",
      "Колаборація скульптора та співачки з'явилась у відеотрилогії.",
      "За миротворчу діяльність нагороджений медаллю.",
      "У 2022 році йому заборонили в'їзд в Росію.",
      "Він аналізував підтримку Путіна в деяких країнах Європи.",
      "Роман «Колаборант» (2022).",
      "He founded a battalion to fight against pro-Russian separatists.",
      `${"Життєпис. ".repeat(100)}Учився в заслуженого художника Росії Івана Петренка.`,
    ]) expect(hits(text), text).toHaveLength(0);
  });
});

describe("manual mode: prepare → answer → check → ingest", () => {
  it("writes a task with the arts prompt files, records a valid answer as a free draft, and does not take it again", async () => {
    const b = painterBundle();
    await seed(b);
    const p = await prepareManual(cfg);
    expect(p.prepared).toEqual(["p1"]);
    const task = await readFile(taskPath(dir, "p1"), "utf8");
    expect(task).toContain("Склади чернетку профілю цього митця");
    expect(task).toContain(responsePath(dir, "p1"));
    expect(await readFile(join(dir, "manual", "system-arts.md"), "utf8")).toContain("енциклопедії митців");

    await write(responsePath(dir, "p1"), answer());
    const c = await checkManual(cfg, "p1");
    expect(c).toMatchObject({ ok: true, works: 3, portrait: true });

    const s = await ingestManual(cfg);
    expect(s.done).toEqual(["p1"]);
    const draft = await readDraft(dir, "p1");
    expect(draft).toMatchObject({ mode: "manual", model: "claude-opus-5-5", promptVersion: ARTS_PROMPT_VERSION, bundleHash: bundleHash(b) });
    const state = await readState("p1", dir);
    expect(state?.synthesize).toMatchObject({ status: "done", usage: [] });
    expect(needsSynthesis(state, cfg)).toBe(false);
    expect((await readSpend(dir)).reduce((n, e) => n + e.usd, 0)).toBe(0);

    expect((await ingestManual(cfg)).done).toEqual([]);
    expect((await prepareManual(cfg)).prepared).toEqual([]);
  });

  it("an answer without the portrait first or with fewer than three works is recorded without a draft", async () => {
    await seed(painterBundle("a"));
    await seed(painterBundle("b"));
    await prepareManual(cfg);
    await write(responsePath(dir, "a"), answer({ works: answer().works.slice(0, 2) }));
    await write(responsePath(dir, "b"), answer({ photos: [{ candidateId: "photo-dz-1", alt: "x" }] }));
    expect(await checkManual(cfg, "a")).toMatchObject({ ok: true, works: 2, portrait: true });
    const s = await ingestManual(cfg);
    expect(s.done).toEqual([]);
    expect(s.criteria).toEqual([{ id: "a", works: 2, portrait: true }, { id: "b", works: 3, portrait: false }]);
    expect(await readDraft(dir, "a")).toBeNull();
    const state = await readState("a", dir);
    expect(state?.synthesize?.status).toBe("CRITERIA");
    expect(needsSynthesis(state, cfg)).toBe(false);
  });

  it("an answer naming an unknown candidate or citing a document it marked DIFFERENT stays for the pilot to fix", async () => {
    await seed(painterBundle());
    await prepareManual(cfg);
    await write(responsePath(dir, "p1"), answer({ works: [...answer().works, { candidateId: "work-nope", title: null, type: "PAINTING", year: null, documentIds: [] }], sourceChecks: [{ documentId: "wp-uk", verdict: "SAME" }, { documentId: "site", verdict: "DIFFERENT" }] }));
    const c = await checkManual(cfg, "p1");
    expect(c.ok).toBe(false);
    expect(c.issues).toEqual(expect.arrayContaining(["works: немає кандидата «work-nope»", "documentIds: «site» цитовано, хоча вердикт DIFFERENT"]));
    const s = await ingestManual(cfg);
    expect(s.invalid.map((x) => x.id)).toEqual(["p1"]);
    expect((await readState("p1", dir))?.synthesize).toBeUndefined();
  });

  it("a skip with evidence is recorded and never taken again; a skip without evidence is not", async () => {
    await seed(painterBundle("a"));
    await seed(painterBundle("b"));
    await prepareManual(cfg);
    await write(skipPath(dir, "a"), { reason: "PRO_RUSSIAN", evidence: "wp-uk: у 2014 році виступав у Криму на підтримку «референдуму»", documentIds: ["wp-uk"] });
    await write(skipPath(dir, "b"), { reason: "PRO_RUSSIAN", evidence: "", documentIds: [] });
    const s = await ingestManual(cfg);
    expect(s.skipped).toEqual([{ id: "a", reason: "PRO_RUSSIAN" }]);
    expect(s.invalid.map((x) => x.id)).toEqual(["b"]);
    const state = await readState("a", dir);
    expect(state?.synthesize).toMatchObject({ status: "SKIPPED", needsReview: true });
    expect(state?.synthesize?.error).toContain("PRO_RUSSIAN");
    expect(needsSynthesis(state, cfg)).toBe(false);
  });

  it("holds back pre-scan hits for the owner and leaves out artists without a portrait or material for works", async () => {
    await seed(painterBundle("ru", { text: "Народний артист Росії (2005)." }));
    await seed(painterBundle("noface", { portrait: false }));
    const thin = painterBundle("thin");
    thin.candidates.works = thin.candidates.works.slice(0, 1);
    await seed(thin);
    const p = await prepareManual(cfg);
    expect(p).toMatchObject({ prepared: [], flagged: 1, notPromising: 2 });
    const flagged = JSON.parse(await readFile(join(dir, "manual", "pro-russian.json"), "utf8"));
    expect(flagged.ru).toMatchObject({ name: "Марія Малярка ru", slug: "slug-ru" });
    expect(flagged.ru.hits[0].snippet).toContain("Народний артист Росії");
  });

  it("after the works cap is raised (D-151) only drafts the old cap cut are prepared again, with the old answer as the base", async () => {
    await seed(painterBundle("full"));
    await seed(painterBundle("short"));
    await seed(painterBundle("nofit"));
    await prepareManual(cfg);
    const docWorks = (n: number) => Array.from({ length: n }, (_, i) => ({ candidateId: null, title: `Твір ${i}`, type: "PAINTING" as const, year: 1900 + i, documentIds: ["wp-uk"] }));
    await write(responsePath(dir, "full"), answer({ works: docWorks(20) }));
    await write(responsePath(dir, "short"), answer({ works: docWorks(5) }));
    await write(responsePath(dir, "nofit"), answer({ works: docWorks(1) }));
    expect((await ingestManual(cfg)).done).toEqual(["full", "short"]);
    // as if the drafts were made with the first arts prompt
    for (const id of ["full", "short", "nofit"]) {
      const state = (await readState(id, dir))!;
      state.synthesize!.promptVersion = "2026-12-01.1";
      await writeState(state, dir);
      const meta = JSON.parse(await readFile(join(dir, "manual", "requests", `${id}.meta.json`), "utf8"));
      await write(join(dir, "manual", "requests", `${id}.meta.json`), { ...meta, promptVersion: "2026-12-01.1" });
    }
    for (const id of ["full", "short"]) {
      const file = (await readDraft(dir, id))!;
      await write(draftPath(dir, id), { ...file, promptVersion: "2026-12-01.1" });
    }
    // the recorded outcomes of the old prompt are not recorded again (a held artist stays held)
    const nofit = (await readState("nofit", dir))!;
    nofit.synthesize!.status = "HELD_OWNER";
    await writeState(nofit, dir);
    const again = await ingestManual(cfg);
    expect([again.done, again.criteria]).toEqual([[], []]);
    expect((await readState("nofit", dir))?.synthesize?.status).toBe("HELD_OWNER");
    const p = await prepareManual(cfg);
    expect(p.prepared).toEqual(["full"]);
    expect(JSON.parse(await readFile(previousPath(dir, "full"), "utf8")).works).toHaveLength(20);
    expect(await readFile(taskPath(dir, "full"), "utf8")).toContain(previousPath(dir, "full"));
    expect((await checkManual(cfg, "full")).issues).toEqual(["немає відповіді"]);
  });

  it("an answer to an older bundle is stale and the task is written again for the new one", async () => {
    const b = painterBundle();
    await seed(b);
    await prepareManual(cfg);
    await write(responsePath(dir, "p1"), answer());
    b.documents[0] = { ...b.documents[0]!, text: b.documents[0]!.text + " Новий факт." };
    await seed(b);
    expect((await ingestManual(cfg)).stale).toEqual(["p1"]);
    expect((await prepareManual(cfg)).prepared).toEqual(["p1"]);
    expect((await checkManual(cfg, "p1")).issues).toEqual(["немає відповіді"]);
  });
});
