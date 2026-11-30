import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";

export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
export type Effort = (typeof EFFORTS)[number];

export interface Config {
  apiBase: string;
  adminToken: string | null;
  anthropicApiKey: string | null;
  model: string;
  effort: Effort;
  dataDir: string;
  confirmUsd: number;
  discogsToken: string | null;
  /** YouTube Data API key: only for the channel picture of the portrait mode (D-142); without it that step is skipped. */
  youtubeApiKey: string | null;
}

const SCRAPER_DIR = resolve(import.meta.dirname, "..");
const ENV_FILE = resolve(SCRAPER_DIR, ".env");

const schema = z.object({
  NASHI_API_BASE: z.string().default("https://nashi.now/api/v2"),
  NASHI_ADMIN_API_TOKEN: z.string().nullable().default(null),
  ANTHROPIC_API_KEY: z.string().nullable().default(null),
  // SCRAPER_ prefix: Claude Code exports its own CLAUDE_EFFORT/CLAUDE_MODEL, which must not steer the scraper
  SCRAPER_CLAUDE_MODEL: z.string().default("claude-opus-5-5"),
  SCRAPER_CLAUDE_EFFORT: z.enum(EFFORTS, { error: `має бути одним із: ${EFFORTS.join(", ")}` }).default("medium"),
  SCRAPER_DATA_DIR: z.string().default(resolve(SCRAPER_DIR, ".data")),
  SCRAPER_CONFIRM_USD: z.coerce.number({ error: "має бути числом" }).nonnegative({ error: "має бути невід'ємним числом" }).default(5),
  DISCOGS_TOKEN: z.string().nullable().default(null),
  YOUTUBE_API_KEY: z.string().nullable().default(null),
});

/** Real environment variables win over scraper/.env: process.loadEnvFile never overwrites keys that are already set. */
function loadDotEnv(): void {
  if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);
}

function pick(env: NodeJS.ProcessEnv): Record<string, string | null | undefined> {
  const out: Record<string, string | null | undefined> = {};
  for (const key of Object.keys(schema.shape)) {
    const value = env[key];
    out[key] = value === undefined || value.trim() === "" ? undefined : value.trim();
  }
  for (const key of ["NASHI_ADMIN_API_TOKEN", "ANTHROPIC_API_KEY", "DISCOGS_TOKEN", "YOUTUBE_API_KEY"]) {
    if (out[key] === undefined) out[key] = null;
  }
  return out;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  if (env === process.env) loadDotEnv();
  const parsed = schema.safeParse(pick(env));
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Невірна конфігурація (${details})`);
  }
  const v = parsed.data;
  return {
    apiBase: v.NASHI_API_BASE.replace(/\/+$/, ""),
    adminToken: v.NASHI_ADMIN_API_TOKEN,
    anthropicApiKey: v.ANTHROPIC_API_KEY,
    model: v.SCRAPER_CLAUDE_MODEL,
    effort: v.SCRAPER_CLAUDE_EFFORT,
    dataDir: resolve(v.SCRAPER_DATA_DIR),
    confirmUsd: v.SCRAPER_CONFIRM_USD,
    discogsToken: v.DISCOGS_TOKEN,
    youtubeApiKey: v.YOUTUBE_API_KEY,
  };
}

let memo: Config | undefined;

/** Config from the real environment, computed once per process. Use `loadConfig(env)` when you need a fresh one. */
export function getConfig(): Config {
  return (memo ??= loadConfig());
}

/** For tests: drop the memoised config. */
export function resetConfig(): void {
  memo = undefined;
}
