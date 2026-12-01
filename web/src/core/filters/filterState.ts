import type { components } from '../../api/types.gen'

type MapPin = components['schemas']['MapPin']
type FilterDefinition = components['schemas']['FilterDefinition']

/** Selected option values per filter key; a key with no values is simply absent. */
export type FilterState = Record<string, string[]>

/** Reads `?key=a,b` for every known filter; unknown keys and values are dropped. */
export function parseFilterParams(sp: URLSearchParams, defs: FilterDefinition[]): FilterState {
  const state: FilterState = {}
  for (const def of defs) {
    const raw = sp.get(def.key)
    if (!raw) continue
    const known = new Set(def.options.map((o) => o.value))
    const values = [...new Set(raw.split(',').filter((v) => known.has(v)))]
    if (values.length > 0) state[def.key] = values
  }
  return state
}

/** Returns a copy of `sp` with every key of `state` written comma-joined, or removed when it has no values. */
export function writeFilterParams(sp: URLSearchParams, state: FilterState): URLSearchParams {
  const next = new URLSearchParams(sp)
  for (const [key, values] of Object.entries(state)) {
    if (values.length > 0) next.set(key, values.join(','))
    else next.delete(key)
  }
  return next
}

/** The pin field a filter key matches when it is not the key itself: the type of artist is a list (D-145). */
const FIELD: Record<string, string> = { discipline: 'disciplines' }

/** What a filter reads of a pin: the full pin, or a dot of /map/dots before the pins are named (D-147). */
export type Filterable = Pick<MapPin, 'region' | 'disciplines'>

/**
 * OR within a key, AND across keys; the key names the pin field it matches (`discipline` the list `disciplines`, which
 * matches when it holds any of the values).
 */
export function applyFilters<T extends Filterable>(pins: T[], state: FilterState): T[] {
  const active = Object.entries(state).filter(([, values]) => values.length > 0)
  if (active.length === 0) return pins
  return pins.filter((pin) =>
    active.every(([key, values]) => {
      const value = (pin as unknown as Record<string, unknown>)[FIELD[key] ?? key]
      return Array.isArray(value) ? value.some((v) => values.includes(String(v))) : values.includes(String(value))
    }),
  )
}

export function activeFilterCount(state: FilterState): number {
  return Object.values(state).reduce((sum, values) => sum + values.length, 0)
}
