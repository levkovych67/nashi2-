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

type MapPin = components['schemas']['MapPin']

export interface PreviewSkinProps {
  pin: MapPin
  onClose(): void
  /** «Показати на карті» in the window: the map closes it and brings the pin into view. */
  onShowOnMap?(pin: MapPin): void
}

const EXIT_MS = 160
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])'

/** Bottom edge of the app's top bar: on a phone the window starts below it. */
const topBarBottom = () => document.querySelector('.n-topbar')?.getBoundingClientRect().bottom ?? 0

/** The musician's pin on the map, if it is drawn: a click or tap on a map marker does not focus it. */
const pinButton = (slug: string) =>
  [...document.querySelectorAll<HTMLElement>('button[data-slug]')].find((el) => el.dataset.slug === slug) ?? null

/**
 * musician.preview = FLOATING_CARD: the whole profile (the same MusicianProfile as /m/:slug) in a modal window over
 * the map. Centred up to 880 px on a desktop; on a phone 8 px in from the edges below the top bar. Focus moves into it
 * and back to the pin on close, Tab stays inside, the app behind is inert and does not scroll. Only the round ×,
 * Escape and a click on the backdrop close it.
 */
export function ProfileDialog({ pin, onClose, onShowOnMap }: PreviewSkinProps) {
  const t = useCopy()
  const headingId = useId()
  const { data, error, refetch } = useMusician(pin.slug)
  const panel = useRef<HTMLElement>(null)
  const backdrop = useRef<HTMLDivElement>(null)
  const [top, setTop] = useState(0)

  const latest = useRef({ onClose, onShowOnMap, pin })
  useLayoutEffect(() => {
    latest.current = { onClose, onShowOnMap, pin }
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
  // nothing had focus (a mouse click or a tap on a map marker does not focus it; a deep link has no trigger).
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
      const back = trigger?.isConnected && trigger !== document.body ? trigger : pinButton(latest.current.pin.slug)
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
  }, [pin.slug])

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

  const showOnMap = onShowOnMap ? () => close(() => latest.current.onShowOnMap?.(latest.current.pin)) : undefined
  const notFound = error instanceof ApiProblem && error.status === 404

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
              <PinHead pin={pin} headingId={headingId} />
              {error ? (
                <div role="alert" className="n-dialog__status" data-testid="preview-error">
                  <p>{t(notFound ? 'errors.notFound' : loadErrorKey(error))}</p>
                  {!notFound && (
                    <button type="button" className="n-button n-button--primary" onClick={() => void refetch()}>
                      {t('errors.retry')}
                    </button>
                  )}
                </div>
              ) : (
                <p role="status" className="n-dialog__status" data-testid="preview-loading">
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

/** What the pin already knows while the details load: photo (or initials), kind and name. */
function PinHead({ pin, headingId }: { pin: MapPin; headingId: string }) {
  const t = useCopy()
  const [broken, setBroken] = useState(false)
  return (
    <header className="n-dialog__pin">
      <figure className="n-dialog__photo" data-testid="preview-photo">
        {pin.thumbUrl && !broken ? (
          <img src={pin.thumbUrl} alt="" decoding="async" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
        ) : (
          <span aria-hidden="true">{initials(pin.name)}</span>
        )}
      </figure>
      <div className="n-musician__header">
        <p className="n-musician__eyebrow">{t(`musician.kind.${pin.kind}`)}</p>
        <h1 id={headingId} className="n-musician__name">
          {pin.name}
        </h1>
      </div>
    </header>
  )
}
