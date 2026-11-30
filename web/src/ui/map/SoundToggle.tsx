import { useCopy } from '../../core/i18n/copy'
import { SpeakerIcon, SpeakerOffIcon } from './mapIcons'

/**
 * Mutes or unmutes the map's sound (the fragments on hover and tap, and the random music): a round 44 × 44 icon button,
 * the speaker crossed out while muted (D-96). While the browser blocks sound, a hint under the buttons says what to do.
 */
export function SoundToggle({ muted, blocked, onToggle }: { muted: boolean; blocked: boolean; onToggle(): void }) {
  const t = useCopy()
  const label = muted ? t('map.soundUnmute') : t('map.soundMute')
  return (
    <>
      <button
        type="button"
        className="n-button n-button--icon n-map-button n-map-icon"
        data-testid="sound-toggle"
        data-muted={muted}
        aria-pressed={muted}
        aria-label={label}
        title={label}
        onClick={onToggle}
      >
        {muted ? <SpeakerOffIcon /> : <SpeakerIcon />}
      </button>
      {blocked && !muted && (
        <p className="n-sound__hint" role="status" data-testid="sound-hint">
          {t('map.soundBlockedHint')}
        </p>
      )}
    </>
  )
}
