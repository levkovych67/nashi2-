import { useQuery } from '@tanstack/react-query'
import { musicianQuery } from '../../api/queries'
import { useCopy } from '../../core/i18n/copy'
import { socialLinks, workPlatformLinks, type PlatformLink } from '../../core/musician/platforms'
import { ExternalLink } from '../musician/ExternalLink'
import { PlatformIcon } from '../musician/PlatformIcon'

/** The profile's two rows as one: social and reference pages (Wikipedia too) first, then where the works are. */
function recentLinks(...rows: PlatformLink[][]): PlatformLink[] {
  const seen = new Set<string>()
  return rows.flat().filter((l) => !seen.has(l.url) && Boolean(seen.add(l.url)))
}

/**
 * The pages of a newest musician under its row in «Останні» (D-173): the round links of its profile, in the profile's
 * order, each in a new tab. Read from the profile's own query, so the profile then opens at once. Nothing while it
 * loads, when it fails or when the musician has no links.
 */
export function RecentLinks({ slug, name }: { slug: string; name: string }) {
  const t = useCopy()
  const { data } = useQuery(musicianQuery(slug))
  if (!data) return null
  const links = recentLinks(socialLinks(data), workPlatformLinks(data))
  if (links.length === 0) return null
  return (
    <ul className="n-recent__links" aria-label={t('recent.links', { name })} data-testid="recent-links">
      {links.map((l) => {
        const label = l.platform === 'OTHER' ? (l.host ?? l.url) : t(`musician.platform.${l.platform}`)
        return (
          <li key={l.url}>
            <ExternalLink href={l.url} className="n-button n-button--icon n-recent__link" label={label}>
              <PlatformIcon platform={l.platform} />
            </ExternalLink>
          </li>
        )
      })}
    </ul>
  )
}
