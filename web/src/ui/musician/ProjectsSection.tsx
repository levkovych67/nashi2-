import { Link } from 'react-router-dom'
import type { components } from '../../api/types.gen'
import { useCopy } from '../../core/i18n/copy'
import { ExternalLink } from './ExternalLink'
import './musician.css'

/** Bands and projects the musician took part in; a project that has its own page links to it. */
export function ProjectsSection({ projects }: { projects: components['schemas']['Project'][] }) {
  const t = useCopy()
  if (projects.length === 0) return null
  return (
    <section className="n-card n-musician__section" data-testid="musician-projects" aria-labelledby="musician-projects-title">
      <h2 id="musician-projects-title">{t('musician.projects.title')}</h2>
      <ul className="n-musician__list">
        {projects.map((p, i) => {
          const meta = [p.role, p.years].filter(Boolean).join(' · ')
          return (
            <li key={`${p.name}-${i}`}>
              {p.musicianSlug ? (
                <Link to={`/m/${encodeURIComponent(p.musicianSlug)}`}>{p.name}</Link>
              ) : p.url ? (
                <ExternalLink href={p.url}>{p.name}</ExternalLink>
              ) : (
                <strong>{p.name}</strong>
              )}
              {meta && <span className="n-musician__meta"> · {meta}</span>}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
