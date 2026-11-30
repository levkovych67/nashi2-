import type { Profile } from "../disciplines.ts";
import { readAllStates, type ArtistState } from "../store/state.ts";
import type { Calibration, Calibrations } from "./cost.ts";
import { stateProfile } from "./profiles.ts";

/** Profiles of one kind needed before their own numbers replace the musicians' run calibration. */
export const MIN_CALIBRATION_SAMPLES = 20;

/**
 * Calibration from this data dir's own finished syntheses (`state.synthesize.measured`: the base estimate of a single
 * successful call and its real tokens), per profile. The musicians' run is already built into the base estimate; once
 * an arts batch is collected, its real input and output replace the arts assumptions (`ARTS_OUTPUT_FACTOR`). A profile
 * with fewer than 20 measured artists keeps factor 1.
 */
export function calibrationOf(states: ArtistState[]): Calibrations {
  const acc = new Map<Profile, { estIn: number; usedIn: number; estOut: number; usedOut: number; n: number }>();
  for (const s of states) {
    const m = s.synthesize?.measured;
    if (!m) continue;
    const profile = stateProfile(s);
    const a = acc.get(profile) ?? { estIn: 0, usedIn: 0, estOut: 0, usedOut: 0, n: 0 };
    a.estIn += m.estimate.input + m.estimate.cacheRead;
    a.usedIn += m.used.input + m.used.cacheRead;
    a.estOut += m.estimate.output;
    a.usedOut += m.used.output;
    a.n++;
    acc.set(profile, a);
  }
  const out: Calibrations = {};
  for (const [profile, a] of acc) {
    const c: Calibration = a.n >= MIN_CALIBRATION_SAMPLES && a.estIn > 0 && a.estOut > 0 ? { input: a.usedIn / a.estIn, output: a.usedOut / a.estOut, samples: a.n } : { input: 1, output: 1, samples: 0 };
    out[profile] = c;
  }
  return out;
}

export async function observedCalibration(dataDir: string): Promise<Calibrations> {
  return calibrationOf(await readAllStates(dataDir));
}

/** `за прогоном музикантів` or `за 37 профілями цієї теки даних (вхід ×1.12, вихід ×0.85)`. */
export function describeCalibration(c: Calibration | undefined): string {
  if (!c || c.samples === 0) return "за прогоном музикантів (4483 профілі, $135.69)";
  return `за ${c.samples} профілями цієї теки даних (вхід ×${c.input.toFixed(2)}, вихід ×${c.output.toFixed(2)})`;
}
