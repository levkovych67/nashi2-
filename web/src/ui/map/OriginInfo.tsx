import { useEffect, useId, useRef, useState } from 'react'
import { disciplineSelectionSummary } from '../../core/filters/disciplineMessage'
import { useCopy } from '../../core/i18n/copy'
import { InfoIcon } from './mapIcons'

/**
 * map.origin-notice = INFO_BUTTON (D-152, the owner in place of the bar under the map): a round 44 × 44 «i» beside the
 * sound, «Що означають позначки». A tap shows a hint under the buttons, like the blocked-sound hint (D-157, D-170): what a
 * pin marks (map.originNotice), which artist types the map shows now, and the legend of the colours — yellow for the
 * artists added by people (D-169), light blue for those born in independent Ukraine (D-156). A second tap, Escape or a tap anywhere else (the map included) hides it. The musician's
 * card and profile keep the text always in view (OriginNotice).
 */
export function OriginInfo({ selected = [] }: { /** The chosen artist types (?discipline=); none: everyone. */ selected?: readonly string[] }) {
  const t = useCopy()
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const hint = useRef<HTMLDivElement>(null)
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
        <div ref={hint} id={hintId} className="n-sound__hint n-origin-info__hint" data-testid="origin-hint">
          <p data-testid="origin-hint-notice">{t('map.originNotice')}</p>
          <p className="n-origin-info__selection" data-testid="origin-hint-selection">
            {disciplineSelectionSummary(selected, t)}
          </p>
          <p className="n-origin-info__legend" data-testid="origin-hint-submitted">
            <i className="n-origin-info__dot n-origin-info__dot--submitted" aria-hidden="true" />
            <span>{t('map.submittedLegend')}</span>
          </p>
          <p className="n-origin-info__legend" data-testid="origin-hint-legend">
            <i className="n-origin-info__dot" aria-hidden="true" />
            <span>{t('map.independenceLegend')}</span>
          </p>
        </div>
      )}
    </>
  )
}
