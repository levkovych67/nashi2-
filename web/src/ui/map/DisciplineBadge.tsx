import type { components } from '../../api/types.gen'
import { pinBadge, type PinBadgeStyle } from '../../core/map/pinBadge'
import { DisciplineGlyph } from './disciplineIcons'

type Discipline = components['schemas']['Discipline']

/**
 * The small round badge on the corner of an avatar pin (D-146): the glyph of the artist's main discipline in the style
 * of map.pin-badge (D-148). Decorative: the discipline is in the pin's name.
 */
export function DisciplineBadge({ disciplines, variant }: { disciplines: readonly Discipline[] | undefined; variant: PinBadgeStyle }) {
  const icon = pinBadge(disciplines)
  return (
    <i className={`n-badge n-badge--${variant.toLowerCase().replace('_', '-')}`} data-testid="pin-badge" data-badge={icon} aria-hidden="true">
      <DisciplineGlyph icon={icon} bold={variant === 'BOLD_HALO'} size={variant === 'BOLD_HALO' ? 16 : 12} />
    </i>
  )
}
