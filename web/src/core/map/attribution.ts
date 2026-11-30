/**
 * The map credits (OpenStreetMap, OpenMapTiles) are MapLibre's compact attribution control: unfolded when they first
 * show, folded to a round (i) after the first drag (MapLibre) or after five seconds (here). The OSMF attribution
 * guidelines allow both, as long as the (i) in the corner brings the credits back.
 */
export const ATTRIBUTION_COLLAPSE_MS = 5000

const SHOWN = '.maplibregl-ctrl-attrib.maplibregl-compact.maplibregl-compact-show'

/**
 * Folds the compact attribution inside the map's `container` to its (i) `delayMs` after it first shows (the control
 * appears with the style, and the map's load waits for the tiles, often seconds later). Returns a cancel.
 */
export function collapseAttributionLater(container: HTMLElement, delayMs = ATTRIBUTION_COLLAPSE_MS): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  const start = (): boolean => {
    if (timer !== undefined || !container.querySelector(SHOWN)) return false
    observer.disconnect()
    // the same step as MapLibre's own fold on drag: the (i) toggles it back
    timer = setTimeout(() => container.querySelector(SHOWN)?.classList.remove('maplibregl-compact-show'), delayMs)
    return true
  }
  const observer = new MutationObserver(() => void start())
  if (!start()) observer.observe(container, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] })
  return () => {
    observer.disconnect()
    clearTimeout(timer)
  }
}
