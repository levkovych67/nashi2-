import { useCopy } from '../../core/i18n/copy'
import { CloseIcon } from '../icons'

/** The round × (44 px) that closes a sheet or a window; its accessible name is «Закрити» (common.close). */
export function CloseButton({ className, onClick, inert }: { className?: string; onClick(): void; inert?: boolean }) {
  const t = useCopy()
  return (
    <button
      type="button"
      className={['n-button', 'n-button--icon', 'n-button--close', className].filter(Boolean).join(' ')}
      aria-label={t('common.close')}
      inert={inert}
      onClick={onClick}
    >
      <CloseIcon />
    </button>
  )
}
