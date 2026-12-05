import { memo, type ComponentType, type CSSProperties } from 'react'
import type { components } from '../../api/types.gen'
import { useCopy, type CopyKey } from '../../core/i18n/copy'
import type { PinBadgeStyle } from '../../core/map/pinBadge'
import type { PinMorph } from '../../core/map/pinMorph'
import { pinTone } from '../../core/map/pinTone'
import { mainDiscipline } from '../../core/musician/kind'
import { DisciplineBadge } from './DisciplineBadge'
import { itemKey, morphDelayMs, popDelayMs } from './markers'
import { usePinInput, type PinInput } from './pinInput'
import type { PinSkinProps } from './variants/AvatarRing'

type MapPin = components['schemas']['MapPin']

/**
 * A musician's pin. Hover is reported only for a mouse pointer; a click says whether a mouse or a tap made it.
 *
 * How it appears: with `morph` (DOTS_PIN) it flows out of its own WebGL dot (D-108): the first frame is the dot — the
 * pin scaled to the dot's fill (--n-dot-scale), a disc of the dot's colour and ring over a still invisible avatar — and
 * the variant's keyframes open it into the pin, 0–100 ms after its neighbours. `leaving` plays it back into the dot
 * (D-109), not pressable meanwhile. Without `morph` it pops up (D-94). Only the inner visual moves: MapLibre owns the
 * marker element's transform.
 */
export const PinMarker = memo(function PinMarker({ pin, placeName, playing, selected, skin: Skin, badge: Badge = null, disciplineBadge = 'LINE_SURFACE', morph = null, leaving = false, onActivate, onHoverStart, onHoverEnd }: {
  pin: MapPin
  placeName: string
  playing: boolean
  selected: boolean
  skin: ComponentType<PinSkinProps> | null
  /** audio.desktop-hover skin, drawn next to the pin while it plays */
  badge?: ComponentType | null
  /** map.pin-badge: the style of the badge of the main discipline on the avatar's corner (D-146, D-148); null: none */
  disciplineBadge?: PinBadgeStyle | null
  /** map.pin-morph: flows out of (and back into) its dot; null pops up instead */
  morph?: PinMorph | null
  /** no longer an avatar: on its way back into its dot */
  leaving?: boolean
  onActivate(pin: MapPin, input: PinInput): void
  onHoverStart(id: string): void
  onHoverEnd(id: string): void
}) {
  const t = useCopy()
  const input = usePinInput()
  const key = itemKey({ kind: 'pin', pin })
  const motion = morph ? `n-marker--morph n-morph--${morph.toLowerCase()}` : 'n-marker--pop'
  // its colour (D-169 over D-156): the ring, the initials' ground and the dot it flows out of
  const tone = pinTone(pin)
  const toned = tone === 'default' ? '' : ` n-marker--${tone}`
  const skin = Skin && <Skin name={pin.name} thumbUrl={pin.thumbUrl} hasAudio={pin.hasAudio} playing={playing} selected={selected} />
  return (
    <button
      type="button"
      className={leaving ? `n-marker ${motion}${toned} n-marker--leave` : `n-marker ${motion}${toned}`}
      style={{ '--n-pop-delay': `${morph ? morphDelayMs(key) : popDelayMs(key)}ms` } as CSSProperties}
      data-testid="pin"
      data-slug={pin.slug}
      data-has-audio={String(pin.hasAudio)}
      data-playing={playing || undefined}
      data-leaving={leaving || undefined}
      data-discipline={mainDiscipline(pin.disciplines)}
      data-tone={tone}
      aria-label={
        t('pin.ariaLabel', {
          name: pin.name,
          discipline: t(`discipline.${mainDiscipline(pin.disciplines)}` as CopyKey).toLocaleLowerCase('uk'),
          place: placeName,
        }) + (pin.submitted ? t('pin.submittedSuffix') : '')
      }
      aria-pressed={selected}
      aria-hidden={leaving || undefined}
      tabIndex={leaving ? -1 : undefined}
      onPointerDown={input.onPointerDown}
      onClick={() => onActivate(pin, input.take())}
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') onHoverStart(pin.id)
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') onHoverEnd(pin.id)
      }}
    >
      {morph ? (
        <span className="n-pin-morph">
          <span className="n-pin-morph__skin">
            {skin}
            {disciplineBadge && <DisciplineBadge disciplines={pin.disciplines} variant={disciplineBadge} />}
          </span>
          <i className="n-pin-morph__dot" aria-hidden="true" />
          <i className="n-pin-morph__ring" aria-hidden="true" />
        </span>
      ) : (
        <>
          {skin}
          {disciplineBadge && <DisciplineBadge disciplines={pin.disciplines} variant={disciplineBadge} />}
        </>
      )}
      {playing && Badge && <Badge />}
    </button>
  )
})
