import { Link } from 'react-router-dom'
import { useCopy } from '../core/i18n/copy'
import { PageHead } from '../ui/layout/PageHead'
import notFoundArt from '../ui/layout/not-found.webp'

/** Unknown address (or musician): a notice card like the route error, with the way back to the map. */
export default function NotFoundPage() {
  const t = useCopy()
  return (
    <div className="n-card n-route-error">
      <PageHead title={t('seo.notFound.title')} description={t('seo.home.description')} noindex />
      {/* decorative: a map pin that lost its signal (web/scripts/og-render.mjs) */}
      <img className="n-route-error__art" src={notFoundArt} alt="" width={640} height={266} decoding="async" />
      <h1 className="n-route-error__title">{t('errors.notFound')}</h1>
      <div className="n-route-error__actions">
        <Link className="n-button n-button--primary" to="/">
          {t('errors.backToMap')}
        </Link>
      </div>
    </div>
  )
}
