/**
 * The design admin (D-111): the /design-admin page and the live overrides of the design decisions. On in the dev
 * server and in a build with VITE_DESIGN_ADMIN=1 (a demo on a test server); statically false in the production build,
 * where the route, the page chunk and the override code are dropped (scripts/check-bundle.mjs makes sure).
 */
export const DESIGN_ADMIN = import.meta.env.DEV || import.meta.env.VITE_DESIGN_ADMIN === '1'
