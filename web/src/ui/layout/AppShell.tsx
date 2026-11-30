import { Suspense } from 'react'
import { Outlet } from 'react-router-dom'
import { useDesign } from '../../core/design/config'
import { resolveVariant } from '../variants'
import './layout.css'

/**
 * Page frame, the layout route of every page: the navigation chosen in nav.structure above the page. It stays mounted
 * across pages, so an open-or-not menu, the read state of «Останні» and the rotating slot's progress survive a move
 * between pages (ROTATING-NAV-BUTTON-PROMPT.md: transitions within a mounted navbar keep it).
 */
export default function AppShell() {
  const Nav = resolveVariant('nav.structure', useDesign())
  return (
    <div className="n-app">
      {Nav && <Nav />}
      <main className="n-main">
        {/* a page chunk on its way leaves the bar in place */}
        <Suspense fallback={null}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  )
}
