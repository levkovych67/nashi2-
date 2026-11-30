import { Link } from 'react-router-dom'
import { useCopy } from '../core/i18n/copy'

/** Unknown address (or musician): a notice card like the route error, with the way back to the map. */
export default function NotFoundPage() {
  const t = useCopy()
  return (
    <div className="n-card n-card--accent n-route-error">
      <h1 className="n-route-error__title">{t('errors.notFound')}</h1>
      <div className="n-route-error__actions">
        <Link className="n-button n-button--primary" to="/">
          {t('errors.backToMap')}
        </Link>
      </div>
    </div>
  )
}
