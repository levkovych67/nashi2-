import { forwardRef, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useCopy } from '../../core/i18n/copy'
import { formatDay, type RecentKind, type RecentRow } from '../../core/recent/recent'
import { CloseButton } from './CloseButton'
import { MusicianIcon, NewsIcon, SectionIcon, ThemeIcon, UpdateIcon } from './navIcons'

const KIND_ICON: Record<RecentKind, () => ReactNode> = {
  NEWS: NewsIcon,
  UPDATE: UpdateIcon,
  THEME: ThemeIcon,
  SECTION: SectionIcon,
  MUSICIAN: MusicianIcon,
}

export interface RecentPanelProps {
  id: string
  headingId: string
  rows: readonly RecentRow[]
  /** When the panel was opened: rows of this year show the day without the year. */
  now: number
  failed: boolean
  loading: boolean
  onRetry(): void
  onClose(): void
  /** A musician row: the profile window opens over the map. */
  onMusician(slug: string): void
  /** A curated row with an internal href was followed. */
  onNavigate(): void
}

const isExternal = (href: string) => /^https?:\/\//.test(href)

/**
 * «Останні додані» (D-78): a non-modal card under the top bar with the curated news and the newest musicians. Esc, a
 * click outside and the × close it (the top bar handles the first two and the focus).
 */
export const RecentPanel = forwardRef<HTMLDivElement, RecentPanelProps>(function RecentPanel(
  { id, headingId, rows, now, failed, loading, onRetry, onClose, onMusician, onNavigate },
  ref,
) {
  const t = useCopy()
  const row = (r: RecentRow) => {
    const Icon = KIND_ICON[r.kind]
    const subtitle = r.musician
      ? [t(`musician.kind.${r.musician.kind}`), r.musician.placeName].filter(Boolean).join(' · ')
      : r.text
    const content = (
      <>
        <span className="n-recent__icon">
          <Icon />
        </span>
        <span className="n-recent__body">
          {r.time !== null && (
            <time className="n-recent__date" dateTime={new Date(r.time).toISOString()}>
              {formatDay(r.time, now)}
            </time>
          )}
          <span className="n-recent__name">{r.title}</span>
          {subtitle && <span className="n-recent__text">{subtitle}</span>}
        </span>
      </>
    )
    if (r.musician) {
      const slug = r.musician.slug
      return (
        <button type="button" className="n-recent__row" data-testid="recent-musician" onClick={() => onMusician(slug)}>
          {content}
        </button>
      )
    }
    if (r.href && isExternal(r.href)) {
      return (
        <a className="n-recent__row" href={r.href}>
          {content}
        </a>
      )
    }
    if (r.href) {
      return (
        <Link className="n-recent__row" to={r.href} onClick={onNavigate}>
          {content}
        </Link>
      )
    }
    return <div className="n-recent__row">{content}</div>
  }

  return (
    <div
      ref={ref}
      id={id}
      className="n-card n-recent"
      role="dialog"
      aria-labelledby={headingId}
      tabIndex={-1}
      data-testid="recent-panel"
    >
      <div className="n-recent__head">
        <h2 id={headingId} className="n-recent__title">
          {t('recent.title')}
        </h2>
        <CloseButton className="n-recent__close" onClick={onClose} />
      </div>
      <div className="n-recent__scroll">
        {rows.length > 0 && (
          <ul className="n-recent__list">
            {rows.map((r) => (
              <li key={r.id}>{row(r)}</li>
            ))}
          </ul>
        )}
        {failed ? (
          <p className="n-recent__note" data-testid="recent-error">
            <span>{t('recent.musiciansError')}</span>
            <button type="button" className="n-button n-button--compact" onClick={onRetry}>
              {t('errors.retry')}
            </button>
          </p>
        ) : (
          rows.length === 0 && !loading && <p className="n-recent__note">{t('recent.empty')}</p>
        )}
      </div>
    </div>
  )
})
