import { lazy, Suspense, useCallback, useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { useDesign } from '../../core/design/config'
import { useCopy } from '../../core/i18n/copy'
import { CloseButton } from '../layout/CloseButton'
import { useFloatingWindow } from '../layout/useFloatingWindow'
import { resolveVariant } from '../variants'
import type { Relation } from '../../core/submission/profileDraft'
import type { UnsavedSuggestion } from './SuggestForm'
import { registerSuggestClose, SUGGEST_WINDOW_ID } from './suggestClose'
import '../musician/musician.css'
import './suggest.css'

// The profile form (D-159) in its own chunk: neither the map nor the old form loads it (the bundle budget).
const ProfileFlow = lazy(() => import('./profile/ProfileFlow'))

const CONFIRM_TEXT = { photos: 'submit.closeConfirm.photos', uploading: 'submit.closeConfirm.uploading', sending: 'submit.closeConfirm.sending' } as const

/** The «+» of the top bar: focus goes back to it when the window closes. */
const plusButton = () => document.querySelector<HTMLElement>('[data-testid="suggest-open"]')

export interface SuggestWindowProps {
  onClose(): void
  /**
   * config.submission.profileFlow (D-171): true shows the profile form (the choice of self or another artist first,
   * D-158), false the old form; null while the config loads.
   */
  profileFlow?: boolean | null
  /** `?who=self|other`: the profile form skips the choice. */
  who?: Relation | null
}

/**
 * «Запропонувати митця» (D-158) as a window over the map (D-122), like the profile window: a Diia pane over the blurred
 * map, below the top bar, which stays usable (its «+» is a «−» meanwhile); 8 px in on a phone, centred on a desktop,
 * the form scrolling inside. The multi-step form is the user's work, so a click on the backdrop does nothing; only ×,
 * Escape and the bar's «−» close it. The text fields (and the profile form's finished uploads) live on in the form's
 * session draft; the old form's photos, a file still uploading and a sending in progress would be lost, so then it asks
 * first. Focus moves in and returns to the «+». Both forms load lazily, with the window.
 */
export function SuggestWindow({ onClose, profileFlow = false, who = null }: SuggestWindowProps) {
  const t = useCopy()
  const Form = resolveVariant<{ onUnsavedChange?(u: UnsavedSuggestion): void }>('submission.form', useDesign())
  const headingId = useId()
  const confirmTitle = useId()
  const confirmText = useId()
  const unsaved = useRef<UnsavedSuggestion>(null)
  const [asking, setAsking] = useState<Exclude<UnsavedSuggestion, null> | null>(null)
  const stay = useRef<HTMLButtonElement>(null)

  const { panel, backdrop, top, close, trapTab } = useFloatingWindow({
    onClose,
    // only the page under the bar: the bar's «−», bell and slot stay usable
    inert: () => document.querySelector('.n-main'),
    focusBack: () => plusButton(),
  })

  /** ×, Escape and the «−»: close, or ask first when something would be lost. */
  const request = useCallback(() => {
    if (unsaved.current) setAsking(unsaved.current)
    else close()
  }, [close])

  useEffect(() => registerSuggestClose(request), [request])
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      // an inner control that used this Escape (the place list closing) keeps it
      if (e.key !== 'Escape' || e.defaultPrevented) return
      // a top-bar panel open over the window takes its own Escape
      if (document.querySelector('[data-testid="topbar-scrim"]')) return
      if (asking) setAsking(null)
      else request()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [asking, request])

  // the question takes the focus on its safe answer; back to the window when it goes
  useEffect(() => {
    if (asking) stay.current?.focus()
  }, [asking])
  const keep = () => {
    setAsking(null)
    panel.current?.focus({ preventScroll: true })
  }
  const onUnsavedChange = useCallback((u: UnsavedSuggestion) => {
    unsaved.current = u
  }, [])

  return createPortal(
    <div className="n-dialog n-dialog--under-bar" style={{ '--n-dialog-top': `${top}px` } as CSSProperties}>
      {/* no onClick: a click beside the window must not throw away a half-filled form */}
      <div ref={backdrop} className="n-dialog__backdrop" aria-hidden="true" data-testid="dialog-backdrop" />
      <section
        ref={panel}
        id={SUGGEST_WINDOW_ID}
        className="n-dialog__panel n-suggest-window"
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        tabIndex={-1}
        data-testid="suggest-window"
        onKeyDown={trapTab}
      >
        <CloseButton className="n-dialog__close" onClick={request} inert={asking ? true : undefined} />
        <div className="n-suggest n-dialog__body" inert={asking ? true : undefined}>
          <div className="n-suggest__page">
            <header className="n-suggest__header">
              <h1 id={headingId}>{t('submit.title')}</h1>
              {profileFlow === false && <p>{t('submit.intro')}</p>}
            </header>
            <Suspense fallback={<Loading />}>
              {profileFlow === null ? (
                <Loading />
              ) : profileFlow ? (
                <ProfileFlow who={who} onUnsavedChange={onUnsavedChange} />
              ) : (
                Form && <Form onUnsavedChange={onUnsavedChange} />
              )}
            </Suspense>
          </div>
        </div>
        {asking && (
          <div className="n-suggest-confirm__veil">
            <div
              className="n-card n-suggest-confirm"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby={confirmTitle}
              aria-describedby={confirmText}
              data-testid="suggest-close-confirm"
            >
              <h2 id={confirmTitle}>{t('submit.closeConfirm.title')}</h2>
              <p id={confirmText}>{t(CONFIRM_TEXT[asking])}</p>
              <div className="n-suggest-confirm__actions">
                <button ref={stay} type="button" className="n-button n-button--primary" onClick={keep}>
                  {t('submit.closeConfirm.stay')}
                </button>
                <button type="button" className="n-button" onClick={() => close()}>
                  {t('submit.closeConfirm.leave')}
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>,
    document.body,
  )
}

function Loading() {
  const t = useCopy()
  return (
    <p className="n-suggest__status" role="status">
      {t('common.loading')}
    </p>
  )
}
