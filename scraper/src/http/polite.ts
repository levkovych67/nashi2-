export const USER_AGENT = "NashiScraper/1.0 (+https://nashi.now)";
export const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;
const TIMEOUT_MS = 30_000;
const MAX_RETRIES = 3;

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
}

export function hostInterval(host: string): number {
  if (host === "musicbrainz.org" || host.endsWith(".musicbrainz.org")) return 1100;
  if (host.endsWith(".wikimedia.org") || host.endsWith(".wikipedia.org") || host === "www.wikidata.org") return 1000;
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

function retryAfterMs(header: string | null, attempt: number, now: number): number {
  if (header) {
    const secs = Number(header);
    if (Number.isFinite(secs) && secs >= 0) return Math.round(secs * 1000);
    const date = Date.parse(header);
    if (!Number.isNaN(date)) return Math.max(0, date - now);
  }
  return 1000 * 2 ** attempt;
}

async function readBody(res: Response, maxBytes: number): Promise<string> {
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await res.body?.cancel();
    throw new PoliteError("TOO_LARGE", `Відповідь більша за ${maxBytes} байт`);
  }
  if (!res.body) return "";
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
  return Buffer.concat(chunks).toString("utf8");
}

async function run(url: string, opts: PoliteOptions, slot: HostSlot, interval: number): Promise<PoliteResponse> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const now = opts.now ?? Date.now;
  const sleep = opts.sleep ?? defaultSleep;
  const maxBytes = opts.maxBytes ?? DEFAULT_MAX_BYTES;
  let lastProblem = "";

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    if (slot.lastAt !== null) {
      const wait = slot.lastAt + interval - now();
      if (wait > 0) await sleep(wait);
    }
    slot.lastAt = now();

    let res: Response;
    try {
      res = await fetchImpl(url, {
        headers: { "user-agent": USER_AGENT, accept: opts.accept ?? "*/*" },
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
      const delay = retryAfterMs(res.headers.get("retry-after"), attempt, now());
      await res.body?.cancel();
      if (attempt < MAX_RETRIES) await sleep(delay);
      slot.lastAt = now();
      continue;
    }

    const body = await readBody(res, maxBytes);
    return { status: res.status, url, contentType: res.headers.get("content-type"), body };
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
