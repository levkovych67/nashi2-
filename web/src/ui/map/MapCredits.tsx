import { useEffect, useState } from 'react'
import { ExternalLink } from '../musician/ExternalLink'

declare global {
  interface Window {
    /** e2e / mock runs only: keeps the credits on screen (visual baselines do not race their five seconds). */
    __nashiCreditsHeld?: boolean
  }
}

// Never read in a production build: the condition is false there and the lookup is dropped.
const TEST_HOOKS = import.meta.env.DEV || import.meta.env.VITE_API_MOCK === '1'

/** How long the credits stay when nobody touches the map (D-102). */
export const CREDITS_MS = 5000

const OSM_COPYRIGHT = 'https://www.openstreetmap.org/copyright'
const OPENMAPTILES = 'https://openmaptiles.org/'

type MapEvents = {
  on(type: string, listener: (e: { originalEvent?: Event }) => void): unknown
  off(type: string, listener: (e: { originalEvent?: Event }) => void): unknown
}

/**
 * The map credits in its corner (D-102), in place of MapLibre's control: «© OpenStreetMap · OpenMapTiles» with links,
 * for five seconds or until the first touch, press or move of the map, then they fade out completely. The ODbL credit
 * cannot go away for good: the OSMF attribution guidelines allow it to disappear as long as the licence can be found
 * from the page, which «Про проєкт» does («Основа карти» links the same pages). A camera move of the app's own (a deep
 * link flying to a pin) has no user event behind it and does not hide them.
 */
export function MapCredits({ map }: { map: MapEvents }) {
  const [hidden, setHidden] = useState(false)
  useEffect(() => {
    if (hidden || (TEST_HOOKS && window.__nashiCreditsHeld)) return
    const hide = () => setHidden(true)
    const onMove = (e: { originalEvent?: Event }) => {
      if (e.originalEvent) hide()
    }
    const timer = setTimeout(hide, CREDITS_MS)
    map.on('touchstart', hide)
    map.on('mousedown', hide)
    map.on('movestart', onMove)
    return () => {
      clearTimeout(timer)
      map.off('touchstart', hide)
      map.off('mousedown', hide)
      map.off('movestart', onMove)
    }
  }, [map, hidden])
  return (
    <p className="n-map-credits" data-testid="map-credits" data-hidden={hidden || undefined} aria-hidden={hidden || undefined}>
      © <ExternalLink href={OSM_COPYRIGHT}>OpenStreetMap</ExternalLink> · <ExternalLink href={OPENMAPTILES}>OpenMapTiles</ExternalLink>
    </p>
  )
}
