import { useMemo, useState, type CSSProperties } from 'react'
import { useDesign } from '../../core/design/config'
import { dotRadius, dotScale } from '../../core/map/dots'
import { MORPH_LEAVE_MS, type PinMorph } from '../../core/map/pinMorph'
import { PinMarker } from '../map/PinMarker'
import { readPinMetrics } from '../map/pinMetrics'
import { usePresence } from '../map/usePresence'
import type { PinSkinProps } from '../map/variants/AvatarRing'
import { resolveVariant } from '../variants'
import '../map/map.css'
import { SAMPLE_PINS } from './morphs'

/** The zoom the preview's dots are drawn at: a city, the pins just past the threshold. */
const PREVIEW_ZOOM = 12
const noop = () => {}
const NO_PINS: typeof SAMPLE_PINS = []

/**
 * A live preview of a map.pin-morph variant (D-117): real PinMarkers with the map's classes and keyframes over dots
 * drawn like the map's (the dot radius of the zoom, the accent with a ring of the surface colour), on the map's land.
 * `pins` false: only dots, the pins flowing back into them; true: the pins flowing out. Not interactive (inert).
 */
export function MorphPreview({ morph, pins, reduced }: { morph: PinMorph; pins: boolean; reduced: boolean }) {
  const design = useDesign()
  const skin = useMemo(() => resolveVariant<PinSkinProps>('map.pin', design), [design])
  const [metrics] = useState(readPinMetrics)
  const shown = usePresence(pins ? SAMPLE_PINS : NO_PINS, (p) => p.id, reduced ? 0 : MORPH_LEAVE_MS[morph])
  const dot = 2 * dotRadius(PREVIEW_ZOOM)
  const style = { '--n-dot-scale': dotScale(PREVIEW_ZOOM, metrics.face).toFixed(4), '--n-preview-dot': `${dot}px` } as CSSProperties
  return (
    <div className="n-design-admin__stage" style={style} inert data-testid={`morph-stage-${morph.toLowerCase()}`} data-pins={pins}>
      {SAMPLE_PINS.map((p) => (
        <i key={p.id} className="n-design-admin__dot" style={{ left: `${p.x}%`, top: `${p.y}%` }} aria-hidden="true" />
      ))}
      {shown.map(({ key, item, leaving }) => (
        <span key={key} className="n-design-admin__marker" style={{ left: `${item.x}%`, top: `${item.y}%` }}>
          <PinMarker
            pin={item}
            placeName="Київ"
            playing={false}
            selected={false}
            skin={skin}
            morph={morph}
            leaving={leaving}
            onActivate={noop}
            onHoverStart={noop}
            onHoverEnd={noop}
          />
        </span>
      ))}
    </div>
  )
}
