import { memo, useMemo } from 'react'
import { Layer, Source } from 'react-map-gl/maplibre'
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
    }),
    [theme],
  )
}

/** Our GeoJSON on top of the basemap: region fill, region lines and the outline of Ukraine (with Crimea). */
export const MapOverlays = memo(function MapOverlays({ fillOpacity }: { fillOpacity: Record<string, number> }) {
  const geo = useGeo()
  const colors = useOverlayColors()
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
        <Layer id="nashi-region-fill" type="fill" paint={fillPaint} />
        <Layer id="nashi-region-line" type="line" paint={linePaint} />
      </Source>
      <Source id="nashi-outline" type="geojson" data={geo.outline}>
        <Layer id="nashi-ua-border" type="line" paint={borderPaint} />
      </Source>
    </>
  )
})
