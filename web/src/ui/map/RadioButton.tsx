import { useCopy } from '../../core/i18n/copy'
import { NextIcon, PlayLineIcon } from './mapIcons'

/**
 * ▶ beside the sound (D-97): a round 44 × 44 button that plays random music; while the player is open it is ⏭, the next
 * random musician. Off until the pins have loaded (there is nothing to pick from before).
 */
export function RadioButton({ open, disabled, onPlay }: { open: boolean; disabled: boolean; onPlay(): void }) {
  const t = useCopy()
  const label = open ? t('radio.next') : t('radio.play')
  return (
    <button
      type="button"
      className="n-button n-button--icon n-map-button n-map-icon"
      data-testid="radio-play"
      data-open={open || undefined}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onPlay}
    >
      {open ? <NextIcon /> : <PlayLineIcon />}
    </button>
  )
}
