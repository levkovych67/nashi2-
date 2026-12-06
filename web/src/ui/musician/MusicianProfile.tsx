import type { components } from '../../api/types.gen'
import { useCopy, type CopyKey } from '../../core/i18n/copy'
import { mainDiscipline } from '../../core/musician/kind'
import { socialLinks, workPlatformLinks } from '../../core/musician/platforms'
import { hasWorks } from '../../core/musician/view'
import { BiographySection } from './BiographySection'
import { ImageGallery } from './ImageGallery'
import { LinkIconRow } from './LinkIconRow'
import { MaterialsSection } from './MaterialsSection'
import { MusicianActions } from './MusicianActions'
import { MusicianHeader } from './MusicianHeader'
import { NoWorksNotice } from './NoWorksNotice'
import { OriginSection } from './OriginSection'
import { ProductsSection } from './ProductsSection'
import { ProjectsSection } from './ProjectsSection'
import { TextSourceNote } from './TextSourceNote'
import './musician.css'

export interface MusicianProfileProps {
  musician: components['schemas']['MusicianDetails']
  /** Id of the name heading, for a dialog labelled by it. */
  headingId?: string
  /**
   * Given in the map's profile window: «Показати на карті» calls it instead of leaving for the map with ?musician=.
   * null there means the musician has no pin, so the button is left out.
   */
  onShowOnMap?: (() => void) | null
}

/**
 * The whole profile of an artist of any discipline (D-139), shared by the page /m/:slug and the profile window on the
 * map. It opens (D-170) with the kind, the name and the tagline, then the portrait, then «Показати на карті» with the
 * round heart, then the icons of the social networks and the icons of the platforms where the works are, and for an
 * artist people added (D-169, D-170) a small line on who suggested the profile; the biography follows (on a desktop beside that column). Every block after them is a document card: two columns of
 * cards on a desktop, one on a phone. Without anything to listen to or watch, the «Роботи не знайдено» notice takes
 * the place of the materials card.
 */
export function MusicianProfile({ musician, headingId, onShowOnMap }: MusicianProfileProps) {
  const t = useCopy()
  const text = musician.description ?? musician.summary
  const music = mainDiscipline(musician.disciplines) === 'MUSIC'
  return (
    <article className="n-musician__page">
      <div className="n-musician__lead">
        <div className="n-musician__identity">
          <MusicianHeader musician={musician} headingId={headingId} />
          <ImageGallery images={musician.images} name={musician.name} />
          <MusicianActions musician={musician} onShowOnMap={onShowOnMap} />
          <LinkIconRow links={socialLinks(musician)} label={t('musician.links.SOCIAL')} testId="musician-social-links" />
          <LinkIconRow
            links={workPlatformLinks(musician)}
            label={t(music ? 'musician.listenOn' : 'musician.platformsOther')}
            testId="musician-platform-links"
          />
          {musician.submitted && (
            <p className="n-musician__note n-musician__submitted" data-testid="musician-submitted">
              <i className="n-musician__submitted-dot" aria-hidden="true" />
              {t(`musician.submitted.${musician.submittedBy ?? 'unknown'}` as CopyKey)}
            </p>
          )}
        </div>
        <div className="n-card n-musician__text">
          {musician.biography ? (
            <BiographySection biography={musician.biography} />
          ) : (
            <>
              {text && (
                <p className="n-musician__summary" data-testid="musician-summary">
                  {text}
                </p>
              )}
              <TextSourceNote source={musician.textSource} />
            </>
          )}
        </div>
      </div>
      <div className="n-musician__columns">
        {musician.origin && <OriginSection origin={musician.origin} />}
        {hasWorks(musician) ? <MaterialsSection musician={musician} /> : <NoWorksNotice music={music} />}
        <ProjectsSection projects={musician.projects} />
        <ProductsSection products={musician.products} />
      </div>
    </article>
  )
}
