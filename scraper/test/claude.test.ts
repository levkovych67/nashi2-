import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { createClaudeClient, hasCredentials } from "../src/claude/client.ts";
import { ARTS_OUTPUT_FACTOR, bundleTokens, cachedPrefixTokens, estimateCost, INPUT_CALIBRATION, MUSICIANS_RUN, musicOutputTokens, priorTokens, tokensUsd, usageCost } from "../src/claude/cost.ts";
import type { EnrichmentTarget } from "../src/backend/types.ts";
import { FALLBACK_BETA, interpretMessage, synthesizeDirect } from "../src/claude/direct.ts";
import { PROMPT_VERSION, requestParams, systemPrompt, userMessage } from "../src/claude/prompt.ts";
import { ProfileDraft, profileDraftFormat } from "../src/claude/schema.ts";
import type { Config } from "../src/config.ts";
import { FakeClaude, fakeMessage, makeBundle, okMessage, validDraft } from "./helpers/claude.ts";

const cfg = { model: "claude-opus-5-5", effort: "high", dataDir: "/nonexistent" } as const satisfies Pick<Config, "model" | "effort" | "dataDir">;

describe("ProfileDraft schema", () => {
  it("accepts a valid draft and a null biography", () => {
    expect(ProfileDraft.safeParse(validDraft()).success).toBe(true);
    expect(ProfileDraft.safeParse({ ...validDraft(), biography: null }).success).toBe(true);
  });

  it("rejects unknown verdicts and product kinds", () => {
    expect(ProfileDraft.safeParse({ ...validDraft(), sourceChecks: [{ documentId: "wp-uk", verdict: "MAYBE" }] }).success).toBe(false);
    expect(ProfileDraft.safeParse({ ...validDraft(), products: [{ title: "x", kind: "CAR", year: null, url: null, documentIds: [] }] }).success).toBe(false);
  });

  it("does not reject long lists: the caps are applied after Claude (assemble), not by the schema", () => {
    const many = Array.from({ length: 25 }, (_, i) => ({ candidateId: `c${i}`, alt: "a" }));
    expect(ProfileDraft.safeParse({ ...validDraft(), photos: many }).success).toBe(true);
  });

  it("gives a plain JSON schema for output_config.format that only uses supported keywords", () => {
    const f = profileDraftFormat();
    expect(f.type).toBe("json_schema");
    expect(JSON.parse(JSON.stringify(f))).toEqual(f); // no functions: fit for batch params
    const text = JSON.stringify(f.schema);
    for (const k of ["maxItems", "minLength", "maxLength", "\"minimum\"", "\"maximum\"", "multipleOf", "\"format\"", "9007199254740991"]) expect(text).not.toContain(k);
    expect(f.schema).toMatchObject({ type: "object", additionalProperties: false });
    expect((f.schema as { required: string[] }).required).toEqual(
      expect.arrayContaining(["sourceChecks", "biography", "photos", "works", "music", "videos", "projects", "products", "links", "needsReview", "reviewNotes"]),
    );
  });
});

describe("prompt", () => {
  it("has a fixed version and a byte-stable system prompt with no per-artist content", () => {
    expect(PROMPT_VERSION).toBe("2026-11-28.2");
    expect(systemPrompt()).toBe(systemPrompt());
    expect(systemPrompt()).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(systemPrompt()).toMatch(/українською/);
    for (const field of ["sourceChecks", "DIFFERENT", "documentIds", "needsReview", "usesWikipediaText", "candidateId"]) expect(systemPrompt()).toContain(field);
  });

  it("does not cite UNSURE or DIFFERENT documents and does not flag a profile for an UNSURE verdict alone", () => {
    const p = systemPrompt();
    expect(p).toMatch(/UNSURE або DIFFERENT не цитуй/);
    expect(p).not.toMatch(/хоча б один документ має вердикт UNSURE/);
    expect(p).toMatch(/needsReview = true лише тоді/);
  });

  it("userMessage shows the artist, every document and every candidate with its id and source", () => {
    const b = makeBundle("a1");
    const m = userMessage(b);
    expect(m).toContain("Гурт a1");
    expect(m).toContain("BAND");
    for (const d of b.documents) {
      expect(m).toContain(`<document id="${d.id}"`);
      expect(m).toContain(d.text);
    }
    const all = Object.values(b.candidates).flat();
    expect(all.length).toBeGreaterThan(8);
    for (const c of all) expect(m).toContain(c.id);
    for (const source of ["commons", "deezer", "mb", "wikidata", "youtube", "spotify"]) expect(m).toContain(source);
    // table cells are escaped: a pipe or a newline inside a title does not break the row
    expect(m).toContain("Там, \\| де нас нема");
    expect(m).toContain("Пісня (official video)");
    // sources of candidates that have no document are named for Claude
    expect(m).toMatch(/без документа[^\n]*commons/);
  });

  it("escapes a closing document tag inside the text", () => {
    const b = makeBundle("a1");
    b.documents[1]!.text = "до </document> після";
    const m = userMessage(b);
    expect(m.match(/<\/document>/g)).toHaveLength(b.documents.length);
  });

  it("requestParams: model, max_tokens, cached system, effort from config, structured output, no forbidden params", () => {
    const b = makeBundle("a1");
    const p = requestParams(b, cfg);
    expect(p.model).toBe("claude-opus-5-5");
    expect(p.max_tokens).toBe(16000);
    expect(p.system).toEqual([{ type: "text", text: systemPrompt(), cache_control: { type: "ephemeral" } }]);
    expect(p.messages).toEqual([{ role: "user", content: userMessage(b) }]);
    expect(p.output_config).toEqual({ effort: "high", format: profileDraftFormat() });
    expect(Object.keys(p).sort()).toEqual(["max_tokens", "messages", "model", "output_config", "system"]);
    const json = JSON.stringify(p);
    for (const k of ["budget_tokens", "temperature", "top_p", "top_k", "thinking", "stream", "fallbacks"]) expect(json).not.toContain(`"${k}"`);
    expect(requestParams(b, { ...cfg, effort: "low" }).output_config?.effort).toBe("low");
  });
});

describe("synthesizeDirect", () => {
  it("OK: sends the request with server-side fallbacks and returns the validated draft", async () => {
    const client = new FakeClaude();
    client.directReply = () => okMessage(validDraft("direct"), "claude-opus-5-5");
    const b = makeBundle("a1");
    const r = await synthesizeDirect(b, cfg, client);
    expect(r.status).toBe("OK");
    expect(r.draft).toEqual(validDraft("direct"));
    expect(r.model).toBe("claude-opus-5-5");
    expect(r.usage).toEqual([{ mode: "direct", model: "claude-opus-5-5", inputTokens: 1200, outputTokens: 3400, cacheCreationInputTokens: 0, cacheReadInputTokens: 2500 }]);
    expect(client.direct).toHaveLength(1);
    const sent = client.direct[0]!.params;
    expect(sent).toEqual({ ...requestParams(b, cfg), betas: [FALLBACK_BETA], fallbacks: "default" });
    expect(FALLBACK_BETA).toBe("server-side-fallback-2026-07-01");
  });

  it("records the model that actually answered after a fallback and reads the text after the fallback block", async () => {
    const client = new FakeClaude();
    client.directReply = () =>
      fakeMessage({
        model: "claude-opus-4-8",
        content: [
          { type: "fallback", from: { model: "claude-opus-5-5" }, to: { model: "claude-opus-4-8" } },
          { type: "text", text: JSON.stringify(validDraft("fb")), citations: null },
        ],
      });
    const r = await synthesizeDirect(makeBundle("a1"), cfg, client);
    expect(r.status).toBe("OK");
    expect(r.model).toBe("claude-opus-4-8");
    expect(r.draft?.reviewNotes).toEqual(["fb"]);
  });

  it("refusal → REFUSED with the stop details, without reading content", async () => {
    const client = new FakeClaude();
    client.directReply = () => fakeMessage({ stop_reason: "refusal", text: "{\"partial\":", stop_details: { type: "refusal", category: "cyber", explanation: "declined" } });
    const r = await synthesizeDirect(makeBundle("a1"), cfg, client);
    expect(r.status).toBe("REFUSED");
    expect(r.draft).toBeUndefined();
    expect(r.detail).toContain("cyber");
    expect(r.usage[0]?.outputTokens).toBe(3400);
  });

  it("max_tokens → TRUNCATED", async () => {
    const client = new FakeClaude();
    client.directReply = () => fakeMessage({ stop_reason: "max_tokens", text: "{\"sourceChecks\": [" });
    const r = await synthesizeDirect(makeBundle("a1"), cfg, client);
    expect(r.status).toBe("TRUNCATED");
    expect(r.draft).toBeUndefined();
  });

  it("invalid JSON or a draft that fails the schema → INVALID", async () => {
    const client = new FakeClaude();
    client.directReply = () => fakeMessage({ text: "not json" });
    expect((await synthesizeDirect(makeBundle("a1"), cfg, client)).status).toBe("INVALID");
    client.directReply = () => fakeMessage({ text: JSON.stringify({ ...validDraft(), needsReview: "yes" }) });
    const r = await synthesizeDirect(makeBundle("a1"), cfg, client);
    expect(r.status).toBe("INVALID");
    expect(r.detail).toContain("needsReview");
    client.directReply = () => fakeMessage({ content: [] });
    expect((await synthesizeDirect(makeBundle("a1"), cfg, client)).status).toBe("INVALID");
  });

  it("lets SDK errors through to the caller", async () => {
    const client = new FakeClaude();
    client.directReply = () => {
      throw new Anthropic.AuthenticationError(401, { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }, "invalid x-api-key", new Headers());
    };
    await expect(synthesizeDirect(makeBundle("a1"), cfg, client)).rejects.toBeInstanceOf(Anthropic.AuthenticationError);
  });

  it("interpretMessage tags batch usage", () => {
    const r = interpretMessage(okMessage(), "batch");
    expect(r.status).toBe("OK");
    expect(r.usage.map((u) => u.mode)).toEqual(["batch"]);
  });

  it("counts every attempt from usage.iterations at its own model (a declined attempt plus the fallback)", async () => {
    const client = new FakeClaude();
    const iterations = [
      { type: "message", model: null, input_tokens: 1000, output_tokens: 50, cache_creation_input_tokens: 0, cache_read_input_tokens: 2500, cache_creation: null },
      { type: "fallback_message", model: "claude-opus-4-8", input_tokens: 1100, output_tokens: 3000, cache_creation_input_tokens: 3600, cache_read_input_tokens: 0, cache_creation: null },
    ];
    client.directReply = () => fakeMessage({ text: JSON.stringify(validDraft()), model: "claude-opus-4-8", usage: { iterations } as never });
    const r = await synthesizeDirect(makeBundle("a1"), cfg, client);
    expect(r.usage).toEqual([
      { mode: "direct", model: "claude-opus-5-5", inputTokens: 1000, outputTokens: 50, cacheCreationInputTokens: 0, cacheReadInputTokens: 2500 },
      { mode: "direct", model: "claude-opus-4-8", inputTokens: 1100, outputTokens: 3000, cacheCreationInputTokens: 3600, cacheReadInputTokens: 0 },
    ]);
    expect(usageCost(r.usage)).toBeCloseTo((1000 * 4 + 50 * 20 + 2500 * 0.2) / 1e6 + (1100 * 5 + 3000 * 25 + 3600 * 5 * 1.25) / 1e6, 9);
  });
});

describe("estimateCost", () => {
  it("counts Cyrillic characters / 2.2 and other characters / 3.5, ×1.45 as measured on the musicians' run; the cached prefix at the cache price", () => {
    const small = makeBundle("a1");
    const cyrillic = makeBundle("a1");
    cyrillic.documents[0]!.text += "ж".repeat(35_000);
    const latin = makeBundle("a1");
    latin.documents[0]!.text += "x".repeat(35_000);
    const s = estimateCost([small], cfg, "direct");
    const c = estimateCost([cyrillic], cfg, "direct");
    const l = estimateCost([latin], cfg, "direct");
    expect(INPUT_CALIBRATION).toBe(1.45);
    expect(c.inputTokens - s.inputTokens).toBeGreaterThanOrEqual(23_066); // 35 000 / 2.2 × 1.45 ≈ 23 068
    expect(c.inputTokens - s.inputTokens).toBeLessThanOrEqual(23_070);
    expect(l.inputTokens - s.inputTokens).toBeGreaterThanOrEqual(14_499); // 35 000 / 3.5 × 1.45 = 14 500
    expect(l.inputTokens - s.inputTokens).toBeLessThanOrEqual(14_501);
    expect(s.artists).toBe(1);
    // the system prompt and the schema are read from the cache by every request
    expect(s.cacheReadTokens).toBe(cachedPrefixTokens("music"));
    expect(s.cacheReadTokens).toBeGreaterThan(Math.floor(systemPrompt().length / 3.5));
    expect(s.inputTokens).toBeGreaterThan(Math.floor(userMessage(small).length / 3.5));
    const chars = small.documents.reduce((n, d) => n + d.text.length, 0);
    expect(s.outputTokens).toBe(Math.round(musicOutputTokens(chars)));
    expect(s.usd).toBeCloseTo((s.inputTokens * 4 + s.cacheReadTokens * 0.2 + s.outputTokens * 20) / 1e6, 9);
  });

  it("output grows with the documents along the musicians' curve, flat past it; the arts profile writes 1.5× more", () => {
    expect(musicOutputTokens(0)).toBe(1470);
    expect(musicOutputTokens(1792)).toBe(1470);
    expect(musicOutputTokens(5148)).toBe(2666);
    expect(musicOutputTokens((5148 + 13377) / 2)).toBeCloseTo((2666 + 3876) / 2, 6);
    expect(musicOutputTokens(100_000)).toBe(4688);
    const music = makeBundle("a1");
    const arts = makeBundle("a1", { disciplines: ["LITERATURE"] } as Partial<EnrichmentTarget>);
    expect(bundleTokens(arts).output).toBe(Math.round(bundleTokens(music).output * ARTS_OUTPUT_FACTOR));
    expect(bundleTokens(arts).cacheRead).toBe(cachedPrefixTokens("arts"));
  });

  it("halves the price for batches and adds up artists", () => {
    const bundles = [makeBundle("a1"), makeBundle("a2"), makeBundle("a3")];
    const direct = estimateCost(bundles, cfg, "direct");
    const batch = estimateCost(bundles, cfg, "batch");
    expect(batch.artists).toBe(3);
    expect(batch.outputTokens).toBe(direct.outputTokens);
    expect(batch.inputTokens).toBe(direct.inputTokens);
    expect(batch.usd).toBeCloseTo(direct.usd / 2, 9);
    expect(estimateCost([], cfg, "batch")).toEqual({ artists: 0, inputTokens: 0, cacheReadTokens: 0, outputTokens: 0, usd: 0 });
  });

  it("applies a data dir's own calibration per profile", () => {
    const b = makeBundle("a1");
    const base = bundleTokens(b);
    const cal = bundleTokens(b, { music: { input: 2, output: 0.5, samples: 30 } });
    expect(Math.abs(cal.input - base.input * 2)).toBeLessThanOrEqual(1);
    expect(Math.abs(cal.output - base.output * 0.5)).toBeLessThanOrEqual(1);
    expect(bundleTokens(b, { arts: { input: 9, output: 9, samples: 30 } })).toEqual(base); // another profile's numbers do not apply
  });

  it("prices the musicians' run tokens at the $135.69 it cost, and its per-profile prior at ≈ $0.03", () => {
    const run = { mode: "batch" as const, model: "claude-opus-5-5", inputTokens: MUSICIANS_RUN.inputTokens, outputTokens: MUSICIANS_RUN.outputTokens, cacheCreationInputTokens: MUSICIANS_RUN.cacheWriteTokens, cacheReadInputTokens: MUSICIANS_RUN.cacheReadTokens };
    expect(usageCost([run])).toBeCloseTo(MUSICIANS_RUN.usd, 2);
    expect(tokensUsd(priorTokens("music"), "claude-opus-5-5", "batch")).toBeCloseTo(MUSICIANS_RUN.usd / MUSICIANS_RUN.profiles, 3);
    expect(tokensUsd(priorTokens("arts"), "claude-opus-5-5", "batch")).toBeGreaterThan(tokensUsd(priorTokens("music"), "claude-opus-5-5", "batch"));
  });

  it("usageCost prices recorded usage, with cache reads and writes and the batch discount", () => {
    const u = { model: "claude-opus-5-5", inputTokens: 1_000_000, outputTokens: 1_000_000, cacheCreationInputTokens: 1_000_000, cacheReadInputTokens: 1_000_000 };
    expect(usageCost([{ ...u, mode: "direct" }])).toBeCloseTo(4 + 20 + 5 + 0.2, 9);
    expect(usageCost([{ ...u, mode: "batch" }])).toBeCloseTo((4 + 20 + 5 + 0.2) / 2, 9);
    expect(usageCost([])).toBe(0);
  });
});

describe("credentials", () => {
  const noProfile = async () => null;
  const base = { model: "claude-opus-5-5", effort: "medium", anthropicApiKey: null } as Pick<Config, "model" | "effort" | "anthropicApiKey">;

  it("accepts an API key, an auth token or an `ant auth` profile the SDK can load", async () => {
    expect(await hasCredentials({ ...base, anthropicApiKey: "sk-ant-x" }, {}, noProfile)).toBe(true);
    expect(await hasCredentials(base, { ANTHROPIC_AUTH_TOKEN: "t" }, noProfile)).toBe(true);
    expect(await hasCredentials(base, {}, async () => ({ authentication: { type: "user_oauth" } }))).toBe(true);
    expect(await hasCredentials(base, {}, noProfile)).toBe(false);
    expect(
      await hasCredentials(base, {}, async () => {
        throw new Error("profile missing");
      }),
    ).toBe(false);
  });

  it("refuses with a clear Ukrainian message when there are none, without leaking anything", async () => {
    await expect(createClaudeClient(base, {}, noProfile)).rejects.toThrow(/ANTHROPIC_API_KEY.*scraper\/\.env.*ant auth login/s);
  });

  it("builds a client when a key is configured, without logging it", async () => {
    const client = await createClaudeClient({ ...base, anthropicApiKey: "sk-ant-secret" }, {}, noProfile);
    expect(typeof client.beta.messages.create).toBe("function");
    expect(typeof client.messages.batches.create).toBe("function");
  });
});
