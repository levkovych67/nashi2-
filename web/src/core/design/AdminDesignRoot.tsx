import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { DesignContext, loadDesignConfig, withDecisionOverrides } from './config'
import { overrideEntries, readOverrides, withOverride, writeOverrides, type DesignOverrides } from './overrides'
import type { DecisionId, DecisionsFile } from './types'

export interface DesignAdmin {
  /** The decisions as the app has them without the overrides (decisions.json). */
  base: DecisionsFile
  overrides: DesignOverrides
  /** Overrides one decision for this browser (null: back to the approved value). */
  set(id: DecisionId, variant: string | null): void
  /** Drops every override. */
  reset(): void
}

export const DesignAdminContext = /* @__PURE__ */ createContext<DesignAdmin | null>(null)

/** The design admin's state, or null where it is off (production). */
export const useDesignAdmin = () => useContext(DesignAdminContext)

/**
 * D-112: the design config over `base` and this browser's overrides, recomputed when they change, so a choice on
 * /design-admin shows on the map at once. The overrides live in localStorage. Rendered by Providers only where the
 * design admin is on.
 */
export function AdminDesignRoot({ base, children }: { base: DecisionsFile; children: ReactNode }) {
  const [overrides, setOverrides] = useState(readOverrides)
  const design = useMemo(() => loadDesignConfig(withDecisionOverrides(base, overrideEntries(overrides))), [base, overrides])
  const admin = useMemo<DesignAdmin>(
    () => ({
      base,
      overrides,
      set(id, variant) {
        const next = withOverride(overrides, id, variant)
        writeOverrides(next)
        setOverrides(next)
      },
      reset() {
        writeOverrides({})
        setOverrides({})
      },
    }),
    [base, overrides],
  )
  return (
    <DesignAdminContext.Provider value={admin}>
      <DesignContext.Provider value={design}>{children}</DesignContext.Provider>
    </DesignAdminContext.Provider>
  )
}
