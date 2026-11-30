import { memo, useMemo } from 'react'
import { Layer, Source } from 'react-map-gl/maplibre'
import type { components } from '../../api/types.gen'
import { DOT_RING_PX, dotRadiusExpression } from '../../core/map/dots'
import { useOverlayColors } from './MapOverlays'

type MapPin = components['schemas']['MapPin']

export const DOTS_LAYER_ID = 'nashi-pin-dots'

/**
 * map.aggregation = DOTS_PIN: every filtered pin as a dot of one MapLibre circle layer (WebGL, no DOM: 1 800 markers
 * would slow phones down), at every zoom (D-107): where a pin has room it is an avatar on top that covers its dot, the
 * rest stay dots. The accent colour of the theme with a 1 px ring of the surface colour, both read from the --n-*
 * tokens again on a theme switch; the radius grows gently with the zoom (core/map/dots, the same in the morph).
 */
export const PinDots = memo(function PinDots({ pins }: { pins: MapPin[] }) {
  const colors = useOverlayColors()
  const data = useMemo<GeoJSON.FeatureCollection<GeoJSON.Point>>(
    () => ({
      type: 'FeatureCollection',
      features: pins.map((p) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lon, p.lat] }, properties: {} })),
    }),
    [pins],
  )
  const paint = useMemo(
    () => ({
      'circle-color': colors.dot,
      'circle-radius': dotRadiusExpression(),
      'circle-stroke-color': colors.dotRing,
      'circle-stroke-width': DOT_RING_PX,
    }),
    [colors],
  )
  return (
    <Source id="nashi-pins" type="geojson" data={data}>
      <Layer id={DOTS_LAYER_ID} type="circle" paint={paint} />
    </Source>
  )
})
