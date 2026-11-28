import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { MessageCreateParamsNonStreaming as BetaCreateParams } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { EnrichmentTarget } from "../src/backend/types.ts";
import { bundleHash, bundlePath, runCollect } from "../src/collect/collect.ts";
import { usageCost } from "../src/claude/cost.ts";
import { FALLBACK_BETA } from "../src/claude/direct.ts";
import {
  BLOCKED_DOMAINS,
  documentChars,
  estimateResearch,
  isAllowedSourceUrl,
  MAX_CONTINUATIONS,
  RESEARCH_MAX_DOCUMENT_CHARS,
  research,
  researchParams,
  researchPath,
  runResearch,
} from "../src/claude/research.ts";
import type { ArtistBundle } from "../src/sources/types.ts";
import { writeJsonAtomic } from "../src/store/files.ts";
import { readState, writeState } from "../src/store/state.ts";
import { FakeClaude, fakeMessage, makeBundle } from "./helpers/claude.ts";

const cfg = { model: "claude-opus-5-5", effort: "medium", confirmUsd: 5 } as const;

const A = "https://lviv.example.ua/band-history";
const B = "https://festival.example.com/lineup/2019";
const C = "https://label.example.org/artists/band";

const searchUse = (id: string, query = "гурт") => ({ type: "server_tool_use", id, name: "web_search", input: { query } });
const searchResult = (id: string, results: { url: string; title: string }[]) => ({
  type: "web_search_tool_result",
  tool_use_id: id,
  content: results.map((r) => ({ type: "web_search_result", url: r.url, title: r.title, encrypted_content: "EqgfCioIARgB", page_age: null })),
});
const searchError = (id: string, code = "unavailable") => ({ type: "web_search_tool_result", tool_use_id: id, content: { type: "web_search_tool_result_error", error_code: code } });
const fetchUse = (id: string, url: string) => ({ type: "server_tool_use", id, name: "web_fetch", input: { url } });
const fetchResult = (id: string, url: string, title = "Сторінка") => ({
  type: "web_fetch_tool_result",
  tool_use_id: id,
  content: { type: "web_fetch_result", url, retrieved_at: null, content: { type: "document", source: { type: "text", media_type: "text/plain", data: "текст" }, title, citations: null } },
});
const fetchError = (id: string, code = "url_not_accessible") => ({ type: "web_fetch_tool_result", tool_use_id: id, content: { type: "web_fetch_tool_result_error", error_code: code } });
const text = (t: string, citations: unknown[] | null = null) => ({ type: "text", text: t, citations });
const reply = (content: unknown[], stop_reason = "end_turn", searches = 1) =>
  fakeMessage({ content, stop_reason, usage: { input_tokens: 20_000, output_tokens: 2_000, cache_read_input_tokens: 0, server_tool_use: { web_search_requests: searches, web_fetch_requests: 0 } as unknown as number } });

/** A bundle with too little text: research applies. */
const poor = (id = "p1") => makeBundle(id);
/** A bundle with enough text: no research. */
function rich(id = "r1"): ArtistBundle {
  const b = makeBundle(id);
  b.documents[0]!.text = "Довгий текст про гурт. ".repeat(200);
  return b;
}

function fakeWith(...replies: ReturnType<typeof reply>[]): FakeClaude {
  const fake = new FakeClaude();
  let i = 0;
  fake.directReply = () => replies[Math.min(i++, replies.length - 1)]!;
  return fake;
}

describe("research: which artists", () => {
  it("counts only non-research document text and researches below 3000 characters", () => {
    expect(RESEARCH_MAX_DOCUMENT_CHARS).toBe(3000);
    expect(documentChars(poor())).toBeLessThan(3000);
    expect(documentChars(rich())).toBeGreaterThanOrEqual(3000);
    const withResearch = poor();
    withResearch.documents.push({ id: "research", kind: "RESEARCH", title: "x", url: A, lang: "uk", license: null, text: "y".repeat(5000) });
    expect(documentChars(withResearch)).toBe(documentChars(poor()));
  });

  it("does not research a rich artist: no request at all", async () => {
    const fake = fakeWith(reply([text(`- Факт. <${A}>`)]));
    expect(await research(rich(), cfg, fake)).toBeNull();
    const outcome = await runResearch(rich(), cfg, fake);
    expect(outcome.status).toBe("RICH");
    expect(fake.calls).toEqual([]);
  });
});

describe("research: the request", () => {
  it("asks with web_search and web_fetch (max 5 uses each), blocked domains, fallbacks and the configured model and effort", () => {
    const p = researchParams(poor(), cfg) as BetaCreateParams & Record<string, unknown>;
    expect(p.model).toBe("claude-opus-5-5");
    expect(p.output_config).toEqual({ effort: "medium" });
    expect(p.betas).toEqual([FALLBACK_BETA]);
    expect(p.fallbacks).toBe("default");
    const tools = p.tools as unknown as Record<string, unknown>[];
    expect(tools.map((t) => [t.type, t.name, t.max_uses])).toEqual([
      ["web_search_20260209", "web_search", 5],
      ["web_fetch_20260209", "web_fetch", 5],
    ]);
    for (const t of tools) {
      expect(t.blocked_domains).toEqual(BLOCKED_DOMAINS);
      expect(t).not.toHaveProperty("allowed_domains"); // never both on one tool
    }
    // no sampling parameters, no thinking budget, no prefill
    for (const key of ["temperature", "top_p", "top_k", "thinking"]) expect(p).not.toHaveProperty(key);
    expect(p.messages).toHaveLength(1);
    expect(p.messages[0]!.role).toBe("user");
    expect(String(p.messages[0]!.content)).toContain("Гурт p1");
    expect(String(p.messages[0]!.content)).toContain("https://uk.wikipedia.org/wiki/p1"); // pages already in the bundle are named
  });

  it("blocks Russian hosts and social networks with entries the API accepts: plain ASCII hostnames, no bare TLDs", () => {
    expect(BLOCKED_DOMAINS.length).toBeLessThanOrEqual(64);
    expect(new Set(BLOCKED_DOMAINS).size).toBe(BLOCKED_DOMAINS.length);
    for (const d of BLOCKED_DOMAINS) expect(d).toMatch(/^(?!-)[a-z0-9-]+(\.[a-z0-9-]+)+$/);
    for (const d of ["facebook.com", "instagram.com", "tiktok.com", "x.com", "twitter.com", "vk.com", "ok.ru", "yandex.ru", "mail.ru", "dzen.ru"]) expect(BLOCKED_DOMAINS).toContain(d);
  });

  it("tells source URLs apart: Russian TLDs (.ru, .su, .рф) and social networks are not allowed", () => {
    for (const u of ["https://lenta.ru/news/1", "https://music.yandex.ru/artist/1", "http://old.example.su/", "https://пример.рф/гурт", "https://www.instagram.com/band", "https://m.facebook.com/band", "https://x.com/band", "https://mobile.twitter.com/band", "ftp://example.com/x", "not a url"]) {
      expect(isAllowedSourceUrl(u), u).toBe(false);
    }
    for (const u of [A, "https://box.com/x", "https://uk.wikipedia.org/wiki/Гурт", "https://suspilne.media/culture/1", "https://rusnak.example.ua/"]) expect(isAllowedSourceUrl(u), u).toBe(true);
  });
});

describe("research: the answer", () => {
  it("continues a pause_turn by sending the paused content back, without an extra user message", async () => {
    const first = reply([searchUse("s1"), searchResult("s1", [{ url: A, title: "Історія гурту" }])], "pause_turn");
    const fake = fakeWith(first, reply([text(`- Гурт заснували 1994 року у Львові. <${A}>`)]));
    const outcome = await runResearch(poor(), cfg, fake);
    expect(fake.direct).toHaveLength(2);
    const [call1, call2] = fake.direct.map((d) => d.params);
    expect(call1!.messages).toHaveLength(1);
    expect(call2!.messages).toHaveLength(2);
    expect(call2!.messages[0]).toEqual(call1!.messages[0]);
    expect(call2!.messages[1]).toEqual({ role: "assistant", content: first.content });
    expect(call2!.tools).toEqual(call1!.tools);
    expect(outcome.status).toBe("OK");
    expect(outcome.document?.text).toContain("Гурт заснували 1994 року у Львові.");
    expect(outcome.document?.sources).toEqual([{ title: "Історія гурту", url: A }]);
    expect(outcome.usage).toHaveLength(2); // both requests are billed
  });

  it(`stops after ${MAX_CONTINUATIONS} continuations and gives no document`, async () => {
    const paused = reply([searchUse("s1"), searchResult("s1", [{ url: A, title: "a" }])], "pause_turn");
    const fake = fakeWith(paused);
    const outcome = await runResearch(poor(), cfg, fake);
    expect(MAX_CONTINUATIONS).toBe(3);
    expect(fake.direct).toHaveLength(1 + MAX_CONTINUATIONS);
    expect(outcome.status).toBe("PAUSED");
    expect(outcome.document).toBeNull();
    expect(outcome.usage).toHaveLength(1 + MAX_CONTINUATIONS);
  });

  it("does not throw on web_search and web_fetch errors returned as result blocks", async () => {
    const fake = fakeWith(
      reply([
        searchUse("s1"),
        searchError("s1", "unavailable"),
        searchUse("s2"),
        searchResult("s2", [{ url: A, title: "Історія" }]),
        fetchUse("f1", B),
        fetchError("f1", "url_not_accessible"),
        text(`- Перший альбом вийшов 1998 року. <${A}>\n- Факт зі сторінки, яку не вдалося відкрити. <${B}>`),
      ]),
    );
    const outcome = await runResearch(poor(), cfg, fake);
    expect(outcome.status).toBe("OK");
    // B was only asked for (server_tool_use), the fetch failed: it is not a source
    expect(outcome.document?.sources.map((s) => s.url)).toEqual([A]);
    expect(outcome.document?.text).not.toContain("не вдалося відкрити");

    const failing = fakeWith(reply([searchUse("s1"), searchError("s1", "too_many_requests"), text("ФАКТІВ НЕМАЄ")]));
    await expect(research(poor(), cfg, failing)).resolves.toBeNull();
    expect((await runResearch(poor(), cfg, failing)).status).toBe("EMPTY");
  });

  it("keeps only facts with an allowed source URL that the tools actually returned", async () => {
    const fake = fakeWith(
      reply([
        searchUse("s1"),
        searchResult("s1", [
          { url: A, title: "Історія" },
          { url: "https://lenta.ru/articles/band", title: "ru" },
          { url: "https://www.instagram.com/band/", title: "ig" },
        ]),
        fetchUse("f1", B),
        fetchResult("f1", B, "Лайнап 2019"),
        text(
          [
            "Ось що вдалося знайти:",
            `- Гурт виступав на фестивалі 2019 року. <${B}>`,
            "- Факт із російського сайту. <https://lenta.ru/articles/band>",
            "- Факт з інстаграму. <https://www.instagram.com/band/>",
            "- Факт із вигаданою адресою. <https://made-up.example.com/page>",
            "- Факт без джерела.",
            `- Факт з двома джерелами, одне заборонене. <https://lenta.ru/articles/band> <${A}>`,
          ].join("\n"),
        ),
      ]),
    );
    const outcome = await runResearch(poor(), cfg, fake);
    const doc = outcome.document!;
    expect(doc).toMatchObject({ id: "research", kind: "RESEARCH", lang: "uk", license: null, url: B });
    expect(doc.text).toContain("Гурт виступав на фестивалі 2019 року.");
    expect(doc.text).toContain("Факт з двома джерелами, одне заборонене.");
    for (const gone of ["російського", "інстаграму", "вигаданою", "без джерела", "Ось що", "lenta.ru", "instagram", "made-up"]) expect(doc.text).not.toContain(gone);
    expect(doc.sources).toEqual([
      { title: "Лайнап 2019", url: B },
      { title: "Історія", url: A },
    ]);
    expect(outcome.facts).toBe(2);
    expect(outcome.dropped).toBe(4);
  });

  it("takes a source from the citations of the text when the line itself has no URL", async () => {
    const citation = { type: "web_search_result_location", url: C, title: "Лейбл", cited_text: "…", encrypted_index: "x" };
    const fake = fakeWith(reply([searchUse("s1"), searchResult("s1", [{ url: C, title: "Лейбл" }]), text("- "), text("Гурт підписав контракт з лейблом.", [citation]), text("\n")]));
    const doc = await research(poor(), cfg, fake);
    expect(doc?.text).toContain("Гурт підписав контракт з лейблом.");
    expect(doc?.sources).toEqual([{ title: "Лейбл", url: C }]);
  });

  it("ignores text before a fallback switch point", async () => {
    const fake = fakeWith(
      reply([searchUse("s1"), searchResult("s1", [{ url: A, title: "a" }]), text(`- Відхилена спроба. <${A}>`), { type: "fallback", from: { model: "claude-opus-5-5" }, to: { model: "claude-opus-4-8" } }, text(`- Прийнятий факт. <${A}>`)]),
    );
    const doc = await research(poor(), cfg, fake);
    expect(doc?.text).toContain("Прийнятий факт.");
    expect(doc?.text).not.toContain("Відхилена спроба.");
  });

  it("gives no document on refusal or a cut-off answer, without throwing", async () => {
    const refused = await runResearch(poor(), cfg, fakeWith(fakeMessage({ stop_reason: "refusal", content: [], stop_details: { type: "refusal", category: "cyber", explanation: null } })));
    expect(refused).toMatchObject({ status: "REFUSED", document: null });
    const cut = await runResearch(poor(), cfg, fakeWith(reply([searchUse("s1"), searchResult("s1", [{ url: A, title: "a" }]), text(`- Факт. <${A}>\n- Обірва`)], "max_tokens")));
    expect(cut).toMatchObject({ status: "TRUNCATED", document: null });
  });

  it("records web searches in the usage and prices them at $10 per 1000", async () => {
    const outcome = await runResearch(poor(), cfg, fakeWith(reply([searchUse("s1"), searchResult("s1", [{ url: A, title: "a" }]), text(`- Факт. <${A}>`)], "end_turn", 4)));
    expect(outcome.usage[0]!.webSearches).toBe(4);
    const withoutSearches = usageCost([{ ...outcome.usage[0]!, webSearches: 0 }]);
    expect(usageCost(outcome.usage) - withoutSearches).toBeCloseTo(0.04, 6);
  });
});

describe("collect --research", () => {
  let dir = "";
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "scraper-research-"));
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  const NOW = Date.parse("2026-11-28T10:00:00Z");
  const now = () => NOW;
  const targetOf = (b: ArtistBundle): EnrichmentTarget => ({ ...b.artist, wikidataId: null, wikiTitle: null, links: [] }) as EnrichmentTarget;

  /** Fresh bundles and state on disk, so `runCollect` collects nothing and only researches. */
  async function seed(bundles: ArtistBundle[]): Promise<EnrichmentTarget[]> {
    for (const b of bundles) {
      await writeJsonAtomic(bundlePath(dir, b.artist.id), b);
      await writeState({ id: b.artist.id, slug: b.artist.slug, collect: { at: new Date(NOW).toISOString(), bundleHash: bundleHash(b), errors: [] } }, dir);
    }
    return bundles.map(targetOf);
  }

  const answer = () => reply([searchUse("s1"), searchResult("s1", [{ url: A, title: "Історія" }]), text(`- Гурт заснували 1994 року. <${A}>`)], "end_turn", 2);

  it("puts the estimate in the cost guard: above SCRAPER_CONFIRM_USD nothing is sent without --yes", async () => {
    const targets = await seed([poor("p1"), poor("p2"), rich("r1")]);
    const fake = fakeWith(answer());
    let created = 0;
    const client = () => (created++, fake);
    const perArtist = estimateResearch(1, cfg).usd;
    expect(perArtist).toBeGreaterThan(0.05); // tokens plus 5 searches
    const research = { cfg: { ...cfg, confirmUsd: perArtist * 1.5 }, client };
    await expect(runCollect(targets, { dataDir: dir, now, research })).rejects.toThrow(/SCRAPER_CONFIRM_USD[\s\S]*--yes/);
    expect(created).toBe(0);
    expect(fake.calls).toEqual([]);

    const s = await runCollect(targets, { dataDir: dir, now, research: { ...research, yes: true } });
    expect(fake.direct).toHaveLength(2); // the rich artist is not researched
    expect(s.research).toMatchObject({ eligible: 2, done: 2, empty: 0, failed: 0 });
    expect(s.research!.estimateUsd).toBeCloseTo(perArtist * 2, 6);
  });

  it("adds the research document to the bundle, updates the hash and records usage; a second run does not pay again", async () => {
    const [target] = await seed([poor("p1")]);
    const before = (await readState("p1", dir))!.collect!.bundleHash;
    const fake = fakeWith(answer());
    await runCollect([target!], { dataDir: dir, now, research: { cfg, client: () => fake } });

    const bundle = JSON.parse(await readFile(bundlePath(dir, "p1"), "utf8")) as ArtistBundle;
    expect(bundle.documents.map((d) => d.id)).toEqual(["wp-uk", "site", "research"]);
    const state = (await readState("p1", dir))!;
    expect(state.collect!.bundleHash).toBe(bundleHash(bundle));
    expect(state.collect!.bundleHash).not.toBe(before); // so synthesize runs again
    expect(state.research).toMatchObject({ status: "OK", facts: 1 });
    expect(state.research!.usage[0]!.webSearches).toBe(2);
    const record = JSON.parse(await readFile(researchPath(dir, "p1"), "utf8"));
    expect(record.document.id).toBe("research");

    await runCollect([target!], { dataDir: dir, now, research: { cfg, client: () => fake } });
    expect(fake.direct).toHaveLength(1);
  });

  it("keeps a stored research document when the artist is collected again without --research", async () => {
    const [target] = await seed([poor("p1")]);
    const fake = fakeWith(answer());
    await runCollect([target!], { dataDir: dir, now, research: { cfg, client: () => fake } });
    await runCollect([target!], { dataDir: dir, now, force: true, fetchImpl: (async () => new Response("{}", { status: 404 })) as typeof fetch, sleep: async () => {} });
    const bundle = JSON.parse(await readFile(bundlePath(dir, "p1"), "utf8")) as ArtistBundle;
    expect(bundle.documents.map((d) => d.id)).toEqual(["research"]);
    expect((await readState("p1", dir))!.collect!.bundleHash).toBe(bundleHash(bundle));
    expect(fake.direct).toHaveLength(1);
  });

  it("records an artist whose request the API rejected (400) and goes on", async () => {
    const targets = await seed([poor("p1"), poor("p2")]);
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const fake = new FakeClaude();
    let n = 0;
    fake.directReply = () => {
      if (n++ === 0) throw new Anthropic.BadRequestError(400, { type: "error", error: { type: "invalid_request_error", message: "bad domain" } }, "bad domain", new Headers());
      return answer();
    };
    const s = await runCollect(targets, { dataDir: dir, now, research: { cfg, client: () => fake } });
    expect(s.research).toMatchObject({ done: 1, failed: 1 });
    expect((await readState("p1", dir))!.research).toMatchObject({ status: "ERRORED" });
    expect((await readState("p2", dir))!.research).toMatchObject({ status: "OK" });
    // a rejected request is not billed and may come from our own request (fixed later): it is tried again next time
    const calls = fake.direct.length;
    const again = await runCollect(targets, { dataDir: dir, now, research: { cfg, client: () => fake } });
    expect(again.research).toMatchObject({ eligible: 1, done: 1 });
    expect(fake.direct.length).toBe(calls + 1);
  });
});
