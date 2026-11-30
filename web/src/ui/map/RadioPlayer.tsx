import { useLayoutEffect, useRef } from 'react'
import type { components } from '../../api/types.gen'
import { useCopy } from '../../core/i18n/copy'
import { musicEmbedHeight, musicEmbedSrc } from '../../core/musician/embeds'
import type { RadioState } from '../../core/radio/useRadio'
import { CloseIcon } from '../icons'
import { MapPinIcon, ShuffleIcon } from './mapIcons'
import { initials } from './variants/AvatarRing'

type MapPin = components['schemas']['MapPin']
type Open = Exclude<RadioState, { status: 'closed' }>

/** The widget's height while the track is still on its way, so the card does not jump when it arrives. */
const DEEZER_TRACK_HEIGHT = 150
/** The variable the rows of map controls move down by while the player is open (D-103). */
export const PLAYER_HEIGHT_VAR = '--n-map-player-h'

/** The official Deezer widget of `track`, asked to start at once (the press on ▶ is the user's gesture). */
export function radioEmbedSrc(track: components['schemas']['MusicEmbed']): string | null {
  const src = musicEmbedSrc(track)
  return src && `${src}${src.includes('?') ? '&' : '?'}autoplay=true`
}

/**
 * The random music's player (D-99): a document card over the top of the map (the map keeps its size, so WebGL does not
 * redraw), with the musician's avatar, name and place, 🔀 for another random musician and song (D-119), 📍 to show the
 * pin and × to close; under it the official Deezer
 * widget, shown as Deezer requires. Closing removes the iframe, which stops the sound. iOS Safari may not start a
 * cross-origin widget on its own: then ▶ inside the widget plays it. The card's height moves the map controls under it.
 */
export function RadioPlayer({ radio, placeName, onShowOnMap, onShuffle, onClose }: {
  radio: Open
  placeName: string
  onShowOnMap(pin: MapPin): void
  /** Another random musician and a random song of theirs (the same as ⏭ on the map) */
  onShuffle(): void
  onClose(): void
}) {
  const t = useCopy()
  const card = useRef<HTMLElement>(null)
  const { pin } = radio
  const track = radio.status === 'playing' ? radio.track : null
  const src = track && radioEmbedSrc(track)

  useLayoutEffect(() => {
    const el = card.current
    const stage = el?.parentElement
    if (!el || !stage) return
    const measure = () => stage.style.setProperty(PLAYER_HEIGHT_VAR, `${Math.ceil(el.getBoundingClientRect().bottom - stage.getBoundingClientRect().top)}px`)
    measure()
    // the card grows when the widget replaces the placeholder or the name wraps
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null
    observer?.observe(el)
    return () => {
      observer?.disconnect()
      stage.style.removeProperty(PLAYER_HEIGHT_VAR)
    }
  }, [])

  const provider = t('musician.music.provider.DEEZER')
  return (
    <section ref={card} className="n-card n-radio" data-testid="radio-player" data-status={radio.status} aria-label={t('radio.title')}>
      <div className="n-radio__row">
        <span className="n-radio__face" data-initials={initials(pin.name)} aria-hidden="true">
          {pin.thumbUrl && <img src={pin.thumbUrl} alt="" decoding="async" referrerPolicy="no-referrer" />}
        </span>
        <p className="n-radio__who">
          <b data-testid="radio-name">{pin.name}</b>
          {placeName && <span>{placeName}</span>}
        </p>
        <button
          type="button"
          className="n-button n-button--icon n-button--ghost n-radio__action"
          data-testid="radio-shuffle"
          aria-label={t('radio.shuffle')}
          title={t('radio.shuffle')}
          onClick={onShuffle}
        >
          <ShuffleIcon />
        </button>
        <button
          type="button"
          className="n-button n-button--icon n-button--ghost n-radio__action"
          data-testid="radio-show-on-map"
          aria-label={t('musician.showOnMap')}
          title={t('musician.showOnMap')}
          onClick={() => onShowOnMap(pin)}
        >
          <MapPinIcon />
        </button>
        <button
          type="button"
          className="n-button n-button--icon n-button--close n-radio__action"
          data-testid="radio-close"
          aria-label={t('radio.close')}
          title={t('radio.close')}
          onClick={onClose}
        >
          <CloseIcon />
        </button>
      </div>
      {src && track ? (
        <iframe
          key={track.externalId}
          className="n-radio__widget"
          src={src}
          height={musicEmbedHeight(track)}
          allow="autoplay; encrypted-media; clipboard-write"
          referrerPolicy="strict-origin-when-cross-origin"
          title={track.title ? `${provider}: ${track.title}` : provider}
        />
      ) : (
        <p className="n-radio__widget n-radio__loading" role="status" style={{ height: DEEZER_TRACK_HEIGHT }}>
          {t('common.loading')}
        </p>
      )}
    </section>
  )
}
