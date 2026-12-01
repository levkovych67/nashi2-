import { Link } from 'react-router-dom'
import type { components } from '../../api/types.gen'
import { useCopy } from '../../core/i18n/copy'
import { artistKind } from '../../core/musician/kind'
import { lifeDatesLabel } from '../../core/musician/view'
import './musician.css'

type Musician = components['schemas']['MusicianDetails']

/**
 * Kind (by the disciplines and the gender, D-139) and years, the name, genres and the short tagline; «Показати на карті» leads to the musician's pin. On the page
 * it is a link to the map (?musician=); in the map's profile window `onShowOnMap` handles it there, and null (no pin
 * on the map) leaves it out.
 */
export function MusicianHeader({ musician, headingId, onShowOnMap }: {
  musician: Musician
  headingId?: string
  onShowOnMap?: (() => void) | null
}) {
  const t = useCopy()
  const dates = lifeDatesLabel(musician.dates, t)
  const summary = musician.description ?? musician.summary ?? ''
  const tagline = musician.tagline && !summary.includes(musician.tagline) ? musician.tagline : null
  return (
    <header className="n-musician__header">
      <p className="n-musician__eyebrow" data-testid="musician-kind">{[artistKind(musician, t), dates].filter(Boolean).join(' · ')}</p>
      <h1 id={headingId} className="n-musician__name" data-testid="musician-name">
        {musician.name}
      </h1>
      {musician.genres.length > 0 && <p className="n-musician__genres">{musician.genres.join(' · ')}</p>}
      {tagline && (
        <p className="n-musician__tagline" data-testid="musician-tagline">
          {tagline}
        </p>
      )}
      {musician.origin &&
        onShowOnMap !== null &&
        (onShowOnMap ? (
          <button type="button" className="n-button n-button--compact" onClick={onShowOnMap}>
            {t('musician.showOnMap')}
          </button>
        ) : (
          <Link className="n-button n-button--compact" to={{ pathname: '/', search: `?musician=${encodeURIComponent(musician.slug)}` }}>
            {t('musician.showOnMap')}
          </Link>
        ))}
    </header>
  )
}
