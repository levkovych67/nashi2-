import { memo, useMemo } from 'react'
import { Layer, Source, useMap } from 'react-map-gl/maplibre'
import { useGeo } from '../../core/map/geo'
import { useTheme } from '../../core/theme/ThemeRoot'
import { fillOpacityExpression } from './fill'

const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()

/**
 * The overlay colours from the --n-* tokens, read again whenever the theme changes. ThemeRoot updates data-theme on
 * <html> before it re-renders, so the read here already sees the new theme's values.
 */
export function useOverlayColors() {
  const theme = useTheme()
  return useMemo(
    () => ({
      theme,
      fill: token('--n-color-map-region-fill-active'),
      line: token('--n-color-map-region-line'),
      border: token('--n-color-map-ua-border'),
      // the dots of DOTS_PIN (PinDots): the accent with a ring of the surface colour
      dot: token('--n-color-accent'),
      dotRing: token('--n-color-surface'),
      // the artists born in independent Ukraine (D-156): a light-blue dot
      independence: token('--n-color-pin-independence') || '#12a8e0',
      // added by people (D-169): a yellow dot with a dark edge
      submitted: token('--n-color-pin-submitted') || '#ffc107',
      submittedRing: token('--n-color-pin-submitted-ring') || '#6b4e00',
    }),
    [theme],
  )
}

/**
 * Our GeoJSON on top of the basemap: region fill, region lines and the outline of Ukraine (with Crimea). `beforeId`
 * keeps them under a layer of ours (the dots) when that one is already on the map; one added later lands on top anyway.
 */
export const MapOverlays = memo(function MapOverlays({ fillOpacity, beforeId }: { fillOpacity: Record<string, number>; beforeId?: string }) {
  const geo = useGeo()
  const colors = useOverlayColors()
  const map = useMap().current
  const before = beforeId && map?.getMap().getLayer(beforeId) ? beforeId : undefined
  const fillPaint = useMemo(
    () => ({ 'fill-color': colors.fill, 'fill-opacity': fillOpacityExpression(fillOpacity) }),
    [colors, fillOpacity],
  )
  const linePaint = useMemo(() => ({ 'line-color': colors.line, 'line-width': 1 }), [colors])
  const borderPaint = useMemo(() => ({ 'line-color': colors.border, 'line-width': 1.8 }), [colors])
  if (!geo) return null
  return (
    <>
      <Source id="nashi-regions" type="geojson" data={geo.regions}>
        <Layer id="nashi-region-fill" type="fill" paint={fillPaint} beforeId={before} />
        <Layer id="nashi-region-line" type="line" paint={linePaint} beforeId={before} />
      </Source>
      <Source id="nashi-outline" type="geojson" data={geo.outline}>
        <Layer id="nashi-ua-border" type="line" paint={borderPaint} beforeId={before} />
      </Source>
    </>
  )
})
