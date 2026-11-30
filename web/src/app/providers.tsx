import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { DESIGN_ADMIN } from '../core/design/admin'
import { AdminDesignRoot } from '../core/design/AdminDesignRoot'
import { DesignContext, loadDesignConfig, withDecisionOverrides } from '../core/design/config'
import type { DecisionsFile } from '../core/design/types'
import { AudioRoot } from '../core/audio/AudioRoot'
import { LikesRoot } from '../core/likes/LikesRoot'
import { CopyContext, createCopy } from '../core/i18n/copy'
import { ThemeRoot } from '../core/theme/ThemeRoot'
import decisions from '../design/decisions.json'
import copyOverrides from '../design/copy.uk.json'

declare global {
  interface Window {
    /** e2e / mock runs only: decisions over src/design/decisions.json, set before the app loads (e.g. APPROVED ones). */
    __nashiDecisions?: DecisionsFile['decisions']
  }
}

// Never read in a production build: the condition is false there and the lookup is dropped.
const TEST_HOOKS = import.meta.env.DEV || import.meta.env.VITE_API_MOCK === '1'
const base = withDecisionOverrides(decisions as DecisionsFile, TEST_HOOKS ? window.__nashiDecisions : undefined)
const design = loadDesignConfig(base)
const copy = createCopy(copyOverrides)

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 1 } } }))
  return (
    <ThemeRoot>
      <QueryClientProvider client={client}>
        <Design>
          <CopyContext.Provider value={copy}>
            <AudioRoot>
              <LikesRoot>{children}</LikesRoot>
            </AudioRoot>
          </CopyContext.Provider>
        </Design>
      </QueryClientProvider>
    </ThemeRoot>
  )
}

/**
 * The design decisions: decisions.json (with the test hook's), and with the design admin on (D-111, D-112) this
 * browser's live overrides on top. Off in production, where DESIGN_ADMIN is statically false and the admin code drops.
 */
function Design({ children }: { children: ReactNode }) {
  if (DESIGN_ADMIN) return <AdminDesignRoot base={base}>{children}</AdminDesignRoot>
  return <DesignContext.Provider value={design}>{children}</DesignContext.Provider>
}
