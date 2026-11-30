export const USER_AGENT = "NashiScraper/1.0 (+https://nashi.now)";
export const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;
const TIMEOUT_MS = 30_000;
const MAX_RETRIES = 3;
export const MAX_RETRY_AFTER_MS = 60_000;

export type PoliteErrorCode = "TOO_LARGE" | "RETRIES_EXHAUSTED" | "HTTP_ERROR" | "BAD_JSON";

export class PoliteError extends Error {
  code: PoliteErrorCode;
  constructor(code: PoliteErrorCode, message: string) {
    super(message);
    this.name = "PoliteError";
    this.code = code;
  }
}

export interface PoliteOptions {
  accept?: string;
  /** Extra request headers (e.g. an API key kept out of the URL, so it never reaches the cache files). */
  headers?: Record<string, string>;
  maxBytes?: number;
  fetchImpl?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

export interface PoliteResponse {
  status: number;
  url: string;
  contentType: string | null;
  body: string;
  /** The raw body, for callers that need a charset other than UTF-8. */
  bytes: Uint8Array;
}

export function hostInterval(host: string): number {
  if (host === "musicbrainz.org" || host.endsWith(".musicbrainz.org")) return 1100;
  if (host.endsWith(".wikimedia.org") || host.endsWith(".wikipedia.org") || host === "www.wikidata.org" || host === "query.wikidata.org") return 1000;
  return 300;
}

interface HostSlot {
  lastAt: number | null;
  queue: Promise<unknown>;
}
const hosts = new Map<string, HostSlot>();

/** For tests: forget per-host timing and queues. */
export function resetPoliteState(): void {
  hosts.clear();
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Wait requested by the server: a number of ms, `null` when absent (use backoff) or `"refuse"` when invalid or longer than the cap. */
function retryAfterMs(header: string | null, now: number): number | null | "refuse" {
  if (header === null || header.trim() === "") return null;
  let ms: number;
  const secs = Number(header);
  if (header.trim() !== "" && Number.isFinite(secs)) ms = Math.round(secs * 1000);
  else {
    const date = Date.parse(header);
    if (Number.isNaN(date)) return "refuse";
    ms = Math.max(0, date - now);
  }
  return ms < 0 || ms > MAX_RETRY_AFTER_MS ? "refuse" : ms;
}

async function readBody(res: Response, maxBytes: number): Promise<Buffer> {
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await res.body?.cancel();
    throw new PoliteError("TOO_LARGE", `Відповідь більша за ${maxBytes} байт`);
  }
  if (!res.body) return Buffer.alloc(0);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new PoliteError("TOO_LARGE", `Відповідь більша за ${maxBytes} байт`);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

async function run(url: string, opts: PoliteOptions, slot: HostSlot, interval: number): Promise<PoliteResponse> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const now = opts.now ?? Date.now;
  const sleep = opts.sleep ?? defaultSleep;
  const maxBytes = opts.maxBytes ?? DEFAULT_MAX_BYTES;
  let lastProblem = "";
  let paced = false; // the previous wait was a Retry-After sleep, which already satisfies the host interval

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    if (slot.lastAt !== null && !paced) {
      const wait = slot.lastAt + interval - now();
      if (wait > 0) await sleep(wait);
    }
    paced = false;
    slot.lastAt = now();

    let res: Response;
    try {
      res = await fetchImpl(url, {
        headers: { ...opts.headers, "user-agent": USER_AGENT, accept: opts.accept ?? "*/*" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        redirect: "follow",
      });
    } catch (e) {
      lastProblem = e instanceof Error ? e.message : String(e);
      if (attempt < MAX_RETRIES) await sleep(1000 * 2 ** attempt);
      slot.lastAt = now();
      continue;
    }

    if (res.status === 429 || res.status === 503) {
      lastProblem = `HTTP ${res.status}`;
      const requested = retryAfterMs(res.headers.get("retry-after"), now());
      await res.body?.cancel();
      if (requested === "refuse") {
        throw new PoliteError("RETRIES_EXHAUSTED", `${url}: сервер просить чекати довше за ${MAX_RETRY_AFTER_MS / 1000} с або вказав некоректний Retry-After (${lastProblem})`);
      }
      if (attempt < MAX_RETRIES) {
        await sleep(requested ?? 1000 * 2 ** attempt);
        paced = requested !== null;
      }
      slot.lastAt = now();
      continue;
    }

    const bytes = await readBody(res, maxBytes);
    // `res.url` is the final URL after redirects (empty for synthetic responses)
    return { status: res.status, url: res.url || url, contentType: res.headers.get("content-type"), body: bytes.toString("utf8"), bytes };
  }
  throw new PoliteError("RETRIES_EXHAUSTED", `${url}: після ${MAX_RETRIES} повторів не вдалося (${lastProblem})`);
}

/** Polite GET: custom User-Agent, one request at a time per host with a minimum interval, retries, timeout, size cap. */
export function politeFetch(url: string, opts: PoliteOptions = {}): Promise<PoliteResponse> {
  const host = new URL(url).hostname.toLowerCase();
  let slot = hosts.get(host);
  if (!slot) {
    slot = { lastAt: null, queue: Promise.resolve() };
    hosts.set(host, slot);
  }
  const s = slot;
  const result = s.queue.then(() => run(url, opts, s, hostInterval(host)));
  s.queue = result.catch(() => undefined);
  return result;
}
