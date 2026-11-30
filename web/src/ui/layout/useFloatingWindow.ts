import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { prefersReducedMotion } from '../map/viewport'

const EXIT_MS = 160
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])'

/** Bottom edge of the app's top bar: on a phone a window starts below it. */
const topBarBottom = () => document.querySelector('.n-topbar')?.getBoundingClientRect().bottom ?? 0

export const canFocus = (el: HTMLElement | null): el is HTMLElement => !!el && el !== document.body && el.isConnected

/**
 * The behaviour shared by the windows over the map (the profile, D-80; the suggestion form, D-122): the top bar's
 * bottom edge for the layout (`top`), focus into the panel on open and back on close, the page behind inert and not
 * scrolling, Tab kept inside, and a short fade and drop on the way out (none with reduced motion). `inert` names what
 * goes inert (the whole app, or only the page under a top bar that stays usable); `focusBack` gets the element that had
 * focus when the window opened and returns where focus goes when it closes. Escape and the backdrop are the caller's.
 */
export function useFloatingWindow({ onClose, inert, focusBack }: {
  onClose(): void
  inert(): Element | null
  focusBack(trigger: HTMLElement | null): HTMLElement | null
}) {
  const panel = useRef<HTMLElement>(null)
  const backdrop = useRef<HTMLDivElement>(null)
  const [top, setTop] = useState(0)
  const latest = useRef({ onClose, inert, focusBack })
  useLayoutEffect(() => {
    latest.current = { onClose, inert, focusBack }
  })

  const closing = useRef(false)
  const close = useCallback((then?: () => void) => {
    if (closing.current) return
    closing.current = true
    const done = () => {
      closing.current = false
      latest.current.onClose()
      then?.()
    }
    const el = panel.current
    if (!el || typeof el.animate !== 'function' || prefersReducedMotion()) return done()
    const timing = { duration: EXIT_MS, easing: 'ease-in', fill: 'forwards' } as const
    backdrop.current?.animate([{ opacity: 1 }, { opacity: 0 }], timing)
    el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(8px) scale(0.98)' }], timing).finished.then(done, done)
  }, [])

  useLayoutEffect(() => {
    const measure = () => setTop(topBarBottom())
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])

  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null
    const behind = latest.current.inert()
    const overflow = document.body.style.overflow
    panel.current?.focus({ preventScroll: true })
    behind?.setAttribute('inert', '')
    document.body.style.overflow = 'hidden'
    return () => {
      behind?.removeAttribute('inert')
      document.body.style.overflow = overflow
      latest.current.focusBack(trigger)?.focus({ preventScroll: true })
    }
  }, [])

  const trapTab = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Tab' || !panel.current) return
    const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => !el.closest('[inert]'))
    if (items.length === 0) {
      e.preventDefault()
      return
    }
    const first = items[0]
    const last = items[items.length - 1]
    const active = document.activeElement
    if (e.shiftKey && (active === first || active === panel.current)) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && active === last) {
      e.preventDefault()
      first.focus()
    }
  }

  return { panel, backdrop, top, close, trapTab }
}
