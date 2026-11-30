import { Link } from 'react-router-dom'
import { useCopy } from '../../core/i18n/copy'
import './musician.css'

/**
 * «Роботи не знайдено» (D-84): stands in place of the music and materials blocks when nothing of the musician's own
 * could be found online (core/musician/view.ts hasWorks), and asks the reader to add what they know.
 */
export function NoWorksNotice() {
  const t = useCopy()
  return (
    <section className="n-card n-card--accent n-musician__section n-musician__no-works" data-testid="musician-no-works" aria-labelledby="musician-no-works-title">
      <h2 id="musician-no-works-title">{t('musician.noWorks.title')}</h2>
      <p>{t('musician.noWorks.text')}</p>
      <p>
        <Link className="n-musician__no-works-cta" to="/suggest">
          {t('musician.noWorks.cta')}
        </Link>
      </p>
    </section>
  )
}
