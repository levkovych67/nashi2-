import { DEFAULT_VARIANTS, SUPPORTED_VARIANTS } from './defaults'
import type { DecisionId, DecisionsFile } from './types'

/** Where this browser keeps the design admin's overrides (D-112). */
export const OVERRIDES_KEY = 'nashi.designOverrides'

/** Decision → the variant this browser uses instead of the approved one. */
export type DesignOverrides = Partial<Record<DecisionId, string>>

const isDecision = (id: string): id is DecisionId => Object.hasOwn(DEFAULT_VARIANTS, id)

/** Only a supported variant of a known decision can be overridden; free ids (identity, basemap) cannot. */
export const canOverride = (id: DecisionId, variant: string): boolean => SUPPORTED_VARIANTS[id]?.includes(variant) ?? false

/** Keeps what is valid: an override saved before a variant left the core is dropped, not applied. */
export function cleanOverrides(value: unknown): DesignOverrides {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const out: DesignOverrides = {}
  for (const [id, variant] of Object.entries(value)) {
    if (isDecision(id) && typeof variant === 'string' && canOverride(id, variant)) out[id] = variant
  }
  return out
}

/** The overrides of this browser; none when storage is blocked or holds something else. */
export function readOverrides(storage: Pick<Storage, 'getItem'> = window.localStorage): DesignOverrides {
  try {
    return cleanOverrides(JSON.parse(storage.getItem(OVERRIDES_KEY) ?? '{}'))
  } catch {
    return {}
  }
}

/** Saves them (none: the key goes); a blocked storage keeps them for this visit only. */
export function writeOverrides(overrides: DesignOverrides, storage: Pick<Storage, 'setItem' | 'removeItem'> = window.localStorage) {
  try {
    if (Object.keys(overrides).length === 0) storage.removeItem(OVERRIDES_KEY)
    else storage.setItem(OVERRIDES_KEY, JSON.stringify(overrides))
  } catch {
    // the choice then lasts until the page reloads
  }
}

/** `overrides` with `id` set to `variant`, or without it for null. */
export function withOverride(overrides: DesignOverrides, id: DecisionId, variant: string | null): DesignOverrides {
  const { [id]: _, ...rest } = overrides
  return variant !== null && canOverride(id, variant) ? { ...rest, [id]: variant } : rest
}

/** As decision entries over decisions.json: APPROVED, so the core applies them (it applies nothing else). */
export function overrideEntries(overrides: DesignOverrides): DecisionsFile['decisions'] {
  return Object.fromEntries(
    Object.entries(overrides).map(([id, variant]) => [id, { variant, status: 'APPROVED', note: 'design-admin: local override' }]),
  )
}
