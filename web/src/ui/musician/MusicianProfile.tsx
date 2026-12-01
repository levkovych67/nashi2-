import type { components } from '../../api/types.gen'
import { mainDiscipline } from '../../core/musician/kind'
import { hasWorks } from '../../core/musician/view'
import { BiographySection } from './BiographySection'
import { ImageGallery } from './ImageGallery'
import { LikeButton } from './LikeButton'
import { LinksSection } from './LinksSection'
import { MaterialsSection } from './MaterialsSection'
import { MusicSection } from './MusicSection'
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
 * The whole profile of an artist of any discipline (D-139), shared by the page /m/:slug and the profile window on the map. The name and the
 * biography open it, the portrait stands beside them (below the name on a phone). Every block after them is a
 * document card: two columns of cards on a desktop, one on a phone. Without anything to listen to or watch, the
 * «Роботи не знайдено» notice takes the place of the music and materials cards.
 */
export function MusicianProfile({ musician, headingId, onShowOnMap }: MusicianProfileProps) {
  const text = musician.description ?? musician.summary
  return (
    <article className="n-musician__page">
      <div className="n-musician__lead">
        <MusicianHeader musician={musician} headingId={headingId} onShowOnMap={onShowOnMap} />
        <ImageGallery images={musician.images} name={musician.name} />
        <LikeButton musicianId={musician.id} serverCount={musician.likesCount} />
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
        {hasWorks(musician) ? (
          <>
            <MusicSection music={musician.materials.music} />
            <MaterialsSection musician={musician} />
          </>
        ) : (
          <NoWorksNotice music={mainDiscipline(musician.disciplines) === 'MUSIC'} />
        )}
        <ProjectsSection projects={musician.projects} />
        <ProductsSection products={musician.products} />
      </div>
      <div className="n-musician__columns n-musician__columns--links">
        <LinksSection links={musician.links} />
      </div>
    </article>
  )
}
