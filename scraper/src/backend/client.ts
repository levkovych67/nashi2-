import { Agent } from "undici";
import type { EnrichmentInput, EnrichmentResult, EnrichmentTarget, EnrichmentTargetsPage } from "./types.ts";

export const PAGE_SIZE = 500;
export const MAX_BODY_BYTES = 512 * 1024;
export const LIST_TIMEOUT_MS = 60_000;
/** The server downloads up to 20 photos with pauses, so a PUT can legitimately take many minutes. */
export const PUT_TIMEOUT_MS = 15 * 60_000;
export const DELETE_TIMEOUT_MS = 60_000;
const MAX_RETRIES = 2;
const RETRY_STATUSES = new Set([502, 503, 504]);

export interface FieldProblem {
  field: string;
  message: string;
}

export class AdminApiError extends Error {
  status: number;
  code: string;
  fieldErrors: FieldProblem[];
  constructor(status: number, code: string, message: string, fieldErrors: FieldProblem[] = []) {
    super(message);
    this.name = "AdminApiError";
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

interface RequestOptions {
  body?: string;
  timeoutMs: number;
}

/** Node's fetch aborts after 300 s without response headers by default; raise it above our own per-request timeout. */
const AGENT_MARGIN_MS = 30_000;
const agents = new Map<number, Agent>();
export function dispatcherFor(timeoutMs: number): Agent {
  let agent = agents.get(timeoutMs);
  if (!agent) {
    agent = new Agent({ headersTimeout: timeoutMs + AGENT_MARGIN_MS, bodyTimeout: timeoutMs + AGENT_MARGIN_MS });
    agents.set(timeoutMs, agent);
  }
  return agent;
}

const MAX_RETRY_AFTER_MS = 60_000;
function retryDelay(header: string | null, attempt: number): number {
  const secs = header === null || header.trim() === "" ? NaN : Number(header);
  if (Number.isFinite(secs) && secs >= 0) return Math.min(Math.round(secs * 1000), MAX_RETRY_AFTER_MS);
  return 1000 * 2 ** attempt;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class NashiAdminClient {
  #apiBase: string;
  #token: string;
  #fetch: typeof fetch;
  #sleep: (ms: number) => Promise<void>;

  constructor(apiBase: string, token: string, fetchImpl: typeof fetch = fetch, sleep: (ms: number) => Promise<void> = defaultSleep) {
    this.#apiBase = apiBase.replace(/\/+$/, "");
    this.#token = token;
    this.#fetch = fetchImpl;
    this.#sleep = sleep;
  }

  /** All targets, page by page (500 per page, sorted by id on the server). */
  async listTargets(): Promise<EnrichmentTarget[]> {
    const all: EnrichmentTarget[] = [];
    for (let page = 0; ; page++) {
      const res = await this.#request("GET", `/admin/enrichment/artists?page=${page}&size=${PAGE_SIZE}`, { timeoutMs: LIST_TIMEOUT_MS });
      const data = await parseJson<EnrichmentTargetsPage>(res, "GET", "списку митців");
      all.push(...data.items);
      if (data.items.length === 0 || all.length >= data.total) return all;
    }
  }

  async putEnrichment(id: string, input: EnrichmentInput): Promise<EnrichmentResult> {
    const body = JSON.stringify(input);
    const bytes = Buffer.byteLength(body, "utf8");
    if (bytes > MAX_BODY_BYTES) {
      throw new AdminApiError(0, "BODY_TOO_LARGE", `Збагачення митця ${id} завелике: ${bytes} байт, сервер приймає не більше ${MAX_BODY_BYTES} (512 КБ)`);
    }
    const res = await this.#request("PUT", `/admin/enrichment/artists/${encodeURIComponent(id)}`, { body, timeoutMs: PUT_TIMEOUT_MS });
    return parseJson<EnrichmentResult>(res, "PUT", `митця ${id}`);
  }

  async deleteEnrichment(id: string): Promise<void> {
    await this.#request("DELETE", `/admin/enrichment/artists/${encodeURIComponent(id)}`, { timeoutMs: DELETE_TIMEOUT_MS });
  }

  async #request(method: string, path: string, opts: RequestOptions): Promise<Response> {
    const headers: Record<string, string> = { authorization: `Bearer ${this.#token}`, accept: "application/json" };
    // A string body (not a stream) makes fetch send Content-Length, which the server requires.
    if (opts.body !== undefined) headers["content-type"] = "application/json";

    for (let attempt = 0; ; attempt++) {
      let res: Response;
      try {
        res = await this.#fetch(`${this.#apiBase}${path}`, {
          method,
          headers,
          body: opts.body,
          signal: AbortSignal.timeout(opts.timeoutMs),
          dispatcher: dispatcherFor(opts.timeoutMs),
        } as RequestInit);
      } catch (e) {
        const reason = e instanceof Error ? e.message : String(e);
        throw new AdminApiError(0, "NETWORK", `${method} ${path}: немає відповіді від сервера (${reason})`);
      }
      if (res.ok) return res;
      if (RETRY_STATUSES.has(res.status) && attempt < MAX_RETRIES) {
        await res.body?.cancel();
        await this.#sleep(retryDelay(res.headers.get("retry-after"), attempt));
        continue;
      }
      throw await toError(method, path, res);
    }
  }
}

async function parseJson<T>(res: Response, method: string, what: string): Promise<T> {
  try {
    return (await res.json()) as T;
  } catch {
    throw new AdminApiError(res.status, "BAD_RESPONSE", `${method}: сервер відповів не JSON-ом (${what})`);
  }
}

async function toError(method: string, path: string, res: Response): Promise<AdminApiError> {
  let problem: { code?: string; detail?: string; title?: string; errors?: FieldProblem[] } = {};
  try {
    problem = (await res.json()) as typeof problem;
  } catch {
    // no JSON body (proxy error page etc.)
  }
  const code = problem.code ?? `HTTP_${res.status}`;
  if (res.status === 401) return new AdminApiError(401, code, "Неправильний NASHI_ADMIN_API_TOKEN");
  if (res.status === 404 && method === "GET") {
    return new AdminApiError(404, code, "Адмін-API вимкнене на сервері: задайте NASHI_ADMIN_API_TOKEN в infra/.env");
  }
  if (res.status === 400) {
    const fieldErrors = (problem.errors ?? []).map((e) => ({ field: e.field, message: e.message }));
    const list = fieldErrors.map((e) => `${e.field}: ${e.message}`).join("; ");
    return new AdminApiError(400, code, `Сервер відхилив дані (${code})${list ? `: ${list}` : problem.detail ? `: ${problem.detail}` : ""}`, fieldErrors);
  }
  if (res.status === 404) {
    const id = decodeURIComponent(path.split("/").pop() ?? path);
    return new AdminApiError(404, code, `Митця не знайдено на сервері (або адмін-API вимкнене): ${id}`);
  }
  const detail = problem.detail ?? problem.title;
  return new AdminApiError(res.status, code, `${method} ${path}: HTTP ${res.status}${detail ? ` (${detail})` : ""}`);
}
