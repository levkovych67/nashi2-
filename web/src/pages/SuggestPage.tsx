import { useLocation, useNavigate } from 'react-router-dom'
import { usePublicConfig } from '../api/queries'
import type { SuggestState } from '../ui/suggest/suggestClose'
import { PageHead } from '../ui/layout/PageHead'
import { useCopy } from '../core/i18n/copy'
import { SuggestWindow } from '../ui/suggest/SuggestWindow'

const WHO = { self: 'SELF', other: 'OTHER' } as const

/**
 * /suggest (D-122): the suggestion window over the map. A child route of the map, so the map under it stays mounted
 * while the window opens and closes. Closing goes back to the map: Back when the «+» opened it from the map (its
 * camera, filters and history entry as they were), else a replace to the map (a deep link, the About page's buttons).
 * With config.submission.profileFlow (D-171) the window holds the profile form; `?who=self|other` skips its choice
 * (D-158) and is left behind on the way out.
 */
export default function SuggestPage() {
  const t = useCopy()
  const navigate = useNavigate()
  const location = useLocation()
  const config = usePublicConfig()
  const overMap = (location.state as SuggestState | null)?.overMap === true
  const params = new URLSearchParams(location.search)
  const who = WHO[params.get('who') as keyof typeof WHO] ?? null
  const leave = () => {
    if (overMap) return navigate(-1)
    params.delete('who')
    const search = params.toString()
    navigate({ pathname: '/', search: search ? `?${search}` : '' }, { replace: true })
  }
  // a config that does not load keeps the old form, as the flag's default
  const profileFlow = config.isPending ? null : config.data?.submission.profileFlow === true
  return (
    <>
      <PageHead title={t('seo.suggest.title')} description={t('seo.suggest.description')} noindex />
      <SuggestWindow onClose={leave} profileFlow={profileFlow} who={who} />
    </>
  )
}
