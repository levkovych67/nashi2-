import { lazy, type ComponentType } from 'react'
import type { DecisionId, DesignConfig } from '../core/design/types'
import { FilterSheet } from './map/FilterSheet'
import { TopBarMenu } from './layout/variants/TopBarMenu'
import { EqualizerBadge } from './map/variants/EqualizerBadge'
import { AvatarRing } from './map/variants/AvatarRing'
import { BubbleCount } from './map/variants/BubbleCount'
import { InCardPlayer } from './musician/variants/InCardPlayer'
import { EditorialPage } from './musician/variants/EditorialPage'
import { ProfileDialog } from './musician/variants/ProfileDialog'
import { HeartBurst } from './musician/variants/HeartBurst'

// The suggestion form loads with its window (/suggest), not with the map and the profile that use this registry.
const SuggestForm = lazy(() => import('./suggest/SuggestForm').then((m) => ({ default: m.SuggestForm })))

// Registry of IMPLEMENTED variants per decision (one per decision: the customer's selection), filled in by the UI
// tasks. Decisions that are core configuration (not components) never appear here.
// map.origin-notice (D-152) is read by the map page (the «i» or the bar); the card and profile always show the text.
export const CORE_CONFIG_DECISIONS: readonly DecisionId[] = [
  'map.aggregation',
  'map.initial-view',
  'map.pin-morph',
  'map.pin-badge',
  'map.origin-notice',
  'map.discipline-bar',
  'audio.mobile-trigger',
]

export type VariantRegistry = Partial<Record<DecisionId, Record<string, ComponentType<any>>>>

export const VARIANTS: VariantRegistry = {
  'map.pin': { AVATAR_RING: AvatarRing },
  'audio.desktop-hover': { EQUALIZER_BADGE: EqualizerBadge },
  'filters.region': { SHEET_LIST: FilterSheet },
  'map.cluster': { BUBBLE_COUNT: BubbleCount },
  'nav.structure': { TOP_BAR_MENU: TopBarMenu },
  'musician.preview': { FLOATING_CARD: ProfileDialog },
  'musician.page': { EDITORIAL: EditorialPage },
  'like.button': { HEART_BURST: HeartBurst },
  'audio.player': { IN_CARD: InCardPlayer },
  'submission.form': { WIZARD: SuggestForm },
}

const warned = new Set<string>()

/** Component for the configured variant of `id`; null when the decision has no registered component. */
export function resolveVariant<P>(id: DecisionId, design: DesignConfig): ComponentType<P> | null {
  const registered = VARIANTS[id]
  if (!registered) return null
  const wanted = design.variant(id)
  if (registered[wanted]) return registered[wanted]
  const names = Object.keys(registered)
  if (names.length !== 1) return null
  if (import.meta.env.DEV && !warned.has(id)) {
    warned.add(id)
    console.warn(`[design] ${id}: variant "${wanted}" is not implemented, using ${names[0]}`)
  }
  return registered[names[0]]
}
