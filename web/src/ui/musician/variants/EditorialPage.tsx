import type { components } from '../../../api/types.gen'
import { BiographySection } from '../BiographySection'
import { ImageGallery } from '../ImageGallery'
import { LikeButton } from '../LikeButton'
import { LinksSection } from '../LinksSection'
import { MaterialsSection } from '../MaterialsSection'
import { MusicSection } from '../MusicSection'
import { MusicianHeader } from '../MusicianHeader'
import { OriginSection } from '../OriginSection'
import { ProductsSection } from '../ProductsSection'
import { ProjectsSection } from '../ProjectsSection'
import { TextSourceNote } from '../TextSourceNote'
import '../musician.css'

export interface MusicianPageSkinProps {
  musician: components['schemas']['MusicianDetails']
}

/**
 * musician.page = EDITORIAL: the name and the biography open the page, the portrait stands beside them (below the
 * name on a phone). Every block after them is a document card: two columns of cards on a desktop, one on a phone.
 */
export function EditorialPage({ musician }: MusicianPageSkinProps) {
  const text = musician.description ?? musician.summary
  return (
    <article className="n-musician__page">
      <div className="n-musician__lead">
        <MusicianHeader musician={musician} />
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
        <MusicSection music={musician.materials.music} />
        <MaterialsSection musician={musician} />
        <ProjectsSection projects={musician.projects} />
        <ProductsSection products={musician.products} />
      </div>
      <div className="n-musician__columns n-musician__columns--links">
        <LinksSection links={musician.links} />
      </div>
    </article>
  )
}
