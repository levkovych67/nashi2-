import { useMemo } from 'react'
import { useDesign } from '../../core/design/config'
import type { PinBadgeStyle } from '../../core/map/pinBadge'
import { PinMarker } from '../map/PinMarker'
import type { PinSkinProps } from '../map/variants/AvatarRing'
import { resolveVariant } from '../variants'
import '../map/map.css'
import { BADGE_PINS } from './badges'

const noop = () => {}

/**
 * A live preview of a map.pin-badge variant (D-148): a pin of every discipline, real PinMarkers with the map's classes
 * and the badge of that style, on the map's land. Not interactive (inert).
 */
export function BadgePreview({ variant }: { variant: PinBadgeStyle }) {
  const design = useDesign()
  const skin = useMemo(() => resolveVariant<PinSkinProps>('map.pin', design), [design])
  return (
    <div className="n-design-admin__stage" inert data-testid={`badge-stage-${variant.toLowerCase()}`}>
      {BADGE_PINS.map((pin) => (
        <span key={pin.id} className="n-design-admin__marker" style={{ left: `${pin.x}%`, top: `${pin.y}%` }}>
          <PinMarker
            pin={pin}
            placeName="Київ"
            playing={false}
            selected={false}
            skin={skin}
            disciplineBadge={variant}
            onActivate={noop}
            onHoverStart={noop}
            onHoverEnd={noop}
          />
        </span>
      ))}
    </div>
  )
}
