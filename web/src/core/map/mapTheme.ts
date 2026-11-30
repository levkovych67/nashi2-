import type { LayerSpecification, StyleSpecification } from 'maplibre-gl'
import type { Theme } from '../theme/schedule'

export type PaintValue = string | number
/** layer id → paint property → value */
export type MapPaint = Record<string, Record<string, PaintValue>>

// Basemap layers of src/design/map-style.json in the Diia themes (plan «Візуальний контракт», D-87). MapLibre needs
// literal colours, so they live here; land, water, roads and labels repeat the --n-color-map-* tokens of
// src/ui/theme/diia.css (mapTheme.test.ts checks they agree). The region fill, region lines and the outline of
// Ukraine are drawn by MapOverlays from the tokens themselves.
const PAINT: Record<Theme, MapPaint> = {
  light: {
    background: { 'background-color': '#e7eef3' },
    territory: { 'fill-color': '#ffffff' },
    parks: { 'fill-color': '#dcebdf', 'fill-opacity': 0.6 },
    water: { 'fill-color': '#c7dceb' },
    rivers: { 'line-color': '#c7dceb' },
    roads: { 'line-color': '#d3dce3' },
    'place-names': { 'text-color': '#3d4752', 'text-halo-color': '#ffffff', 'text-halo-width': 1.4 },
  },
  dark: {
    background: { 'background-color': '#0e1116' },
    territory: { 'fill-color': '#1a1f26' },
    parks: { 'fill-color': '#1c2a26', 'fill-opacity': 0.6 },
    water: { 'fill-color': '#0b1a26' },
    rivers: { 'line-color': '#0b1a26' },
    roads: { 'line-color': '#2c3440' },
    'place-names': { 'text-color': '#c2c8d0', 'text-halo-color': '#1a1f26', 'text-halo-width': 1.4 },
  },
}

/** Paint of the basemap layers for a theme. */
export function mapPaint(theme: Theme): MapPaint {
  return PAINT[theme]
}

/** Pure: the style with the theme's paint merged into the layers it has (the map opens in the right colours). */
export function withMapPaint(style: StyleSpecification, theme: Theme): StyleSpecification {
  const paint = mapPaint(theme)
  return {
    ...style,
    layers: style.layers.map((layer) =>
      paint[layer.id] ? ({ ...layer, paint: { ...layer.paint, ...paint[layer.id] } } as LayerSpecification) : layer,
    ),
  }
}

/** The part of a MapLibre map that recolouring needs. */
export interface PaintableMap {
  getLayer(id: string): unknown
  setPaintProperty(layerId: string, name: string, value: PaintValue): unknown
}

/**
 * Recolours a loaded map in place for a theme with setPaintProperty: no style reload, so sources, our overlay layers
 * and the camera stay. Layers the style does not have (the offline blank style of tests and e2e) are skipped.
 */
export function applyMapPaint(map: PaintableMap, theme: Theme): void {
  for (const [layer, props] of Object.entries(mapPaint(theme))) {
    if (!map.getLayer(layer)) continue
    for (const [name, value] of Object.entries(props)) map.setPaintProperty(layer, name, value)
  }
}
