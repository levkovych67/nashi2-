import { Link } from 'react-router-dom'
import { useCopy } from '../core/i18n/copy'
import { ExternalLink } from '../ui/musician/ExternalLink'
import '../ui/musician/musician.css'

/** e-Ukraine font by Мінцифри, CC BY 4.0: the attribution links to the official page of the fonts. */
const FONT_LICENSE_URL = 'https://thedigital.gov.ua/fonts'
/**
 * The basemap's licences. The credits on the map fade out after a few seconds (D-102); the OSMF attribution guidelines
 * allow that because the licence can still be found from here.
 */
const OSM_COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright'
const OPENMAPTILES_URL = 'https://openmaptiles.org/'

export default function AboutPage() {
  const t = useCopy()
  return (
    <div className="n-musician" data-testid="about-page">
      <div className="n-musician__page n-musician__page--doc">
        <header className="n-musician__header">
          <h1 className="n-musician__name">{t('about.title')}</h1>
          <p className="n-musician__tagline">{t('app.tagline')}</p>
        </header>
        <div className="n-card n-musician__text">
          <p className="n-musician__paragraph">{t('about.intro')}</p>
        </div>
        <section className="n-card n-musician__section">
          <h2>{t('about.sourcesTitle')}</h2>
          <ul className="n-musician__list">
            <li>{t('about.source.wikipedia')}</li>
            <li data-testid="about-map-source">
              {t('about.source.map')} <ExternalLink href={OSM_COPYRIGHT_URL}>{t('about.source.osm')}</ExternalLink>,{' '}
              <ExternalLink href={OPENMAPTILES_URL}>{t('about.source.omt')}</ExternalLink>, {t('about.source.tiles')}.
            </li>
            <li>{t('about.source.borders')}</li>
            <li>
              <ExternalLink href={FONT_LICENSE_URL}>{t('about.source.font')}</ExternalLink>
            </li>
          </ul>
        </section>
        <div className="n-card n-musician__text n-musician__cta">
          <p className="n-musician__paragraph">{t('about.suggest')}</p>
          <Link className="n-button n-button--primary" to="/suggest">
            {t('submit.title')}
          </Link>
        </div>
      </div>
    </div>
  )
}
