import { useCopy } from '../../core/i18n/copy'
import { LegendBar } from './variants/LegendBar'

/**
 * The standing explanation of what a pin marks (D-14), as text: always in the musician's card and profile, and the bar
 * under the map unless map.origin-notice is INFO_BUTTON (D-152: there the «i» beside the sound shows it, OriginInfo).
 */
export function OriginNotice() {
  const t = useCopy()
  return (
    <div className="n-origin-notice" data-testid="origin-notice">
      <LegendBar text={t('map.originNotice')} />
    </div>
  )
}
