import type { components } from "./types.gen.ts";

type Schemas = components["schemas"];

/*
 * D-136 / D-140 — local until the backend contract is merged.
 *
 * The backend is adding `Discipline` (artists' `disciplines`, ordered, the first one primary) and new `WorkType`s to
 * contracts/openapi.yaml in parallel. Until that contract is merged and `types.gen.ts` is regenerated
 * (`npm run gen:api -w scraper`), the scraper declares them here, as optional fields on top of the generated types.
 * TODO(contract D-136/D-140): after the merge, replace DISCIPLINES/Discipline/WORK_TYPES/WorkType with
 * `Schemas["Discipline"]`/`Schemas["WorkType"]` and drop the widening of Work, EnrichmentTarget and EnrichmentInput.
 * Today's backend sends no `disciplines`: such an artist is a musician (`MUSIC`), see `disciplinesOf`.
 */
export const DISCIPLINES = ["MUSIC", "PAINTING", "SCULPTURE", "ARCHITECTURE_DESIGN", "ACTING", "DIRECTING", "LITERATURE", "DIGITAL_MEDIA"] as const;
export type Discipline = (typeof DISCIPLINES)[number];

/** The musicians' work types plus the new ones of D-140. */
export const WORK_TYPES = ["ALBUM", "SINGLE", "SONG", "COMPOSITION", "OTHER", "PAINTING", "SCULPTURE", "BUILDING", "BOOK", "POETRY", "PLAY", "FILM", "ROLE", "EXHIBITION", "MEDIA_WORK"] as const;
export type WorkType = (typeof WORK_TYPES)[number];

export type Work = Omit<Schemas["Work"], "type"> & { type: WorkType };
export type EnrichmentTarget = Schemas["EnrichmentTarget"] & { disciplines?: Discipline[] | null };
export type EnrichmentInput = Omit<Schemas["EnrichmentInput"], "works"> & { works: Work[] };

export type EnrichmentTargetsPage = Omit<Schemas["EnrichmentTargetsPage"], "items"> & { items: EnrichmentTarget[] };
export type EnrichmentStamp = Schemas["EnrichmentStamp"];
export type EnrichmentResult = Schemas["EnrichmentResult"];
export type SkippedImage = Schemas["SkippedImage"];
export type BiographyInput = Schemas["BiographyInput"];
export type ImageInput = Schemas["ImageInput"];
export type LinkInput = Schemas["LinkInput"];
export type MusicEmbed = Schemas["MusicEmbed"];
export type Project = Schemas["Project"];
export type Product = Schemas["Product"];
export type Video = Schemas["Video"];
export type ImageCredit = Schemas["ImageCredit"];
export type LifeDates = Schemas["LifeDates"];
export type Link = Schemas["Link"];
export type Problem = Schemas["Problem"];
export type FieldError = Schemas["FieldError"];
