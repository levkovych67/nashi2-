import { z } from "zod";
import { WORK_TYPES } from "../backend/types.ts";
import { isValidEmbed } from "../sources/embedIds.ts";

/** The wire limits of `EnrichmentInput` (contracts/openapi.yaml, D-75). */
export const MAX_ITEMS = 20;
/** Works go further: as many as the sources name (D-151). */
export const MAX_WORKS = 100;
export const MAX_PARAGRAPHS = 30;
export const MAX_PARAGRAPH_CHARS = 2000;
export const MAX_BIOGRAPHY_CHARS = 20_000;
export const MAX_ALT_CHARS = 200;
export const MAX_URL_CHARS = 2048;
export const MAX_AI_MODEL_CHARS = 100;

const LINK_PLATFORMS = ["SPOTIFY", "APPLE_MUSIC", "DEEZER", "YOUTUBE_MUSIC", "SOUNDCLOUD", "BANDCAMP", "YOUTUBE", "WIKIPEDIA", "WEBSITE", "INSTAGRAM", "FACEBOOK", "TIKTOK", "TELEGRAM", "X", "OTHER"] as const;
const MUSIC_PROVIDERS = ["SPOTIFY", "APPLE_MUSIC", "DEEZER", "SOUNDCLOUD", "BANDCAMP"] as const;
const MUSIC_KINDS = ["ARTIST", "ALBUM", "TRACK", "PLAYLIST"] as const;
const PRODUCT_KINDS = ["RELEASE", "BOOK", "MERCH", "TICKETS", "OTHER"] as const;

/** What `java.net.URI` refuses anywhere: control and space characters, `"<>\^`{|}`, and a `%` without two hex digits after it. */
const JDK_REFUSED = /[\p{Cc}\p{Z}"<>\\^`{|}]|%(?![0-9A-Fa-f]{2})/u;
const LABEL = "[a-z0-9](?:[a-z0-9-]*[a-z0-9])?";
/** A host `java.net.URI` parses as a server host (else `getHost()` is null): IPv4, IPv6, or ASCII labels without `_` whose last label starts with a letter. */
const JDK_HOST = new RegExp(`^(?:\\d{1,3}(?:\\.\\d{1,3}){3}|\\[[0-9a-f:.]+\\]|${LABEL}\\.?|(?:${LABEL}\\.)+[a-z](?:[a-z0-9-]*[a-z0-9])?\\.?)$`, "i");

/**
 * True when both WHATWG `URL` and the backend's `java.net.URI` check (EnrichmentValidator.isUrl: absolute http(s) with a
 * host, at most 2048 characters) accept `value` as is. `new URL(raw).href` (punycode host, percent-encoded spaces and
 * non-ASCII) (plus `encodeForJdk` for `|^{}\``) passes unless it has a malformed `%`, `_` in the host, `[]` in the path or a second `#`.
 */
export function isWireUrl(value: string, httpsOnly = false): boolean {
  if (value.length > MAX_URL_CHARS || JDK_REFUSED.test(value)) return false;
  let u: URL;
  try {
    u = new URL(value);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" && (httpsOnly || u.protocol !== "http:")) return false;
  const m = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]*)([^?#]*)[^#]*(#.*)?$/i.exec(value);
  if (!m) return false;
  const host = m[1]!.replace(/^[^@]*@/, "").replace(/:\d*$/, "");
  return JDK_HOST.test(host) && !/[[\]]/.test(m[2]!) && !(m[3] ?? "").slice(1).includes("#");
}

const httpUrl = z.string().max(MAX_URL_CHARS).refine((v) => isWireUrl(v), { message: "має бути абсолютним http(s) URL, який приймає сервер" });
const httpsUrl = z.string().max(MAX_URL_CHARS).refine((v) => isWireUrl(v, true), { message: "має бути абсолютним https URL, який приймає сервер" });
const text = z.string().min(1);

const list = <T extends z.ZodType>(item: T) => z.array(item).max(MAX_ITEMS);

const Image = z.strictObject({
  url: httpsUrl,
  thumbUrl: httpsUrl.nullable(),
  alt: z.string().max(MAX_ALT_CHARS),
  credit: z.strictObject({
    author: z.string().nullable(),
    license: z.string().nullable(),
    licenseUrl: httpUrl.nullable().optional(),
    sourceUrl: httpUrl,
  }),
  store: z.boolean(),
});

const Biography = z.strictObject({
  paragraphs: z
    .array(z.string().min(1).max(MAX_PARAGRAPH_CHARS))
    .min(1)
    .max(MAX_PARAGRAPHS)
    .refine((p) => p.reduce((n, s) => n + s.length, 0) <= MAX_BIOGRAPHY_CHARS, { message: `разом не більше ${MAX_BIOGRAPHY_CHARS} символів` }),
  sources: z.array(z.strictObject({ title: z.string().refine((t) => t.trim().length > 0, { message: "порожня назва джерела" }), url: httpUrl })).max(MAX_ITEMS),
  license: z.string().nullable(),
});

const Music = z
  .strictObject({
    provider: z.enum(MUSIC_PROVIDERS),
    kind: z.enum(MUSIC_KINDS),
    externalId: z.string().min(1).max(200),
    title: z.string().nullable(),
    url: httpUrl,
  })
  .refine((m) => isValidEmbed(m.provider, m.kind, m.externalId), { message: "externalId не підходить для цього провайдера й виду", path: ["externalId"] });

/** zod mirror of `EnrichmentInput` and the schemas nested in it. Strict: an invented field is an error. */
export const EnrichmentInputSchema = z.strictObject({
  contentHash: z.string().regex(/^[0-9a-f]{64}$/),
  aiModel: z.string().max(MAX_AI_MODEL_CHARS).nullable(),
  biography: Biography.nullable(),
  images: list(Image),
  works: z.array(z.strictObject({ title: text, year: z.number().int().nullable(), type: z.enum(WORK_TYPES), url: httpUrl.nullable() })).max(MAX_WORKS),
  videos: list(z.strictObject({ youtubeId: z.string().regex(/^[A-Za-z0-9_-]{11}$/), title: text })),
  music: list(Music),
  projects: list(z.strictObject({ name: text, role: z.string().nullable(), years: z.string().nullable(), url: httpUrl.nullable(), musicianSlug: z.string().nullable() })),
  products: list(z.strictObject({ title: text, kind: z.enum(PRODUCT_KINDS), year: z.number().int().nullable(), url: httpUrl.nullable() })),
  links: list(z.strictObject({ platform: z.enum(LINK_PLATFORMS), url: httpUrl })),
});

export interface FieldProblem {
  field: string;
  message: string;
}

/** `images[2].credit.sourceUrl`-style paths, like the server's own field errors. */
function fieldPath(path: PropertyKey[]): string {
  return path.reduce<string>((acc, p) => (typeof p === "number" ? `${acc}[${p}]` : acc ? `${acc}.${String(p)}` : String(p)), "");
}

/** `null` when `input` satisfies the contract, otherwise the problems. */
export function validateEnrichmentInput(input: unknown): FieldProblem[] | null {
  const r = EnrichmentInputSchema.safeParse(input);
  if (r.success) return null;
  return r.error.issues.map((i) => ({ field: fieldPath(i.path), message: i.message }));
}
