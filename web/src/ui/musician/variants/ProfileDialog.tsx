import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { ApiProblem } from '../../../api/client'
import { useMusician } from '../../../api/queries'
import type { components } from '../../../api/types.gen'
import { useCopy } from '../../../core/i18n/copy'
import { loadErrorKey } from '../../../core/i18n/loadError'
import { CloseButton } from '../../layout/CloseButton'
import { prefersReducedMotion } from '../../map/viewport'
import { initials } from '../../map/variants/AvatarRing'
import { MusicianProfile } from '../MusicianProfile'
import '../musician.css'

type MusicianKind = components['schemas']['MusicianKind']

/**
 * The musician the window opens for. The slug is enough: the details load by it. A map pin (or a row of a list such as
 * «Останні») also gives the name, kind and photo to show while they load; a pin satisfies this type.
 */
export interface PreviewTarget {
  slug: string
  name?: string
  kind?: MusicianKind
  thumbUrl?: string
}

export interface PreviewSkinProps {
  target: PreviewTarget
  onClose(): void
  /**
   * «Показати на карті» in the window: the map closes it and brings the pin into view. Given exactly when the map has a
   * pin for the musician; without it the button is left out and focus falls back to «Останні», not to a pin.
   */
  onShowOnMap?(): void
}

const EXIT_MS = 160
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])'

/** Bottom edge of the app's top bar: on a phone the window starts below it. */
const topBarBottom = () => document.querySelector('.n-topbar')?.getBoundingClientRect().bottom ?? 0

/** The musician's pin on the map, if it is drawn: a click or tap on a map marker does not focus it. */
const pinButton = (slug: string) =>
  [...document.querySelectorAll<HTMLElement>('button[data-slug]')].find((el) => el.dataset.slug === slug) ?? null

/** «Останні» in the top bar: it lists the musicians without a pin, whose row is gone once the window opens. */
const topBarTrigger = () => document.querySelector<HTMLElement>('.n-topbar__recent')

const canFocus = (el: HTMLElement | null): el is HTMLElement => !!el && el !== document.body && el.isConnected

/**
 * musician.preview = FLOATING_CARD: the whole profile (the same MusicianProfile as /m/:slug) in a modal window over
 * the map. Centred up to 880 px on a desktop; on a phone 8 px in from the edges below the top bar. Focus moves into it
 * and back to the trigger (or the pin, or «Останні») on close, Tab stays inside, the app behind is inert and does not
 * scroll. Only the round ×, Escape and a click on the backdrop close it. A musician without a pin opens the same way.
 */
export function ProfileDialog({ target, onClose, onShowOnMap }: PreviewSkinProps) {
  const t = useCopy()
  const headingId = useId()
  const { data, error, refetch } = useMusician(target.slug)
  const panel = useRef<HTMLElement>(null)
  const backdrop = useRef<HTMLDivElement>(null)
  const [top, setTop] = useState(0)

  const latest = useRef({ onClose, onShowOnMap, target })
  useLayoutEffect(() => {
    latest.current = { onClose, onShowOnMap, target }
  })

  // a short fade and drop on the way out (none with reduced motion, or where the Web Animations API is missing)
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

  // Focus in, the app behind inert and still; on close focus goes back to the trigger, or to the musician's pin when
  // nothing had focus (a mouse click or a tap on a map marker does not focus it; a deep link has no trigger), or, for a
  // musician without a pin, to «Останні» (its row was in the panel, which has closed).
  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null
    const app = document.getElementById('root')
    const overflow = document.body.style.overflow
    panel.current?.focus({ preventScroll: true })
    app?.setAttribute('inert', '')
    document.body.style.overflow = 'hidden'
    return () => {
      app?.removeAttribute('inert')
      document.body.style.overflow = overflow
      // Decided by the pin, not by what is drawn now: StrictMode runs this once right after mount, before a deep link's
      // pin is on the map, and the next mount takes whatever got focus here as its trigger.
      const { target: musician, onShowOnMap: hasPin } = latest.current
      const back = canFocus(trigger) ? trigger : hasPin ? pinButton(musician.slug) : topBarTrigger()
      back?.focus({ preventScroll: true })
    }
  }, [])

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [close])

  // the details of another musician start at the top
  useEffect(() => {
    panel.current?.querySelector('.n-dialog__body')?.scrollTo?.({ top: 0 })
  }, [target.slug])

  const trapTab = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Tab' || !panel.current) return
    const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)]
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

  // without a pin there is nothing to show on the map: null hides the button
  const showOnMap = onShowOnMap ? () => close(() => latest.current.onShowOnMap?.()) : null
  const notFound = error instanceof ApiProblem && error.status === 404
  // only the slug is known (a deep link): the status names the window until the details bring the name
  const statusId = target.name ? undefined : headingId

  return createPortal(
    <div className="n-dialog" style={{ '--n-dialog-top': `${top}px` } as CSSProperties}>
      <div ref={backdrop} className="n-dialog__backdrop" aria-hidden="true" data-testid="dialog-backdrop" onClick={() => close()} />
      <section
        ref={panel}
        className="n-dialog__panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        tabIndex={-1}
        data-testid="musician-preview"
        onKeyDown={trapTab}
      >
        <CloseButton className="n-dialog__close" onClick={() => close()} />
        <div className="n-musician n-dialog__body">
          {data ? (
            <MusicianProfile musician={data} headingId={headingId} onShowOnMap={showOnMap} />
          ) : (
            <div className="n-musician__page n-dialog__pending">
              <PinHead target={target} headingId={headingId} />
              {error ? (
                <div role="alert" className="n-dialog__status" data-testid="preview-error">
                  <p id={statusId}>{t(notFound ? 'errors.notFound' : loadErrorKey(error))}</p>
                  {!notFound && (
                    <button type="button" className="n-button n-button--primary" onClick={() => void refetch()}>
                      {t('errors.retry')}
                    </button>
                  )}
                </div>
              ) : (
                <p id={statusId} role="status" className="n-dialog__status" data-testid="preview-loading">
                  {t('common.loading')}
                </p>
              )}
            </div>
          )}
        </div>
      </section>
    </div>,
    document.body,
  )
}

/** What the pin (or list row) already knows while the details load: photo (or initials), kind and name. With only the
 * slug, a blank photo place keeps the layout and the status below names the window. */
function PinHead({ target, headingId }: { target: PreviewTarget; headingId: string }) {
  const t = useCopy()
  const [broken, setBroken] = useState(false)
  const { name, kind, thumbUrl } = target
  return (
    <header className="n-dialog__pin">
      <figure className="n-dialog__photo" data-testid="preview-photo">
        {thumbUrl && !broken ? (
          <img src={thumbUrl} alt="" decoding="async" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
        ) : (
          name && <span aria-hidden="true">{initials(name)}</span>
        )}
      </figure>
      {name && (
        <div className="n-musician__header">
          {kind && <p className="n-musician__eyebrow">{t(`musician.kind.${kind}`)}</p>}
          <h1 id={headingId} className="n-musician__name">
            {name}
          </h1>
        </div>
      )}
    </header>
  )
}
