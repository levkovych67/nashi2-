/** The part of a react-router `Router` the handover reads. */
interface RouterLike {
  state: { location: { pathname: string } }
  subscribe(fn: (state: { location: { pathname: string } }) => void): () => void
}

const withoutTrailingSlash = (pathname: string) => (pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname)

/**
 * nginx puts the page's head tags into index.html, each marked `data-seo`. They describe the page that was requested, so
 * they go at the first move to another route, after which the pages' own head tags take over. A change of the query, of
 * the key (MapPage's replace-navigations) or of a trailing slash is not a move. Returns the unsubscribe function.
 */
export function installSeoHandover(router: RouterLike, doc: Document = document): () => void {
  const initial = withoutTrailingSlash(router.state.location.pathname)
  const unsubscribe = router.subscribe((state) => {
    if (withoutTrailingSlash(state.location.pathname) === initial) return
    doc.querySelectorAll('head [data-seo]').forEach((el) => el.remove())
    unsubscribe()
  })
  return unsubscribe
}
