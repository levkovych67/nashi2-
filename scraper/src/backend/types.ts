import type { components } from "./types.gen.ts";

type Schemas = components["schemas"];

/** Disciplines (D-136) and work types (D-140) of the contract, as runtime lists; the checks below keep them complete. */
export const DISCIPLINES = ["MUSIC", "PAINTING", "SCULPTURE", "ARCHITECTURE_DESIGN", "ACTING", "DIRECTING", "LITERATURE", "DIGITAL_MEDIA"] as const satisfies readonly Schemas["Discipline"][];
export type Discipline = Schemas["Discipline"];

export const WORK_TYPES = ["ALBUM", "SINGLE", "SONG", "COMPOSITION", "OTHER", "PAINTING", "SCULPTURE", "BUILDING", "BOOK", "POETRY", "PLAY", "FILM", "ROLE", "EXHIBITION", "MEDIA_WORK"] as const satisfies readonly Schemas["WorkType"][];
export type WorkType = Schemas["WorkType"];

type Missing<All, Listed> = Exclude<All, Listed>;
const allDisciplinesListed: Missing<Discipline, (typeof DISCIPLINES)[number]> extends never ? true : never = true;
const allWorkTypesListed: Missing<WorkType, (typeof WORK_TYPES)[number]> extends never ? true : never = true;
void allDisciplinesListed;
void allWorkTypesListed;

export type Work = Schemas["Work"];
/** `disciplines` is required by the contract; a target cached before D-136 has none, see `disciplinesOf`. */
export type EnrichmentTarget = Omit<Schemas["EnrichmentTarget"], "disciplines"> & { disciplines?: Discipline[] | null };
export type EnrichmentInput = Schemas["EnrichmentInput"];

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
