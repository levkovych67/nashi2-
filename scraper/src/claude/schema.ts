import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { WORK_TYPES } from "../backend/types.ts";
import type { Profile } from "../disciplines.ts";

/** At most this many items of each kind end up in a profile (D-75; works: MAX_WORKS, D-151). Applied after Claude (assemble), not by the schema. */
export const MAX_ITEMS_PER_KIND = 20;

export const SOURCE_VERDICTS = ["SAME", "DIFFERENT", "UNSURE"] as const;
export const PRODUCT_KINDS = ["RELEASE", "BOOK", "MERCH", "TICKETS", "OTHER"] as const;

// A new object per use: a shared zod instance would become a `$ref` in the JSON schema.
const pick = () => z.object({ candidateId: z.string() });

/**
 * What Claude returns for one artist. Deliberately without size limits: structured outputs do not support `maxItems`
 * or string lengths, and a 25th photo should be trimmed by `assemble`, not turn the whole draft invalid.
 */
export const ProfileDraft = z.object({
  sourceChecks: z.array(z.object({ documentId: z.string(), verdict: z.enum(SOURCE_VERDICTS) })),
  biography: z
    .object({
      paragraphs: z.array(z.object({ text: z.string(), documentIds: z.array(z.string()) })),
      usesWikipediaText: z.boolean(),
    })
    .nullable(),
  photos: z.array(z.object({ candidateId: z.string(), alt: z.string() })),
  works: z.array(pick()),
  music: z.array(pick()),
  videos: z.array(pick()),
  projects: z.array(
    z.object({
      candidateId: z.string().nullable(),
      name: z.string(),
      role: z.string().nullable(),
      years: z.string().nullable(),
      url: z.string().nullable(),
      documentIds: z.array(z.string()),
    }),
  ),
  products: z.array(
    z.object({
      title: z.string(),
      kind: z.enum(PRODUCT_KINDS),
      year: z.number().int().nullable(),
      url: z.string().nullable(),
      documentIds: z.array(z.string()),
    }),
  ),
  links: z.array(pick()),
  needsReview: z.boolean(),
  reviewNotes: z.array(z.string()),
});
export type ProfileDraft = z.infer<typeof ProfileDraft>;

/**
 * The arts profile (any discipline but music alone, D-141): the same draft, except that works carry a type of D-140 and
 * may also come from the documents. A table pick has `candidateId` (its title, year and url come from the candidate;
 * Claude only sets the type); a work named only in SAME documents has `candidateId: null`, a title, a year if named,
 * and `documentIds`.
 */
export const ArtsProfileDraft = ProfileDraft.extend({
  works: z.array(
    z.object({
      candidateId: z.string().nullable(),
      title: z.string().nullable(),
      type: z.enum(WORK_TYPES),
      year: z.number().int().nullable(),
      documentIds: z.array(z.string()),
    }),
  ),
});
export type ArtsProfileDraft = z.infer<typeof ArtsProfileDraft>;

/** A draft of either profile, as stored in `drafts/<id>.json`. */
export type AnyDraft = ProfileDraft | ArtsProfileDraft;

/** The schema a draft of this profile is checked with. */
export function draftSchema(profile: Profile): typeof ProfileDraft | typeof ArtsProfileDraft {
  return profile === "arts" ? ArtsProfileDraft : ProfileDraft;
}

export interface JsonOutputFormat {
  type: "json_schema";
  schema: Record<string, unknown>;
}

/** `z.int()` carries the safe-integer bounds; the SDK moves them into a description, which only adds noise for Claude. */
const SAFE_INT_NOTE = `{minimum: ${Number.MIN_SAFE_INTEGER}, maximum: ${Number.MAX_SAFE_INTEGER}}`;

function dropSafeIntNotes(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(dropSafeIntNotes);
  if (node && typeof node === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node)) if (!(k === "description" && v === SAFE_INT_NOTE)) out[k] = dropSafeIntNotes(v);
    return out;
  }
  return node;
}

const formats = new Map<Profile, JsonOutputFormat>();

/**
 * `output_config.format` for the profile's draft schema, built by the SDK's `zodOutputFormat` (which strips the keywords
 * structured outputs do not support). Only `{type, schema}` is kept, so it is plain JSON and fits Message Batches params
 * too; responses are checked with `draftSchema(profile).safeParse` by the caller.
 */
export function profileDraftFormat(profile: Profile = "music"): JsonOutputFormat {
  let format = formats.get(profile);
  if (!format) {
    const { schema } = zodOutputFormat(draftSchema(profile));
    format = { type: "json_schema", schema: dropSafeIntNotes(schema) as Record<string, unknown> };
    formats.set(profile, format);
  }
  return format;
}
