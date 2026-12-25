import { Link } from 'react-router-dom'
import { usePublicConfig } from '../api/queries'
import { useCopy } from '../core/i18n/copy'
import { PageHead } from '../ui/layout/PageHead'
import { shortenDescription } from '../ui/layout/shortenDescription'
import { ExternalLink } from '../ui/musician/ExternalLink'
import aboutHero from '../ui/musician/about-hero.webp'
import '../ui/musician/musician.css'

/** e-Ukraine font by Мінцифри, CC BY 4.0: the attribution links to the official page of the fonts. */
const FONT_LICENSE_URL = 'https://thedigital.gov.ua/fonts'
/**
 * The basemap's licences. The credits on the map fade out after a few seconds (D-102); the OSMF attribution guidelines
 * allow that because the licence can still be found from here.
 */
const OSM_COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright'
const OPENMAPTILES_URL = 'https://openmaptiles.org/'

/**
 * About the project: what the map is, the data sources and licences, and the way to suggest an artist — with the
 * profile form on (D-158, D-171) both entries, «Запропонувати себе» and «Запропонувати митця».
 */
export default function AboutPage() {
  const t = useCopy()
  const profileFlow = usePublicConfig().data?.submission.profileFlow === true
  return (
    <div className="n-musician" data-testid="about-page">
      <PageHead title={t('seo.about.title')} description={shortenDescription(t('about.intro')) ?? t('seo.home.description')} />
      <div className="n-musician__page n-musician__page--doc">
        {/* decorative: the night map as an atlas of sources (web/scripts/og-render.mjs), not content */}
        <img className="n-about-hero" src={aboutHero} alt="" width={1200} height={675} decoding="async" />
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
        <div className="n-card n-musician__text n-musician__cta" data-testid="about-suggest">
          <p className="n-musician__paragraph">{t(profileFlow ? 'about.suggestProfile' : 'about.suggest')}</p>
          {profileFlow ? (
            <div className="n-musician__cta-actions">
              <Link className="n-button n-button--primary" to="/suggest?who=self">
                {t('about.suggestSelf')}
              </Link>
              <Link className="n-button" to="/suggest?who=other">
                {t('submit.title')}
              </Link>
            </div>
          ) : (
            <Link className="n-button n-button--primary" to="/suggest">
              {t('submit.title')}
            </Link>
          )}
        </div>
      </div>
    </div>
  )
}
