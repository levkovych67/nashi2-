import { forwardRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useCopy } from '../../core/i18n/copy'
import { requestSuggestClose } from './suggestClose'

/**
 * Sent: the thanks, and the two ways on. «Повернутися до карти» closes the suggestion window the way × and the bar's «−»
 * do (D-122); with no window around the form (a test, another layout) it goes to the map. Stacked full width on a
 * phone, a centred pair from 640 px.
 */
export const SuggestSuccess = forwardRef<HTMLHeadingElement, { name: string; text?: string; onAnother: () => void }>(function SuggestSuccess(
  { name, text, onAnother },
  ref,
) {
  const t = useCopy()
  const navigate = useNavigate()
  return (
    <section className="n-suggest__success" data-testid="suggest-success">
      <h2 ref={ref} tabIndex={-1}>
        {t('submit.success')}
      </h2>
      <p>{text ?? t('submit.successText', { name })}</p>
      <div className="n-suggest__actions n-suggest__actions--done">
        <button type="button" className="n-button" data-testid="suggest-back-to-map" onClick={() => requestSuggestClose() || navigate('/')}>
          {t('errors.backToMap')}
        </button>
        <button type="button" className="n-button n-button--primary" onClick={onAnother}>
          {t('submit.another')}
        </button>
      </div>
    </section>
  )
})
