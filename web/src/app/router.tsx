import { lazy } from 'react'
import { createBrowserRouter, Navigate } from 'react-router-dom'
import { DESIGN_ADMIN } from '../core/design/admin'
import { RouteError } from '../ui/layout/RouteError'

// The frame (top bar) is a layout route: it stays mounted while the pages below it change.
const AppShell = lazy(() => import('../ui/layout/AppShell'))
const MapPage = lazy(() => import('../pages/MapPage'))
const MusicianPage = lazy(() => import('../pages/MusicianPage'))
const SuggestPage = lazy(() => import('../pages/SuggestPage'))
const AboutPage = lazy(() => import('../pages/AboutPage'))
const NotFoundPage = lazy(() => import('../pages/NotFoundPage'))
// D-110, D-111: only where the design admin is on; in production the condition is false and the chunk is not built
const DesignAdminPage = DESIGN_ADMIN ? lazy(() => import('../pages/DesignAdminPage')) : null
const ADMIN_ALIAS = '/design-адмінка'

/** /design-admin, out of the navigation; /design-адмінка (as typed or percent-encoded) redirects there. */
const designAdminRoutes = DesignAdminPage
  ? [
      { path: '/design-admin', element: <DesignAdminPage /> },
      ...[ADMIN_ALIAS, encodeURI(ADMIN_ALIAS)].map((path) => ({ path, element: <Navigate to="/design-admin" replace /> })),
    ]
  : []

export const routes = [
  // /suggest is the suggestion window over the map (D-122): a child of the map, so the map stays mounted under it
  { path: '/', element: <MapPage />, children: [{ path: 'suggest', element: <SuggestPage /> }] },
  { path: '/m/:slug', element: <MusicianPage /> },
  { path: '/about', element: <AboutPage /> },
  ...designAdminRoutes,
  { path: '*', element: <NotFoundPage /> },
]

// A pathless parent gives every route the frame and the Ukrainian error element (render errors, a chunk gone after a
// deploy).
export const appRoutes = [{ errorElement: <RouteError />, element: <AppShell />, children: routes }]

export const createRouter = () => createBrowserRouter(appRoutes)
