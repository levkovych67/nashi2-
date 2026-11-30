import { useEffect, useId, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { ApiProblem } from '../../../api/client'
import { useMusician } from '../../../api/queries'
import type { components } from '../../../api/types.gen'
import { useCopy } from '../../../core/i18n/copy'
import { loadErrorKey } from '../../../core/i18n/loadError'
import { CloseButton } from '../../layout/CloseButton'
import { canFocus, useFloatingWindow } from '../../layout/useFloatingWindow'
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

/** The musician's pin on the map, if it is drawn: a click or tap on a map marker does not focus it. */
const pinButton = (slug: string) =>
  [...document.querySelectorAll<HTMLElement>('button[data-slug]')].find((el) => el.dataset.slug === slug) ?? null

/** «Останні» in the top bar: it lists the musicians without a pin, whose row is gone once the window opens. */
const topBarTrigger = () => document.querySelector<HTMLElement>('.n-topbar__recent')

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
  // Focus in, the whole app behind inert and still; on close focus goes back to the trigger, or to the musician's pin
  // when nothing had focus (a mouse click or a tap on a map marker does not focus it; a deep link has no trigger), or,
  // for a musician without a pin, to «Останні» (its row was in the panel, which has closed). Decided by the pin, not by
  // what is drawn now: StrictMode closes and opens once right after mount, before a deep link's pin is on the map.
  const { panel, backdrop, top, close, trapTab } = useFloatingWindow({
    onClose,
    inert: () => document.getElementById('root'),
    focusBack: (trigger) => (canFocus(trigger) ? trigger : onShowOnMap ? pinButton(target.slug) : topBarTrigger()),
  })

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
  }, [target.slug, panel])

  // without a pin there is nothing to show on the map: null hides the button
  const showOnMap = onShowOnMap ? () => close(() => onShowOnMap()) : null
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
