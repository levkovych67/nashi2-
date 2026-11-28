import { z } from "zod";
import { isValidEmbed } from "../sources/embedIds.ts";

/** The wire limits of `EnrichmentInput` (contracts/openapi.yaml, D-75). */
export const MAX_ITEMS = 20;
export const MAX_PARAGRAPHS = 30;
export const MAX_PARAGRAPH_CHARS = 2000;
export const MAX_BIOGRAPHY_CHARS = 20_000;
export const MAX_ALT_CHARS = 200;
export const MAX_URL_CHARS = 2048;
export const MAX_AI_MODEL_CHARS = 100;

const LINK_PLATFORMS = ["SPOTIFY", "APPLE_MUSIC", "DEEZER", "YOUTUBE_MUSIC", "SOUNDCLOUD", "BANDCAMP", "YOUTUBE", "WIKIPEDIA", "WEBSITE", "INSTAGRAM", "FACEBOOK", "TIKTOK", "TELEGRAM", "X", "OTHER"] as const;
const MUSIC_PROVIDERS = ["SPOTIFY", "APPLE_MUSIC", "DEEZER", "SOUNDCLOUD", "BANDCAMP"] as const;
const MUSIC_KINDS = ["ARTIST", "ALBUM", "TRACK", "PLAYLIST"] as const;
const WORK_TYPES = ["ALBUM", "SINGLE", "SONG", "COMPOSITION", "OTHER"] as const;
const PRODUCT_KINDS = ["RELEASE", "BOOK", "MERCH", "TICKETS", "OTHER"] as const;

function isUrl(value: string, protocols: string[]): boolean {
  try {
    return protocols.includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

const httpUrl = z.string().max(MAX_URL_CHARS).refine((v) => isUrl(v, ["http:", "https:"]), { message: "має бути абсолютним http(s) URL" });
const httpsUrl = z.string().max(MAX_URL_CHARS).refine((v) => isUrl(v, ["https:"]), { message: "має бути абсолютним https URL" });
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
  sources: z.array(z.strictObject({ title: z.string(), url: httpUrl })).max(MAX_ITEMS),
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
  works: list(z.strictObject({ title: text, year: z.number().int().nullable(), type: z.enum(WORK_TYPES), url: httpUrl.nullable() })),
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
