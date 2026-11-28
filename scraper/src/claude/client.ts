import Anthropic from "@anthropic-ai/sdk";
import { loadConfig as loadAnthropicProfile } from "@anthropic-ai/sdk/lib/credentials";
import type { BetaMessage, MessageCreateParamsNonStreaming as BetaCreateParams } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import type { BatchCreateParams, MessageBatch, MessageBatchIndividualResponse } from "@anthropic-ai/sdk/resources/messages/batches";
import type { Config } from "../config.ts";

interface CallOptions {
  maxRetries?: number;
}

/** The part of the Anthropic SDK client the scraper uses; tests pass a fake. */
export interface ClaudeClient {
  beta: { messages: { create(params: BetaCreateParams, options?: CallOptions): PromiseLike<BetaMessage> } };
  messages: {
    batches: {
      create(params: BatchCreateParams, options?: CallOptions): PromiseLike<MessageBatch>;
      retrieve(batchId: string): PromiseLike<MessageBatch>;
      results(batchId: string): PromiseLike<AsyncIterable<MessageBatchIndividualResponse>>;
      list(params?: { limit?: number }): AsyncIterable<MessageBatch>;
    };
  };
}

export const NO_CREDENTIALS_MESSAGE =
  "Немає доступу до Claude API. Задайте ANTHROPIC_API_KEY у scraper/.env (зразок — scraper/.env.example) або в оточенні, чи увійдіть командою `ant auth login`.";

type ProfileLoader = () => Promise<unknown>;
type CredentialConfig = Pick<Config, "anthropicApiKey">;

/**
 * True when the SDK will find credentials: an API key (scraper/.env or the environment), `ANTHROPIC_AUTH_TOKEN`, or a
 * profile from `ant auth login` (or federation variables) that the SDK's own config loader resolves. Reads files only.
 */
export async function hasCredentials(cfg: CredentialConfig, env: NodeJS.ProcessEnv = process.env, loadProfile: ProfileLoader = () => loadAnthropicProfile()): Promise<boolean> {
  if (cfg.anthropicApiKey) return true;
  if (env.ANTHROPIC_AUTH_TOKEN?.trim()) return true;
  try {
    return (await loadProfile()) != null;
  } catch {
    return false; // e.g. ANTHROPIC_PROFILE names a profile that does not exist
  }
}

/** The real SDK client, or a clear error when there is nothing to authenticate with. The key is never printed. */
export async function createClaudeClient(cfg: CredentialConfig, env: NodeJS.ProcessEnv = process.env, loadProfile?: ProfileLoader): Promise<ClaudeClient> {
  if (!(await hasCredentials(cfg, env, loadProfile))) throw new Error(NO_CREDENTIALS_MESSAGE);
  return cfg.anthropicApiKey ? new Anthropic({ apiKey: cfg.anthropicApiKey }) : new Anthropic();
}

/**
 * What to do with an error from a Claude call:
 * - `fatal` — the run cannot go on (bad key, no access, unknown model): stop and explain;
 * - `rejected` — this one request is bad (400): record it for the artist and go on;
 * - `transient` — rate limit after the SDK's retries, server or network trouble: stop; the next run resumes.
 */
export function classifyError(e: unknown): "fatal" | "rejected" | "transient" {
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError || e instanceof Anthropic.NotFoundError) return "fatal";
  if (e instanceof Anthropic.BadRequestError || e instanceof Anthropic.UnprocessableEntityError) return "rejected";
  return "transient";
}

/** Ukrainian explanation of an error that stopped the stage; non-SDK errors keep their own message. */
export function describeClaudeError(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError) return "Claude API не прийняв ключ (401). Перевірте ANTHROPIC_API_KEY або профіль `ant auth login`.";
  if (e instanceof Anthropic.PermissionDeniedError) return "Ключ Claude API не має доступу до цієї дії (403).";
  if (e instanceof Anthropic.NotFoundError) return "Claude API не знайшов модель або ресурс (404). Перевірте SCRAPER_CLAUDE_MODEL.";
  if (e instanceof Anthropic.APIConnectionError) return `Немає з'єднання з Claude API (${e.message}). Наступний запуск продовжить з того самого місця.`;
  if (e instanceof Anthropic.RateLimitError) return "Claude API обмежив частоту запитів (429). Наступний запуск продовжить з того самого місця.";
  if (e instanceof Anthropic.APIError) return `Помилка Claude API${e.status ? ` (${e.status})` : ""}: ${e.message}. Наступний запуск продовжить з того самого місця.`;
  return e instanceof Error ? e.message : String(e);
}
