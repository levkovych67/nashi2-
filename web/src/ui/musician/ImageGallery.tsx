import { useState } from 'react'
import type { components } from '../../api/types.gen'
import { useCopy } from '../../core/i18n/copy'
import { initials } from '../map/variants/AvatarRing'
import { PhotoCredit } from './PhotoCredit'
import './musician.css'

type Image = components['schemas']['Image']

const added = (set: Set<string>, url: string) => (set.has(url) ? set : new Set(set).add(url))

/**
 * Portrait of the musician with the photo credit; several photos get a strip of thumbnails; none → initials. A photo
 * that fails to load never shows the browser's broken-image icon: the portrait moves on to the next photo that works
 * (or the initials), and a thumbnail that fails leaves the strip.
 */
export function ImageGallery({ images, name }: { images: Image[]; name: string }) {
  const t = useCopy()
  const [index, setIndex] = useState(0)
  // addresses that failed: a photo (url) leaves the gallery, a thumbnail (thumbUrl) only the strip
  const [broken, setBroken] = useState<Set<string>>(() => new Set())
  const [brokenThumbs, setBrokenThumbs] = useState<Set<string>>(() => new Set())
  // the chosen photo, or the next one after it that has not failed
  const shown = images.map((_, k) => (index + k) % images.length).find((i) => !broken.has(images[i].url))
  const current = shown === undefined ? undefined : images[shown]
  const thumbs = images
    .map((image, i) => ({ image, i }))
    .filter(({ image }) => !broken.has(image.url) && !brokenThumbs.has(image.thumbUrl))
  return (
    <div className="n-musician__gallery">
      <figure className="n-musician__portrait" data-testid="musician-image">
        {current ? (
          <img
            key={current.url}
            src={current.url}
            alt={current.alt || name}
            decoding="async"
            fetchPriority="high"
            referrerPolicy="no-referrer"
            onError={() => setBroken((prev) => added(prev, current.url))}
          />
        ) : (
          <span className="n-musician__monogram" aria-hidden="true">
            {initials(name)}
          </span>
        )}
      </figure>
      {current && <PhotoCredit credit={current.credit} />}
      {thumbs.length > 1 && (
        <ul className="n-musician__thumbs">
          {thumbs.map(({ image, i }, n) => (
            <li key={image.url}>
              <button type="button" aria-pressed={i === shown} aria-label={t('musician.photoNumber', { n: n + 1 })} onClick={() => setIndex(i)}>
                <img
                  src={image.thumbUrl}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={() => setBrokenThumbs((prev) => added(prev, image.thumbUrl))}
                />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
