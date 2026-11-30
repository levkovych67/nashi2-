import { useEffect, useId, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useCopy } from '../../../core/i18n/copy'
import { BellIcon, PlusIcon } from '../navIcons'
import { NavSlot } from '../NavSlot'
import { RecentPanel } from '../RecentPanel'
import { useRecent } from '../useRecent'
import '../layout.css'

/**
 * nav.structure = TOP_BAR_MENU: a top bar with the identity logo (it goes to the map) and three round 44 × 44 icon
 * buttons at the right: «+» to suggest a musician (D-118), the bell of «Останні» (D-78) and the rotating slot (D-81),
 * whose last phase is «Про проєкт» (D-121). No menu: there is nothing left for it. Esc, a click outside (on the blurred
 * page under the bar) or a route change close «Останні»; Esc gives the focus back to the bell.
 */
export function TopBarMenu() {
  const t = useCopy()
  const recent = useRecent()
  const [open, setOpen] = useState(false)
  const actions = useRef<HTMLDivElement>(null)
  const recentButton = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const recentId = useId()
  const headingId = useId()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [, setSearchParams] = useSearchParams()

  const close = (refocus: boolean) => {
    setOpen(false)
    if (refocus) recentButton.current?.focus()
  }
  useEffect(() => setOpen(false), [pathname])
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      // this render's close: the effect runs again whenever `open` changes
      if (e.key === 'Escape') close(true)
    }
    const onPointer = (e: PointerEvent) => {
      if (!actions.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer)
    }
  }, [open])

  // Into «Останні» when it opens: Tab then walks its rows.
  useEffect(() => {
    if (open) panel.current?.focus({ preventScroll: true })
  }, [open])

  // opening marks everything read, also the musicians that arrive while it is open
  const { markSeen } = recent
  useEffect(() => {
    if (open) markSeen()
  }, [open, markSeen])

  // The profile window opens over the map: there by the map's own ?musician= (it flies to the pin and drops the
  // parameter), from another page by going to the map with it.
  const openMusician = (slug: string) => {
    setOpen(false)
    if (pathname === '/') {
      setSearchParams(
        (sp) => {
          sp.set('musician', slug)
          return sp
        },
        { replace: true },
      )
    } else {
      navigate(`/?musician=${encodeURIComponent(slug)}`)
    }
  }

  const recentLabel = t(recent.unread ? 'nav.recentUnread' : 'nav.recent')
  return (
    <>
      <header className="n-topbar">
        <Link to="/" className="n-topbar__brand" aria-label={t('app.name')}>
          <span className="n-topbar__logo" aria-hidden="true" />
        </Link>
        <p className="n-topbar__tagline">{t('app.tagline')}</p>
        <div ref={actions} className="n-topbar__actions">
          {/* suggesting a musician: its own round «+», the form's only entry in the bar (D-118) */}
          <NavLink
            to="/suggest"
            className="n-button n-button--icon n-topbar__icon n-topbar__suggest"
            data-testid="suggest-open"
            aria-label={t('submit.title')}
            title={t('submit.title')}
          >
            <PlusIcon />
          </NavLink>
          <button
            ref={recentButton}
            type="button"
            className="n-button n-button--icon n-topbar__icon n-topbar__recent"
            data-testid="recent-open"
            data-unread={recent.unread}
            aria-label={recentLabel}
            title={recentLabel}
            aria-expanded={open}
            aria-controls={recentId}
            onClick={() => setOpen((o) => !o)}
          >
            <BellIcon />
            {recent.unread && <span className="n-topbar__dot" aria-hidden="true" />}
          </button>
          {open && (
            <RecentPanel
              ref={panel}
              id={recentId}
              headingId={headingId}
              rows={recent.rows}
              now={recent.now}
              failed={recent.failed}
              loading={recent.loading}
              onRetry={recent.retry}
              onClose={() => close(true)}
              onMusician={openMusician}
              onNavigate={() => setOpen(false)}
            />
          )}
          <NavSlot paused={open} />
        </div>
      </header>
      {/* the page below blurred while «Останні» is open; a press on it is outside the bar and closes it */}
      {open && <div className="n-topbar-scrim" aria-hidden="true" data-testid="topbar-scrim" />}
    </>
  )
}
