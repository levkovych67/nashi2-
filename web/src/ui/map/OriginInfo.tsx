import { useEffect, useId, useRef, useState } from 'react'
import { useCopy } from '../../core/i18n/copy'
import { InfoIcon } from './mapIcons'

/**
 * map.origin-notice = INFO_BUTTON (D-152, the owner in place of the bar under the map): a round 44 × 44 «i» beside the
 * sound. A tap shows what a pin marks (map.originNotice) in a hint under the buttons, like the blocked-sound hint; a
 * second tap, Escape or a tap anywhere else (the map included) hides it. The musician's card and profile keep the text
 * always in view (OriginNotice).
 */
export function OriginInfo() {
  const t = useCopy()
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const hint = useRef<HTMLParagraphElement>(null)
  const hintId = useId()
  useEffect(() => {
    if (!open) return
    const onPointer = (e: PointerEvent) => {
      const target = e.target as Node | null
      if (target && (button.current?.contains(target) || hint.current?.contains(target))) return
      setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointer, true)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer, true)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  const label = t('map.originInfo')
  return (
    <>
      <button
        ref={button}
        type="button"
        className="n-button n-button--icon n-map-button n-map-icon n-origin-info"
        data-testid="origin-info"
        aria-expanded={open}
        aria-controls={open ? hintId : undefined}
        aria-label={label}
        title={label}
        onClick={() => setOpen((o) => !o)}
      >
        <InfoIcon />
      </button>
      {open && (
        <p ref={hint} id={hintId} className="n-sound__hint n-origin-info__hint" data-testid="origin-hint">
          {t('map.originNotice')}
        </p>
      )}
    </>
  )
}
