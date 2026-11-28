import type { components } from '../../api/types.gen'
import { useCopy } from '../../core/i18n/copy'
import { ExternalLink } from './ExternalLink'
import './musician.css'

/** The biography written by the AI from the listed sources: paragraphs, an AI note, the sources and the text licence (D-73). */
export function BiographySection({ biography }: { biography: components['schemas']['Biography'] }) {
  const t = useCopy()
  return (
    <section className="n-musician__biography" data-testid="musician-biography" aria-labelledby="musician-biography-title">
      <h2 id="musician-biography-title" className="n-musician__biography-title">
        {t('musician.biography.title')}
      </h2>
      {biography.paragraphs.map((p, i) => (
        <p key={i} className="n-musician__paragraph">
          {p}
        </p>
      ))}
      {biography.aiModel && <p className="n-musician__note">{t('musician.biography.aiNote')}</p>}
      {biography.sources.length > 0 && (
        <>
          <h3 className="n-musician__biography-sources">{t('musician.biography.sources')}</h3>
          <ul className="n-musician__links">
            {biography.sources.map((s) => (
              <li key={s.url}>
                <ExternalLink href={s.url}>{s.title}</ExternalLink>
              </li>
            ))}
          </ul>
        </>
      )}
      {biography.license && <p className="n-musician__note">{t('musician.biography.license', { license: biography.license })}</p>}
    </section>
  )
}
