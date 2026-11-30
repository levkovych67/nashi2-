import { useEffect, useId, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useCopy } from '../../../core/i18n/copy'
import { BellIcon, MenuIcon, PlusIcon } from '../navIcons'
import { NavSlot } from '../NavSlot'
import { RecentPanel } from '../RecentPanel'
import { useRecent } from '../useRecent'
import '../layout.css'

type Panel = 'menu' | 'recent'

/** Whether focus can go back to `el`: still in the page and not an inactive (inert) phase of the slot. */
const focusable = (el: HTMLElement | null): el is HTMLElement => !!el && el.isConnected && !el.closest('[inert]')

/**
 * nav.structure = TOP_BAR_MENU: a top bar with the identity logo and three round 44 × 44 icon buttons at the right: the
 * bell of «Останні» (D-78), the menu of the app sections, and the rotating slot (D-81). One panel at a time; Esc, a
 * click outside (on the blurred page under the bar) or a route change close it, and Esc gives the focus back to the
 * button that opened it.
 */
export function TopBarMenu() {
  const t = useCopy()
  const recent = useRecent()
  const [open, setOpen] = useState<Panel | null>(null)
  const actions = useRef<HTMLDivElement>(null)
  const menuButton = useRef<HTMLButtonElement>(null)
  const recentButton = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLElement | null>(null)
  const listId = useId()
  const recentId = useId()
  const headingId = useId()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [, setSearchParams] = useSearchParams()

  const toggle = (which: Panel, from: HTMLElement) => {
    trigger.current = from
    setOpen((current) => (current === which ? null : which))
  }
  const close = (refocus: boolean) => {
    const which = open
    setOpen(null)
    if (!refocus) return
    const back = focusable(trigger.current) ? trigger.current : which === 'recent' ? recentButton.current : menuButton.current
    back?.focus()
  }
  useEffect(() => setOpen(null), [pathname])
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      // this render's close: the effect runs again whenever `open` changes
      if (e.key === 'Escape') close(true)
    }
    const onPointer = (e: PointerEvent) => {
      if (!actions.current?.contains(e.target as Node)) setOpen(null)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer)
    }
  }, [open])

  // Into «Останні» when it opens: Tab then walks its rows. The menu list follows its button, so Tab reaches it next.
  useEffect(() => {
    if (open === 'recent') panel.current?.focus({ preventScroll: true })
  }, [open])

  // opening marks everything read, also the musicians that arrive while it is open
  const { markSeen } = recent
  useEffect(() => {
    if (open === 'recent') markSeen()
  }, [open, markSeen])

  // The profile window opens over the map: there by the map's own ?musician= (it flies to the pin and drops the
  // parameter), from another page by going to the map with it.
  const openMusician = (slug: string) => {
    setOpen(null)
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
            aria-expanded={open === 'recent'}
            aria-controls={recentId}
            onClick={(e) => toggle('recent', e.currentTarget)}
          >
            <BellIcon />
            {recent.unread && <span className="n-topbar__dot" aria-hidden="true" />}
          </button>
          {open === 'recent' && (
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
              onNavigate={() => setOpen(null)}
            />
          )}
          <nav className="n-topbar__nav" aria-label={t('nav.menu')}>
            <button
              ref={menuButton}
              type="button"
              className="n-button n-button--icon n-topbar__icon n-topbar__menu"
              data-testid="menu-open"
              aria-label={t('nav.menu')}
              title={t('nav.menu')}
              aria-expanded={open === 'menu'}
              aria-controls={listId}
              onClick={(e) => toggle('menu', e.currentTarget)}
            >
              <MenuIcon />
            </button>
            {open === 'menu' && (
              <ul id={listId} className="n-card n-topbar__list">
                <li>
                  <NavLink to="/" end className="n-topbar__item">
                    {t('nav.map')}
                  </NavLink>
                </li>
                <li>
                  <NavLink to="/about" className="n-topbar__item">
                    {t('nav.about')}
                  </NavLink>
                </li>
              </ul>
            )}
          </nav>
          <NavSlot
            hasNews={recent.rows.length > 0}
            unread={recent.unread}
            paused={open !== null}
            recentOpen={open === 'recent'}
            recentId={recentId}
            onNews={(el) => toggle('recent', el)}
          />
        </div>
      </header>
      {/* the page below blurred while a panel is open; a press on it is outside the bar and closes the panel */}
      {open && <div className="n-topbar-scrim" aria-hidden="true" data-testid="topbar-scrim" />}
    </>
  )
}
