import { DISCIPLINES, type Discipline } from "./backend/types.ts";

export { DISCIPLINES, type Discipline };

/** Ukrainian names, for the CLI and the prompt. */
export const DISCIPLINE_LABELS: Record<Discipline, string> = {
  MUSIC: "музика",
  PAINTING: "живопис і графіка",
  SCULPTURE: "скульптура",
  ARCHITECTURE_DESIGN: "архітектура й дизайн",
  ACTING: "акторство",
  DIRECTING: "режисура",
  LITERATURE: "література",
  DIGITAL_MEDIA: "цифрові й медіамистецтва",
};

const KNOWN = new Set<string>(DISCIPLINES);

/**
 * The artist's disciplines in their order (the first is the primary one), unknown values dropped. Today's backend sends
 * none: an artist without `disciplines` (or with none known) is a musician, `["MUSIC"]` (D-137).
 */
export function disciplinesOf(t: { disciplines?: readonly string[] | null } | null | undefined): Discipline[] {
  const out: Discipline[] = [];
  for (const d of t?.disciplines ?? []) if (KNOWN.has(d) && !out.includes(d as Discipline)) out.push(d as Discipline);
  return out.length > 0 ? out : ["MUSIC"];
}

export function primaryDiscipline(t: { disciplines?: readonly string[] | null } | null | undefined): Discipline {
  return disciplinesOf(t)[0]!;
}

/**
 * Which prompt, schema and source set an artist gets: `music` — only `MUSIC` (the musicians' pipeline, unchanged, so the
 * 4483 profiles already paid for are not synthesized again); `arts` — any other discipline, alone or with music.
 */
export type Profile = "music" | "arts";

export function profileOf(disciplines: readonly Discipline[]): Profile {
  return disciplines.length === 1 && disciplines[0] === "MUSIC" ? "music" : "arts";
}

/** `--discipline painting,LITERATURE` → `["PAINTING", "LITERATURE"]`; an unknown name is an error listing the valid ones. */
export function parseDisciplines(raw: string): Discipline[] {
  const out: Discipline[] = [];
  for (const part of raw.split(",").map((s) => s.trim().toUpperCase().replace(/[\s-]+/g, "_")).filter(Boolean)) {
    if (!KNOWN.has(part)) throw new Error(`Невідома дисципліна «${part}». Можливі: ${DISCIPLINES.join(", ")}`);
    if (!out.includes(part as Discipline)) out.push(part as Discipline);
  }
  if (out.length === 0) throw new Error(`--discipline: вкажіть хоча б одну з ${DISCIPLINES.join(", ")}`);
  return out;
}

/** A selection by discipline counts each person once: by the primary discipline. `null` keeps everyone. */
export function inDisciplines(t: { disciplines?: readonly string[] | null }, filter: readonly Discipline[] | null | undefined): boolean {
  return !filter || filter.length === 0 || filter.includes(primaryDiscipline(t));
}

/** Counts by primary discipline, every discipline listed (zeros included), in the contract's order. */
export function countByDiscipline(items: { disciplines?: readonly string[] | null }[]): Record<Discipline, number> {
  const counts = Object.fromEntries(DISCIPLINES.map((d) => [d, 0])) as Record<Discipline, number>;
  for (const t of items) counts[primaryDiscipline(t)]++;
  return counts;
}

/** The default spend budget of a selection (D-149): its disciplines, or `all`. */
export function defaultBudget(filter: readonly Discipline[] | null | undefined): string {
  return filter && filter.length > 0 ? filter.map((d) => d.toLowerCase()).join("+") : "all";
}
