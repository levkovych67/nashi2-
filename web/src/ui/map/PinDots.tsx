import type { ExpressionSpecification } from 'maplibre-gl'
import { memo, useMemo } from 'react'
import { Layer, Source } from 'react-map-gl/maplibre'
import { DOT_RING_PX, dotRadiusExpression } from '../../core/map/dots'
import { pinTone } from '../../core/map/pinTone'
import { useOverlayColors } from './MapOverlays'

/** Where a dot is: a pin of /map/dots or a named one, with the facts of its colour (pinTone: D-156, D-169). */
type Located = { lon: number; lat: number; independenceBorn?: boolean; submitted?: boolean }

export const DOTS_LAYER_ID = 'nashi-pin-dots'

/**
 * map.aggregation = DOTS_PIN: every filtered pin as a dot of one MapLibre circle layer (WebGL, no DOM: 20 000 markers
 * would stop phones), drawn from /map/dots before the pins are named (D-147), at every zoom (D-107): where a pin has room it is an avatar on top that covers its dot, the
 * rest stay dots. The accent colour of the theme (pinTone: yellow for the artists added by people, D-169, light blue for the independence generation, D-156) with a 1 px ring of the surface colour, both read from the --n-*
 * tokens again on a theme switch; the radius grows gently with the zoom (core/map/dots, the same in the morph).
 */
export const PinDots = memo(function PinDots({ pins }: { pins: readonly Located[] }) {
  const colors = useOverlayColors()
  const data = useMemo<GeoJSON.FeatureCollection<GeoJSON.Point>>(
    () => ({
      type: 'FeatureCollection',
      features: pins.map((p) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
        properties: { tone: pinTone(p) },
      })),
    }),
    [pins],
  )
  const paint = useMemo(
    () => ({
      'circle-color': ['match', ['get', 'tone'], 'submitted', colors.submitted, 'independence', colors.independence, colors.dot] as ExpressionSpecification,
      'circle-radius': dotRadiusExpression(),
      'circle-stroke-color': ['match', ['get', 'tone'], 'submitted', colors.submittedRing, colors.dotRing] as ExpressionSpecification,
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
