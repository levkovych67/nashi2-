import { useParams } from 'react-router-dom'
import { ApiProblem } from '../api/client'
import { useMusician } from '../api/queries'
import { useDesign } from '../core/design/config'
import { useCopy } from '../core/i18n/copy'
import { loadErrorKey } from '../core/i18n/loadError'
import { PageHead } from '../ui/layout/PageHead'
import { shortenDescription } from '../ui/layout/shortenDescription'
import type { MusicianPageSkinProps } from '../ui/musician/variants/EditorialPage'
import { resolveVariant } from '../ui/variants'
import NotFoundPage from './NotFoundPage'
import '../ui/musician/musician.css'

export default function MusicianPage() {
  const t = useCopy()
  const { slug = '' } = useParams()
  const { data, error, isPending, refetch } = useMusician(slug)
  const Page = resolveVariant<MusicianPageSkinProps>('musician.page', useDesign())

  if (error instanceof ApiProblem && error.status === 404) return <NotFoundPage />
  // the first of summary, description, tagline that has any text; the home description when none has
  const description = data && ([data.summary, data.description, data.tagline].map((text) => shortenDescription(text ?? '')).find((text) => text !== null) ?? t('seo.home.description'))
  return (
    <div className="n-musician">
      {/* while the musician loads, or when the load fails (not a 404): the brand alone, no description */}
      {data ? <PageHead title={`${data.name} — ${t('app.name')}`} description={description} /> : <PageHead title={t('app.name')} />}
      {data && Page && <Page musician={data} />}
      {isPending && (
        <p role="status" className="n-musician__page n-musician__status" data-testid="page-loading">
          {t('common.loading')}
        </p>
      )}
      {error && (
        <div role="alert" className="n-musician__page n-musician__status" data-testid="page-error">
          <p>{t(loadErrorKey(error))}</p>
          <button type="button" className="n-button n-button--primary" onClick={() => void refetch()}>
            {t('errors.retry')}
          </button>
        </div>
      )}
    </div>
  )
}
