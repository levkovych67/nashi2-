import Anthropic from "@anthropic-ai/sdk";
import type { BetaMessage, MessageCreateParamsNonStreaming as BetaCreateParams } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import type { BatchCreateParams, MessageBatch, MessageBatchIndividualResponse } from "@anthropic-ai/sdk/resources/messages/batches";
import type { Message } from "@anthropic-ai/sdk/resources/messages/messages";
import type { EnrichmentTarget } from "../../src/backend/types.ts";
import type { ClaudeClient } from "../../src/claude/client.ts";
import type { AnyDraft, ProfileDraft } from "../../src/claude/schema.ts";
import type { ArtistBundle } from "../../src/sources/types.ts";

/** A small bundle with every candidate type, a candidate source without a document and cells that need escaping. */
export function makeBundle(id: string, over: Partial<EnrichmentTarget> = {}): ArtistBundle {
  const artist = {
    id,
    slug: `slug-${id}`,
    name: `Гурт ${id}`,
    kind: "BAND",
    status: "PUBLISHED",
    source: "WIKIPEDIA",
    wikidataId: "Q1008489",
    wikiTitle: `Гурт ${id}`,
    dates: { birth: null, death: null, activeFrom: "1994", activeTo: null },
    placeName: "Львів",
    links: [{ platform: "WEBSITE", group: "REFERENCE", url: `https://${id}.example.com/` }],
    youtubeChannelUrl: null,
    enrichment: null,
    ...over,
  } as EnrichmentTarget;
  return {
    artist,
    collectedAt: "2026-11-28T10:00:00.000Z",
    documents: [
      { id: "wp-uk", kind: "WIKIPEDIA", title: `Гурт ${id}`, url: `https://uk.wikipedia.org/wiki/${id}`, lang: "uk", license: "CC BY-SA 4.0", text: `Гурт ${id} — український рок-гурт зі Львова, заснований 1994 року.\nПерший альбом вийшов 1998 року.` },
      { id: "site", kind: "WEBSITE", title: "Офіційний сайт", url: `https://${id}.example.com/`, lang: "uk", license: null, text: "Новий тур «Без меж» — квитки на сайті." },
    ],
    candidates: {
      photos: [
        { id: "photo-commons-1", url: "https://upload.wikimedia.org/a/Band_live_2019.jpg?utm_source=x", thumbUrl: null, credit: { author: "Автор Один", license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0", sourceUrl: "https://commons.wikimedia.org/wiki/File:Band_live_2019.jpg" }, storeAllowed: true, origin: "COMMONS", sourceId: "commons" },
        { id: "photo-dz-1", url: "https://cdn-images.dzcdn.net/images/artist/x/1000x1000.jpg", thumbUrl: null, credit: { author: null, license: null, licenseUrl: null, sourceUrl: "https://www.deezer.com/artist/1" }, storeAllowed: false, origin: "DEEZER", sourceId: "deezer" },
      ],
      works: [
        { id: "work-mb-1", title: "Там, | де нас нема", year: 1998, type: "ALBUM", url: "https://musicbrainz.org/release-group/1", sourceId: "mb" },
        { id: "work-dz-2", title: "Янанебібув", year: 2000, type: "ALBUM", url: null, sourceId: "deezer" },
      ],
      music: [
        { id: "dz-artist-1", provider: "DEEZER", kind: "ARTIST", externalId: "1", title: "Band", url: "https://www.deezer.com/artist/1", sourceId: "deezer" },
        { id: "sp-artist-abc", provider: "SPOTIFY", kind: "ARTIST", externalId: "abc", title: null, url: "https://open.spotify.com/artist/abc", sourceId: "spotify" },
      ],
      videos: [{ id: "yt-dA9bVDdNaj4", youtubeId: "dA9bVDdNaj4", title: "Пісня\n(official video)", publishedAt: "2026-11-27T08:00:06+00:00", sourceId: "youtube" }],
      projects: [
        { id: "project-wd-Q2622781", name: "Святослав Вакарчук", role: "учасник", years: null, url: "https://www.wikidata.org/wiki/Q2622781", wikidataId: "Q2622781", musicianSlug: "svyatoslav-vakarchuk", sourceId: "wikidata" },
        { id: "project-mb-2", name: "Денис Глінін", role: null, years: "1994–2004", url: "https://musicbrainz.org/artist/2", wikidataId: null, musicianSlug: null, sourceId: "mb" },
      ],
      links: [{ id: "link-mb-1", platform: "BANDCAMP", url: `https://${id}.bandcamp.com/`, sourceId: "mb" }],
    },
    externalIds: { wikidata: "Q1008489" },
    errors: [],
  };
}

export function validDraft(note = "ok"): ProfileDraft {
  return {
    sourceChecks: [
      { documentId: "wp-uk", verdict: "SAME" },
      { documentId: "site", verdict: "SAME" },
    ],
    biography: { paragraphs: [{ text: `Абзац ${note}.`, documentIds: ["wp-uk"] }, { text: "Другий абзац.", documentIds: ["wp-uk", "site"] }], usesWikipediaText: true },
    photos: [{ candidateId: "photo-commons-1", alt: "Гурт на концерті, 2019" }],
    works: [{ candidateId: "work-mb-1" }],
    music: [{ candidateId: "dz-artist-1" }],
    videos: [{ candidateId: "yt-dA9bVDdNaj4" }],
    projects: [{ candidateId: "project-wd-Q2622781", name: "Святослав Вакарчук", role: "вокал", years: "1994–", url: null, documentIds: ["wp-uk"] }],
    products: [{ title: "Тур «Без меж»", kind: "TICKETS", year: 2026, url: null, documentIds: ["site"] }],
    links: [{ candidateId: "link-mb-1" }],
    needsReview: false,
    reviewNotes: [note],
  };
}

export interface MessageOptions {
  stop_reason?: string;
  text?: string;
  model?: string;
  content?: unknown[];
  stop_details?: unknown;
  usage?: Partial<Record<string, number | null>>;
}

/** A Messages API response (plain object, as the SDK returns it). */
export function fakeMessage(o: MessageOptions = {}): BetaMessage & Message {
  return {
    id: "msg_1",
    type: "message",
    role: "assistant",
    model: o.model ?? "claude-opus-5-5",
    content: o.content ?? (o.text === undefined ? [] : [{ type: "thinking", thinking: "", signature: "sig" }, { type: "text", text: o.text, citations: null }]),
    stop_reason: o.stop_reason ?? "end_turn",
    stop_sequence: null,
    stop_details: o.stop_details ?? null,
    usage: { input_tokens: 1200, output_tokens: 3400, cache_creation_input_tokens: 0, cache_read_input_tokens: 2500, ...o.usage },
  } as unknown as BetaMessage & Message;
}

export const okMessage = (draft: AnyDraft = validDraft(), model?: string) => fakeMessage({ text: JSON.stringify(draft), model });

function batchObject(id: string, status: MessageBatch["processing_status"], total: number, createdAt: string): MessageBatch {
  return {
    id,
    type: "message_batch",
    processing_status: status,
    request_counts: { processing: status === "ended" ? 0 : total, succeeded: status === "ended" ? total : 0, errored: 0, canceled: 0, expired: 0 },
    created_at: createdAt,
    ended_at: null,
    expires_at: createdAt,
    archived_at: null,
    cancel_initiated_at: null,
    results_url: null,
  };
}

const notFound = (id: string) => new Anthropic.NotFoundError(404, { type: "error", error: { type: "not_found_error", message: `batch ${id} not found` } }, `batch ${id} not found`, new Headers());

/** In-memory Claude client: records every call; never touches the network. */
export class FakeClaude implements ClaudeClient {
  calls: string[] = [];
  direct: { params: BetaCreateParams; options?: unknown }[] = [];
  created: { params: BatchCreateParams; options?: unknown }[] = [];
  store = new Map<string, { batch: MessageBatch; results: MessageBatchIndividualResponse[] }>();
  /** Reply for `beta.messages.create`; defaults to a valid draft. */
  directReply: (params: BetaCreateParams) => BetaMessage | Promise<BetaMessage> = () => okMessage();
  /** Replaces the default `batches.create` behaviour (e.g. to throw after the server accepted the batch). */
  createImpl: ((params: BatchCreateParams) => Promise<MessageBatch>) | null = null;
  now = () => new Date().toISOString();
  private seq = 0;

  beta = {
    messages: {
      create: async (params: BetaCreateParams, options?: unknown): Promise<BetaMessage> => {
        this.calls.push("beta.messages.create");
        this.direct.push({ params, options });
        return this.directReply(params);
      },
    },
  };

  messages = {
    batches: {
      create: async (params: BatchCreateParams, options?: unknown): Promise<MessageBatch> => {
        this.calls.push("batches.create");
        this.created.push({ params, options });
        if (this.createImpl) return this.createImpl(params);
        return this.addBatch(params.requests.length).batch;
      },
      retrieve: async (id: string): Promise<MessageBatch> => {
        this.calls.push("batches.retrieve");
        const b = this.store.get(id);
        if (!b) throw notFound(id);
        return b.batch;
      },
      results: async (id: string): Promise<AsyncIterable<MessageBatchIndividualResponse>> => {
        this.calls.push("batches.results");
        const b = this.store.get(id);
        if (!b) throw notFound(id);
        const items = b.results;
        return (async function* () {
          yield* items;
        })();
      },
      list: (): AsyncIterable<MessageBatch> => {
        this.calls.push("batches.list");
        const all = [...this.store.values()].map((x) => x.batch).reverse(); // newest first, as the API lists them
        return (async function* () {
          yield* all;
        })();
      },
    },
  };

  /** Registers a batch as if the server had created it. */
  addBatch(total: number): { batch: MessageBatch } {
    const id = `msgbatch_${++this.seq}`;
    const entry = { batch: batchObject(id, "in_progress", total, this.now()), results: [] as MessageBatchIndividualResponse[] };
    this.store.set(id, entry);
    return entry;
  }

  /** Ends a batch with the given results (in the given order). */
  end(id: string, results: MessageBatchIndividualResponse[]): void {
    const b = this.store.get(id);
    if (!b) throw new Error(`no batch ${id}`);
    b.batch = { ...b.batch, processing_status: "ended" };
    b.results = results;
  }
}

export const succeeded = (customId: string, message: Message): MessageBatchIndividualResponse => ({ custom_id: customId, result: { type: "succeeded", message } });
export const errored = (customId: string): MessageBatchIndividualResponse => ({
  custom_id: customId,
  result: { type: "errored", error: { type: "error", error: { type: "api_error", message: "Internal server error" }, request_id: null } },
} as unknown as MessageBatchIndividualResponse);
export const expired = (customId: string): MessageBatchIndividualResponse => ({ custom_id: customId, result: { type: "expired" } });
