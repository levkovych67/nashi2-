import type { ReactNode } from 'react'
import { isSafeHttpUrl } from '../../core/musician/view'

export { hostOf } from '../../core/musician/platforms'

/**
 * An external link: only http(s) addresses are rendered, always in a new tab without access to this page. `label`
 * names a link that shows only an icon (also as its tooltip).
 */
export function ExternalLink({ href, children, className, label }: { href: string | null | undefined; children: ReactNode; className?: string; label?: string }) {
  if (!isSafeHttpUrl(href)) return null
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className} aria-label={label} title={label}>
      {children}
    </a>
  )
}
