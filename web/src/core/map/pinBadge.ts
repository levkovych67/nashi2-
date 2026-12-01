import type { components } from '../../api/types.gen'
import { mainDiscipline } from '../musician/kind'

type Discipline = components['schemas']['Discipline']

/** The glyphs of the badges (ui/map/disciplineIcons). */
export type BadgeIcon = 'note' | 'brush' | 'bust' | 'compass' | 'masks' | 'clapper' | 'book' | 'pixel'

/**
 * The badge on an avatar pin by the artist's main discipline (D-146, which generalises D-135's note of music): one
 * table, so a new discipline is one line here. Dots have none.
 */
export const PIN_BADGE: Readonly<Record<Discipline, BadgeIcon>> = {
  MUSIC: 'note',
  PAINTING: 'brush',
  SCULPTURE: 'bust',
  ARCHITECTURE_DESIGN: 'compass',
  ACTING: 'masks',
  DIRECTING: 'clapper',
  LITERATURE: 'book',
  DIGITAL_MEDIA: 'pixel',
}

/** The badge of a pin: that of its main discipline (the first). */
export const pinBadge = (disciplines: readonly Discipline[] | undefined): BadgeIcon => PIN_BADGE[mainDiscipline(disciplines)]

/**
 * map.pin-badge (D-148): the icon set and colours of the badges. LINE_SURFACE — line glyphs in ink on a disc of the
 * surface (D-135); LINE_ACCENT — line glyphs on a disc of the accent; BOLD_HALO — a bold glyph in ink without a disc,
 * with a halo of the surface colour. Styles in ui/map/map.css under `.n-badge--<style>`.
 */
export const PIN_BADGE_STYLES = ['LINE_SURFACE', 'LINE_ACCENT', 'BOLD_HALO'] as const
export type PinBadgeStyle = (typeof PIN_BADGE_STYLES)[number]

export const isPinBadgeStyle = (value: string): value is PinBadgeStyle => (PIN_BADGE_STYLES as readonly string[]).includes(value)
