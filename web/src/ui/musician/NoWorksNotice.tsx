import { Link } from 'react-router-dom'
import { useCopy } from '../../core/i18n/copy'
import './musician.css'

/**
 * «Роботи не знайдено» (D-84): stands in place of the music and materials blocks when nothing of the artist's own
 * could be found online (core/musician/view.ts hasWorks), and asks the reader to add what they know. The text speaks of
 * songs and records for an artist of music, of works and pictures for the others (D-139).
 */
export function NoWorksNotice({ music = true }: { music?: boolean }) {
  const t = useCopy()
  return (
    <section className="n-card n-musician__section n-musician__no-works" data-testid="musician-no-works" aria-labelledby="musician-no-works-title">
      <h2 id="musician-no-works-title">{t('musician.noWorks.title')}</h2>
      <p>{t(music ? 'musician.noWorks.text' : 'musician.noWorks.textOther')}</p>
      <p>
        <Link className="n-musician__no-works-cta" to="/suggest">
          {t('musician.noWorks.cta')}
        </Link>
      </p>
    </section>
  )
}
