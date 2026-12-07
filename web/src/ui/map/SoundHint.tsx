import { useCopy } from '../../core/i18n/copy'

/**
 * While the browser blocks sound (no press on the page yet, D-23), a line under the buttons at the top right says what
 * to do; the next hover or tap after a press plays. Only the line: the sound on/off button is gone, the sound is always
 * on (owner, 2026-12-07).
 */
export function SoundHint({ blocked }: { blocked: boolean }) {
  const t = useCopy()
  if (!blocked) return null
  return (
    <p className="n-sound__hint" role="status" data-testid="sound-hint">
      {t('map.soundBlockedHint')}
    </p>
  )
}
