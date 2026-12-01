import type { Config } from "../config.ts";
import type { Profile } from "../disciplines.ts";
import type { ArtistBundle } from "../sources/types.ts";
import { bundleProfile, systemPrompt, userMessage } from "./prompt.ts";
import { profileDraftFormat } from "./schema.ts";

/** Rough tokenizer rules: Cyrillic packs fewer characters into a token than Latin text, markup and numbers. */
export const CYRILLIC_CHARS_PER_TOKEN = 2.2;
export const OTHER_CHARS_PER_TOKEN = 3.5;
/** Message Batches cost half the price. */
export const BATCH_DISCOUNT = 0.5;
/** A 5-minute cache write costs 1.25× the input price. */
const CACHE_WRITE_FACTOR = 1.25;

/**
 * The musicians' run (D-149's reference): 4483 profiles synthesized in Message Batches on claude-opus-5-5, effort
 * medium, 2026-11-29 (`report` of that data dir). Every request read the system prompt and the schema from the cache.
 */
export const MUSICIANS_RUN = {
  profiles: 4483,
  inputTokens: 18_433_483,
  outputTokens: 9_685_105,
  cacheReadTokens: 19_653_570,
  cacheWriteTokens: 4_385,
  usd: 135.69,
} as const;

/**
 * Real tokens per `approxTokens` unit, measured on that run against its bundles: the user message counted 4112 real
 * tokens per profile for 2843 estimated (×1.45), the cached system prompt and schema 4384 for 3140 (×1.40).
 */
export const INPUT_CALIBRATION = 1.45;
export const CACHED_CALIBRATION = 1.4;

/**
 * Output tokens (adaptive thinking included) by the characters of the bundle's documents, measured on that run as the
 * mean of each size band (under 3k, 3–10k, 10–20k, over 20k characters): linear between the points, flat outside.
 * On average 2160 output tokens per musician.
 */
export const MUSIC_OUTPUT_CURVE: readonly (readonly [number, number])[] = [
  [1792, 1470],
  [5148, 2666],
  [13377, 3876],
  [26923, 4688],
];

/**
 * An assumption until the first arts batch is collected (then `observedCalibration` replaces it with real numbers):
 * a biography of 6–12 paragraphs instead of 3–10 and works typed and taken from the documents too → 1.5× the
 * musicians' output for the same documents.
 */
export const ARTS_OUTPUT_FACTOR = 1.5;

/** Mean characters of a musician's documents in that run. */
export const MUSICIANS_MEAN_DOCUMENT_CHARS = 4385;

/**
 * Per profile, for an artist not collected yet (no bundle to measure): the musicians' run means; for the arts profile
 * twice the documents (both full articles) and the works table — so twice the user message and the curve's output at
 * twice the musicians' mean documents, `ARTS_OUTPUT_FACTOR` times longer. An assumption: `collect` (free) gives real
 * bundles and an exact estimate; on the most notable artists (long articles in both languages) it is 2–3× higher.
 */
export const PRIOR_USER_TOKENS: Record<Profile, number> = { music: 4112, arts: 8224 };
export const PRIOR_OUTPUT_TOKENS: Record<Profile, number> = {
  music: 2160,
  arts: Math.round(musicOutputTokens(2 * MUSICIANS_MEAN_DOCUMENT_CHARS) * ARTS_OUTPUT_FACTOR),
};

/** USD per 1M tokens. A fallback may answer on another model, so the likely ones are listed too. */
export const PRICES: Record<string, { input: number; output: number; cacheRead: number }> = {
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2 },
  "claude-opus-5": { input: 5, output: 25, cacheRead: 0.5 },
  "claude-opus-4-8": { input: 5, output: 25, cacheRead: 0.5 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1 },
  // up to 100K tokens of prompt; cache reads at a tenth of the input price, as for the rest of the family
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01 },
  "claude-fable-5-2": { input: 8, output: 40, cacheRead: 0.2 },
};
/** The models `report --estimate` prices a selection for (the configured model first). */
export const ESTIMATE_MODELS = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5", "claude-opus-5", "claude-fable-5-2"];
const DEFAULT_MODEL = "claude-opus-5-5";
/** Web search is billed per search on top of tokens: $10 per 1000 searches (web fetch costs only tokens). */
export const WEB_SEARCH_USD = 0.01;

export function priceOf(model: string): { input: number; output: number; cacheRead: number } {
  return PRICES[model] ?? PRICES[DEFAULT_MODEL]!;
}

/** `manual`: written in a Claude Code session from the same prompt (`manual-*` commands), no API usage. */
export type Mode = "batch" | "direct" | "manual";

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

/** Expected tokens of one synthesis request: uncached input, the cached prefix read from cache, output. */
export interface TokenEstimate {
  input: number;
  cacheRead: number;
  output: number;
}

export interface CostEstimate {
  artists: number;
  /** Uncached input (the artist's own message). */
  inputTokens: number;
  /** The system prompt and the schema, read from the prompt cache by every request. */
  cacheReadTokens: number;
  outputTokens: number;
  usd: number;
}

/** Multipliers on top of the musicians' run calibration, from this data dir's own finished syntheses (1 without any). */
export interface Calibration {
  input: number;
  output: number;
  /** Profiles the factors were measured on (0: the musicians' run alone). */
  samples: number;
}

export const NO_CALIBRATION: Calibration = { input: 1, output: 1, samples: 0 };
export type Calibrations = Partial<Record<Profile, Calibration>>;

/** Approximate token count: Cyrillic characters / 2.2 plus all other characters / 3.5. */
export function approxTokens(text: string): number {
  let cyrillic = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c >= 0x0400 && c <= 0x052f) cyrillic++;
  }
  return cyrillic / CYRILLIC_CHARS_PER_TOKEN + (text.length - cyrillic) / OTHER_CHARS_PER_TOKEN;
}

const fixedTokens = new Map<Profile, number>();

/** The cached prefix of a profile's requests (system prompt + schema), in real tokens. */
export function cachedPrefixTokens(profile: Profile): number {
  let t = fixedTokens.get(profile);
  if (t === undefined) {
    t = Math.round((approxTokens(systemPrompt(profile)) + approxTokens(JSON.stringify(profileDraftFormat(profile)))) * CACHED_CALIBRATION);
    fixedTokens.set(profile, t);
  }
  return t;
}

/** Linear interpolation on `MUSIC_OUTPUT_CURVE`, flat outside it. */
export function musicOutputTokens(documentChars: number): number {
  const pts = MUSIC_OUTPUT_CURVE;
  if (documentChars <= pts[0]![0]) return pts[0]![1];
  for (let i = 1; i < pts.length; i++) {
    const [x1, y1] = pts[i]!;
    if (documentChars <= x1) {
      const [x0, y0] = pts[i - 1]!;
      return y0 + ((documentChars - x0) / (x1 - x0)) * (y1 - y0);
    }
  }
  return pts[pts.length - 1]![1];
}

/** Expected tokens of one artist's synthesis request, calibrated on the musicians' run (and on `calibration`). */
export function bundleTokens(bundle: ArtistBundle, calibration: Calibrations = {}): TokenEstimate {
  const profile = bundleProfile(bundle);
  const cal = calibration[profile] ?? NO_CALIBRATION;
  const documentChars = bundle.documents.reduce((n, d) => n + d.text.length, 0);
  const output = musicOutputTokens(documentChars) * (profile === "arts" ? ARTS_OUTPUT_FACTOR : 1);
  return {
    input: Math.round(approxTokens(userMessage(bundle)) * INPUT_CALIBRATION * cal.input),
    cacheRead: Math.round(cachedPrefixTokens(profile) * cal.input),
    output: Math.round(output * cal.output),
  };
}

/** Expected tokens for an artist with no bundle yet (see `PRIOR_USER_TOKENS`). */
export function priorTokens(profile: Profile, calibration: Calibrations = {}): TokenEstimate {
  const cal = calibration[profile] ?? NO_CALIBRATION;
  return {
    input: Math.round(PRIOR_USER_TOKENS[profile] * cal.input),
    cacheRead: Math.round(cachedPrefixTokens(profile) * cal.input),
    output: Math.round(PRIOR_OUTPUT_TOKENS[profile] * cal.output),
  };
}

/** USD of the given tokens at a model's prices (cache reads at the cache price), halved in batch mode. */
export function tokensUsd(t: TokenEstimate, model: string, mode: Mode): number {
  const p = priceOf(model);
  return ((t.input * p.input + t.cacheRead * p.cacheRead + t.output * p.output) / 1e6) * (mode === "batch" ? BATCH_DISCOUNT : 1);
}

export function emptyEstimate(): CostEstimate {
  return { artists: 0, inputTokens: 0, cacheReadTokens: 0, outputTokens: 0, usd: 0 };
}

/** Adds one artist's tokens to a running estimate. */
export function addTokens(total: CostEstimate, t: TokenEstimate, model: string, mode: Mode): CostEstimate {
  total.artists++;
  total.inputTokens += t.input;
  total.cacheReadTokens += t.cacheRead;
  total.outputTokens += t.output;
  total.usd += tokensUsd(t, model, mode);
  return total;
}

/**
 * The expected cost of synthesizing these bundles: calibrated on the musicians' run (`INPUT_CALIBRATION`,
 * `MUSIC_OUTPUT_CURVE`, `ARTS_OUTPUT_FACTOR`), the cached prefix at the cache price, batches at half price. On that
 * run's own 4483 bundles it gives $134.99 ($0.0301 a profile) against the $135.69 actually paid.
 */
export function estimateCost(bundles: ArtistBundle[], cfg: Pick<Config, "model">, mode: Mode, calibration: Calibrations = {}): CostEstimate {
  const total = emptyEstimate();
  for (const b of bundles) addTokens(total, bundleTokens(b, calibration), cfg.model, mode);
  return total;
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
