import { useCopy } from '../../core/i18n/copy'
import type { PlatformLink } from '../../core/musician/platforms'
import { ExternalLink } from './ExternalLink'
import { PlatformIcon } from './PlatformIcon'
import './musician.css'

/**
 * A row of round icon links of the profile (D-170): the social row or the row of the platforms where the works are.
 * Icons only; each link is named by its platform (an OTHER page by its host), shown as a tooltip too. Nothing without links.
 */
export function LinkIconRow({ links, label, testId }: { links: PlatformLink[]; label: string; testId: string }) {
  const t = useCopy()
  if (links.length === 0) return null
  return (
    <ul className="n-musician__icons" aria-label={label} data-testid={testId}>
      {links.map((l) => {
        const name = l.platform === 'OTHER' ? (l.host ?? l.url) : t(`musician.platform.${l.platform}`)
        return (
          <li key={l.platform === 'OTHER' ? `OTHER:${l.host}` : l.platform}>
            <ExternalLink href={l.url} className="n-button n-button--icon n-musician__icon-link" label={name}>
              <PlatformIcon platform={l.platform} />
            </ExternalLink>
          </li>
        )
      })}
    </ul>
  )
}
