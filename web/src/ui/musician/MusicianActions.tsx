import { Link } from 'react-router-dom'
import type { components } from '../../api/types.gen'
import { useCopy } from '../../core/i18n/copy'
import { LikeButton } from './LikeButton'
import '../icon.css'
import './musician.css'

type Musician = components['schemas']['MusicianDetails']

/**
 * The row under the portrait (D-170): «Показати на карті» and beside it the round heart with the count. On the page
 * the first is a link to the map (?musician=); in the map's profile window `onShowOnMap` handles it there, and null
 * (no pin on the map) leaves it out, as does a musician without an origin.
 */
export function MusicianActions({ musician, onShowOnMap }: { musician: Musician; onShowOnMap?: (() => void) | null }) {
  const t = useCopy()
  const pin = <span className="n-icon n-icon--pin" aria-hidden="true" />
  const show =
    musician.origin && onShowOnMap !== null ? (
      onShowOnMap ? (
        <button type="button" className="n-button n-musician__show-on-map" onClick={onShowOnMap}>
          {pin}
          {t('musician.showOnMap')}
        </button>
      ) : (
        <Link className="n-button n-musician__show-on-map" to={{ pathname: '/', search: `?musician=${encodeURIComponent(musician.slug)}` }}>
          {pin}
          {t('musician.showOnMap')}
        </Link>
      )
    ) : null
  return (
    <div className="n-musician__actions" data-testid="musician-actions">
      {show}
      <LikeButton musicianId={musician.id} serverCount={musician.likesCount} />
    </div>
  )
}
