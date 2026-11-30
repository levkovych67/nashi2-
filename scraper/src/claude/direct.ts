import type { BetaMessage } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import type { Message } from "@anthropic-ai/sdk/resources/messages/messages";
import type { ArtistBundle } from "../sources/types.ts";
import type { ClaudeClient } from "./client.ts";
import type { CallUsage, Mode } from "./cost.ts";
import type { Profile } from "../disciplines.ts";
import { bundleProfile, requestParams, type RequestConfig } from "./prompt.ts";
import { draftSchema, type AnyDraft } from "./schema.ts";

/** Server-side fallbacks: on a policy decline the API re-runs the request on a fallback model within the same call. */
export const FALLBACK_BETA = "server-side-fallback-2026-07-01";

export type DraftStatus = "OK" | "REFUSED" | "TRUNCATED" | "INVALID";

export interface DraftResult {
  status: DraftStatus;
  draft?: AnyDraft;
  /** One entry per sampling attempt (a declined attempt and its fallback are both billed); empty without usage. */
  usage: CallUsage[];
  /** The model that answered. */
  model: string;
  /** Why it is not OK: refusal category, validation issues. */
  detail?: string;
}

interface TokenCounts {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
}

const toUsage = (mode: Mode, model: string, u: TokenCounts): CallUsage => ({
  mode,
  model,
  inputTokens: u.input_tokens ?? 0,
  outputTokens: u.output_tokens ?? 0,
  cacheCreationInputTokens: u.cache_creation_input_tokens ?? 0,
  cacheReadInputTokens: u.cache_read_input_tokens ?? 0,
});

/**
 * Billed usage. With `usage.iterations` (e.g. a declined attempt followed by a server-side fallback) every attempt is
 * counted at its own model; a `message` entry without a model ran on the requested one.
 */
export function usageOf(message: Message | BetaMessage, mode: Mode, requestedModel: string): CallUsage[] {
  const u = message.usage as (TokenCounts & { iterations?: (TokenCounts & { model?: string | null })[] | null }) | undefined;
  if (!u) return [];
  if (u.iterations?.length) return u.iterations.map((it) => toUsage(mode, it.model ?? requestedModel, it));
  return [toUsage(mode, message.model, u)];
}

/** JSON text of the answer: text blocks after the last `fallback` switch point (a declined partial is never part of it). */
function answerText(message: Message | BetaMessage): string {
  const blocks = message.content as { type: string; text?: string }[];
  let start = 0;
  blocks.forEach((b, i) => {
    if (b.type === "fallback") start = i + 1;
  });
  return blocks
    .slice(start)
    .filter((b) => b.type === "text")
    .map((b) => b.text ?? "")
    .join("");
}

/**
 * Turns a Messages API response into a draft result, checked with the schema of the request's profile. `stop_reason`
 * is checked before the content is read.
 */
export function interpretMessage(message: Message | BetaMessage, mode: Mode, requestedModel: string = message.model, profile: Profile = "music"): DraftResult {
  const base = { usage: usageOf(message, mode, requestedModel), model: message.model };
  switch (message.stop_reason) {
    case "refusal": {
      const d = message.stop_details;
      return { ...base, status: "REFUSED", detail: d ? `refusal: ${d.category ?? "без категорії"}${d.explanation ? ` — ${d.explanation}` : ""}` : "refusal" };
    }
    case "max_tokens":
    case "model_context_window_exceeded":
      return { ...base, status: "TRUNCATED", detail: message.stop_reason };
  }
  const text = answerText(message);
  if (!text.trim()) return { ...base, status: "INVALID", detail: `порожня відповідь (stop_reason: ${message.stop_reason})` };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (e) {
    return { ...base, status: "INVALID", detail: `не JSON: ${e instanceof Error ? e.message : String(e)}` };
  }
  const parsed = draftSchema(profile).safeParse(json);
  if (!parsed.success) {
    const issues = parsed.error.issues.slice(0, 5).map((i) => `${i.path.join(".")}: ${i.message}`);
    return { ...base, status: "INVALID", detail: `не відповідає схемі: ${issues.join("; ")}` };
  }
  return { ...base, status: "OK", draft: parsed.data };
}

/**
 * One direct request for an artist, with server-side fallbacks. SDK errors (typed `Anthropic.*Error`) are left to the
 * caller, which decides whether to stop or record them (`classifyError`).
 */
export async function synthesizeDirect(bundle: ArtistBundle, cfg: RequestConfig, client: ClaudeClient): Promise<DraftResult> {
  const message = await client.beta.messages.create({ ...requestParams(bundle, cfg), betas: [FALLBACK_BETA], fallbacks: "default" });
  return interpretMessage(message, "direct", cfg.model, bundleProfile(bundle));
}
