import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { StyleSpecification } from 'maplibre-gl'
import { describe, expect, it, vi } from 'vitest'
import designStyle from '../../design/map-style.json'
import { OVERLAY_LAYER_IDS } from '../../ui/map/baseStyle'
import type { Theme } from '../theme/schedule'
import { blankStyle } from './mapStyle'
import { applyMapPaint, mapPaint, withMapPaint } from './mapTheme'

const style = designStyle as StyleSpecification
const THEMES: Theme[] = ['light', 'dark']
const shape = (theme: Theme) =>
  Object.entries(mapPaint(theme))
    .map(([layer, props]) => `${layer}: ${Object.keys(props).sort().join(', ')}`)
    .sort()

// a token of a theme in src/ui/theme/diia.css (read from disk: vitest stubs css imports)
const diia = readFileSync(resolve(process.cwd(), 'src/ui/theme/diia.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
function token(theme: Theme, name: string): string {
  for (const [, selectors, body] of diia.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!selectors.split(',').some((s) => s.trim() === `:root[data-theme="${theme}"]`)) continue
    const value = new RegExp(`--n-${name}\\s*:\\s*([^;]+);`).exec(body)?.[1]
    if (value) return value.trim()
  }
  throw new Error(`${theme}: --n-${name} missing`)
}

describe('mapPaint', () => {
  it('both themes recolour the same layers and properties', () => {
    expect(shape('light')).toEqual(shape('dark'))
    expect(Object.keys(mapPaint('light')).length).toBeGreaterThan(0)
  })

  it('names layers of map-style.json and paint properties those layers have', () => {
    for (const [id, props] of Object.entries(mapPaint('light'))) {
      const layer = style.layers.find((l) => l.id === id)
      expect(layer, id).toBeDefined()
      for (const prop of Object.keys(props)) expect(Object.keys(layer?.paint ?? {}), `${id} ${prop}`).toContain(prop)
    }
  })

  it('every layer of map-style.json is themed, here or by MapOverlays', () => {
    const themed = [...Object.keys(mapPaint('light')), ...OVERLAY_LAYER_IDS]
    expect(style.layers.map((l) => l.id).filter((id) => !themed.includes(id))).toEqual([])
  })

  it.each(THEMES)('%s: land, water, roads and labels match the --n-color-map-* tokens', (theme) => {
    const p = mapPaint(theme)
    expect(p.territory['fill-color']).toBe(token(theme, 'color-map-land'))
    expect(p.water['fill-color']).toBe(token(theme, 'color-map-water'))
    expect(p.rivers['line-color']).toBe(token(theme, 'color-map-water'))
    expect(p.roads['line-color']).toBe(token(theme, 'color-map-road'))
    expect(p['place-names']['text-color']).toBe(token(theme, 'color-map-label'))
    expect(p['place-names']['text-halo-color']).toBe(token(theme, 'color-map-label-halo'))
  })

  it('the plan colours: background, land and water', () => {
    expect(mapPaint('light').background['background-color']).toBe('#e7eef3')
    expect(mapPaint('dark').background['background-color']).toBe('#0e1116')
    expect([mapPaint('light').territory['fill-color'], mapPaint('dark').territory['fill-color']]).toEqual(['#ffffff', '#1a1f26'])
    expect([mapPaint('light').water['fill-color'], mapPaint('dark').water['fill-color']]).toEqual(['#c7dceb', '#0b1a26'])
  })
})

describe('withMapPaint', () => {
  it('merges the paint into the layers the style has and leaves the rest and the input alone', () => {
    const before = JSON.stringify(style)
    const dark = withMapPaint(style, 'dark')
    const roads = dark.layers.find((l) => l.id === 'roads')
    expect(roads?.paint).toMatchObject({ 'line-color': '#2c3440' })
    // other paint properties (the zoom-dependent width) are kept
    expect(Object.keys(roads?.paint ?? {})).toContain('line-width')
    expect(dark.layers.find((l) => l.id === 'region-line')).toEqual(style.layers.find((l) => l.id === 'region-line'))
    expect(JSON.stringify(style)).toBe(before)
  })

  it('the offline blank style gets the background of the theme', () => {
    expect(withMapPaint(blankStyle(), 'light').layers).toEqual([
      { id: 'background', type: 'background', paint: { 'background-color': '#e7eef3' } },
    ])
  })
})

describe('applyMapPaint', () => {
  it('sets every property of the layers the map has and skips the missing ones', () => {
    const layers = new Set(['background', 'water'])
    const map = { getLayer: vi.fn((id: string) => (layers.has(id) ? { id } : undefined)), setPaintProperty: vi.fn() }
    applyMapPaint(map, 'dark')
    expect(map.setPaintProperty.mock.calls).toEqual([
      ['background', 'background-color', '#0e1116'],
      ['water', 'fill-color', '#0b1a26'],
    ])
  })
})
