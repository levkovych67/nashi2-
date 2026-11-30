import { disciplinesOf, profileOf, type Discipline, type Profile } from "../disciplines.ts";
import type { ArtistState } from "../store/state.ts";
import { ARTS_PROMPT_VERSION, PROMPT_VERSION } from "./prompt.ts";

/**
 * The prompt version a profile is synthesized with. The musicians' version stays as it was, so the musicians'
 * profiles already paid for are not synthesized again; the arts profile has its own.
 * (Kept apart from prompt.ts: the versions are read through the module's exports, which tests can replace.)
 */
export function promptVersionFor(profile: Profile): string {
  return profile === "arts" ? ARTS_PROMPT_VERSION : PROMPT_VERSION;
}

/** The disciplines an artist was collected with (`state.collect`); states from before disciplines are musicians'. */
export function stateDisciplines(state: ArtistState | null | undefined): Discipline[] {
  return disciplinesOf({ disciplines: state?.collect?.disciplines });
}

export function stateProfile(state: ArtistState | null | undefined): Profile {
  return profileOf(stateDisciplines(state));
}
