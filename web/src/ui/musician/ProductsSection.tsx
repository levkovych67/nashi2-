import type { components } from '../../api/types.gen'
import { useCopy } from '../../core/i18n/copy'
import { ExternalLink } from './ExternalLink'
import './musician.css'

/** Releases, books, merch and tickets, each marked with its kind. */
export function ProductsSection({ products }: { products: components['schemas']['Product'][] }) {
  const t = useCopy()
  if (products.length === 0) return null
  return (
    <section className="n-card n-musician__section" data-testid="musician-products" aria-labelledby="musician-products-title">
      <h2 id="musician-products-title">{t('musician.products.title')}</h2>
      <ul className="n-musician__list">
        {products.map((p, i) => (
          <li key={`${p.title}-${i}`}>
            {p.url ? <ExternalLink href={p.url}>{p.title}</ExternalLink> : <strong>{p.title}</strong>}
            <span className="n-musician__meta">
              {' · '}
              {t(`musician.product.kind.${p.kind}`)}
              {p.year ? ` · ${p.year}` : ''}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
