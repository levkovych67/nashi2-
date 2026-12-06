import type { components } from '../../api/types.gen'
import { useCopy, type CopyKey } from '../../core/i18n/copy'
import { isSafeHttpUrl } from '../../core/musician/view'
import { ExternalLink } from './ExternalLink'
import './musician.css'

type Work = components['schemas']['Work']

/** The works by type, in the order a type first comes (D-140): albums, paintings, books, roles… */
export function worksByType(works: readonly Work[]): [Work['type'], Work[]][] {
  const groups = new Map<Work['type'], Work[]>()
  for (const w of works) groups.set(w.type, [...(groups.get(w.type) ?? []), w])
  return [...groups]
}

/** An address an <img> may load: http(s), or a path of this site (the mocks' fixture pictures). */
const loadable = (url: string | null | undefined): url is string => isSafeHttpUrl(url) || (!!url && /^\/[^/]/.test(url))

type CreditedImage = components['schemas']['WorkImage'] & { credit: components['schemas']['ImageCredit'] }

/**
 * The picture of a work, when it can be shown with its credit. An uploaded picture (`uploaded`, no credit, D-165)
 * gets its own caption with the profile form (stage D1); until then it is listed like a work without one.
 */
const credited = (w: Work): CreditedImage | null =>
  w.image && loadable(w.image.url) && w.image.credit ? (w.image as CreditedImage) : null

/**
 * The artist's works in blocks by type (D-140): a heading per type; a work with a picture from Commons (a painting, a
 * sculpture, a building) as a figure with its credit, the rest as a list of title and year linking to the article.
 */
export function WorksList({ works }: { works: readonly Work[] }) {
  const t = useCopy()
  return (
    <div className="n-musician__works" data-testid="musician-works">
      {worksByType(works).map(([type, items]) => {
        const pictured = items.filter(credited)
        const plain = items.filter((w) => !credited(w))
        return (
          <section key={type} className="n-musician__works-group" data-testid={`works-${type}`} aria-label={t(`musician.works.${type}` as CopyKey)}>
            <h3>{t(`musician.works.${type}` as CopyKey)}</h3>
            {pictured.length > 0 && (
              <ul className="n-musician__work-gallery">
                {pictured.map((w, i) => {
                  const image = credited(w)!
                  const credit = [image.credit.author, image.credit.license].filter(Boolean).join(', ')
                  return (
                    <li key={`${w.title}-${i}`}>
                      <figure className="n-musician__work">
                        <img
                          src={loadable(image.thumbUrl) ? image.thumbUrl : image.url}
                          alt={t('musician.workImage', { title: w.title })}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                        />
                        <figcaption>
                          <span className="n-musician__work-title">
                            {isSafeHttpUrl(w.url) ? <ExternalLink href={w.url}>{w.title}</ExternalLink> : w.title}
                            {w.year ? ` · ${w.year}` : ''}
                          </span>
                          <small className="n-musician__work-credit">
                            {isSafeHttpUrl(image.credit.sourceUrl) ? (
                              <ExternalLink href={image.credit.sourceUrl}>{credit || t('musician.photoCredit')}</ExternalLink>
                            ) : (
                              credit || t('musician.photoCredit')
                            )}
                          </small>
                        </figcaption>
                      </figure>
                    </li>
                  )
                })}
              </ul>
            )}
            {plain.length > 0 && (
              <ul className="n-musician__list">
                {plain.map((w, i) => (
                  <li key={`${w.title}-${i}`}>
                    {isSafeHttpUrl(w.url) ? <ExternalLink href={w.url}>{w.title}</ExternalLink> : w.title}
                    {w.year ? ` · ${w.year}` : ''}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )
      })}
    </div>
  )
}
