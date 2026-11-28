import type { Config } from "../config.ts";
import type { ArtistBundle } from "../sources/types.ts";
import { systemPrompt, userMessage } from "./prompt.ts";
import { profileDraftFormat } from "./schema.ts";

/** Rough tokenizer rules: Cyrillic packs fewer characters into a token than Latin text, markup and numbers. */
export const CYRILLIC_CHARS_PER_TOKEN = 2.2;
export const OTHER_CHARS_PER_TOKEN = 3.5;
/** Output per artist including adaptive thinking, from the plan's estimate. */
export const OUTPUT_TOKENS_PER_ARTIST = 6000;
/** Message Batches cost half the price. */
export const BATCH_DISCOUNT = 0.5;
/** A 5-minute cache write costs 1.25× the input price. */
const CACHE_WRITE_FACTOR = 1.25;

/** USD per 1M tokens. A fallback may answer on another model, so the likely ones are listed too. */
export const PRICES: Record<string, { input: number; output: number; cacheRead: number }> = {
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2 },
  "claude-opus-5": { input: 5, output: 25, cacheRead: 0.5 },
  "claude-opus-4-8": { input: 5, output: 25, cacheRead: 0.5 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1 },
  "claude-fable-5-2": { input: 8, output: 40, cacheRead: 0.2 },
};
const DEFAULT_MODEL = "claude-opus-5-5";
/** Web search is billed per search on top of tokens: $10 per 1000 searches (web fetch costs only tokens). */
export const WEB_SEARCH_USD = 0.01;

export function priceOf(model: string): { input: number; output: number; cacheRead: number } {
  return PRICES[model] ?? PRICES[DEFAULT_MODEL]!;
}

export type Mode = "batch" | "direct";

/** Token usage of one Claude call, as recorded in the artist's state. */
export interface CallUsage {
  mode: Mode;
  /** The model that answered (after a fallback it differs from the requested one). */
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheCreationInputTokens: number;
  cacheReadInputTokens: number;
  /** Web searches made by the server-side tool during this call (research only). */
  webSearches?: number;
}

export interface CostEstimate {
  artists: number;
  inputTokens: number;
  outputTokens: number;
  usd: number;
}

/** Approximate token count: Cyrillic characters / 2.2 plus all other characters / 3.5. */
export function approxTokens(text: string): number {
  let cyrillic = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c >= 0x0400 && c <= 0x052f) cyrillic++;
  }
  return cyrillic / CYRILLIC_CHARS_PER_TOKEN + (text.length - cyrillic) / OTHER_CHARS_PER_TOKEN;
}

let fixedTokens: number | undefined;

/** Input tokens ≈ `approxTokens` of the system prompt, the output schema and the user message; 6000 output tokens per artist; no cache discount. */
export function estimateCost(bundles: ArtistBundle[], cfg: Pick<Config, "model">, mode: Mode): CostEstimate {
  if (bundles.length === 0) return { artists: 0, inputTokens: 0, outputTokens: 0, usd: 0 };
  const fixed = (fixedTokens ??= approxTokens(systemPrompt()) + approxTokens(JSON.stringify(profileDraftFormat())));
  const inputTokens = bundles.reduce((sum, b) => sum + Math.ceil(fixed + approxTokens(userMessage(b))), 0);
  const outputTokens = bundles.length * OUTPUT_TOKENS_PER_ARTIST;
  const p = priceOf(cfg.model);
  const usd = ((inputTokens * p.input + outputTokens * p.output) / 1e6) * (mode === "batch" ? BATCH_DISCOUNT : 1);
  return { artists: bundles.length, inputTokens, outputTokens, usd };
}

/** What the recorded calls cost, at each answering model's prices, plus web searches. */
export function usageCost(usages: CallUsage[]): number {
  let usd = 0;
  for (const u of usages) {
    const p = priceOf(u.model);
    const full = u.inputTokens * p.input + u.cacheCreationInputTokens * p.input * CACHE_WRITE_FACTOR + u.cacheReadInputTokens * p.cacheRead + u.outputTokens * p.output;
    usd += (full / 1e6) * (u.mode === "batch" ? BATCH_DISCOUNT : 1) + (u.webSearches ?? 0) * WEB_SEARCH_USD;
  }
  return usd;
}
