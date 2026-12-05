import type { components } from '../../api/types.gen'
import { useCopy } from '../../core/i18n/copy'
import { artistKind } from '../../core/musician/kind'
import { lifeDatesLabel } from '../../core/musician/view'
import './musician.css'

type Musician = components['schemas']['MusicianDetails']

/**
 * The top of the profile (D-170): the kind of artist (by the disciplines and the gender, D-139) with the years, the
 * name, then the short tagline and the genres. The portrait, the actions and the icon rows follow it.
 */
export function MusicianHeader({ musician, headingId }: { musician: Musician; headingId?: string }) {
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
      {tagline && (
        <p className="n-musician__tagline" data-testid="musician-tagline">
          {tagline}
        </p>
      )}
      {musician.genres.length > 0 && <p className="n-musician__genres">{musician.genres.join(' · ')}</p>}
    </header>
  )
}
