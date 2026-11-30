import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// read from disk: vitest stubs css imports (even ?raw) to an empty string
const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const diia = read('src/ui/theme/diia.css')
const generated = read('src/design/tokens.css')

type Theme = 'light' | 'dark'
const THEMES: Theme[] = ['light', 'dark']

/** The --n-* declarations that apply to `:root[data-theme="<theme>"]` (shared blocks included). */
function tokensOf(theme: Theme): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [, selectors, body] of diia.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!selectors.split(',').some((s) => s.trim() === `:root[data-theme="${theme}"]`)) continue
    for (const [, name, value] of body.matchAll(/--n-([\w-]+)\s*:\s*([^;]+);/g)) out[name] = value.trim().replace(/\s+/g, ' ')
  }
  return out
}

const tokens = { light: tokensOf('light'), dark: tokensOf('dark') }

function luminance(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex)
  if (!m) throw new Error(`unsupported colour ${hex}`)
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(m[1].slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

// WCAG 1.4.3: text >= 4.5:1
const TEXT: [fg: string, bg: string][] = [
  ['color-text', 'color-bg'],
  ['color-text', 'color-surface'],
  ['color-text', 'color-surface-raised'],
  ['color-text-muted', 'color-bg'],
  ['color-text-muted', 'color-surface'],
  ['color-text-muted', 'color-surface-raised'],
  ['color-text-inverse', 'color-text'],
  ['color-on-accent', 'color-accent'],
  ['color-on-accent', 'color-accent-hover'],
  ['color-on-like', 'color-like'],
  ['color-link', 'color-bg'],
  ['color-link', 'color-surface'],
  ['color-link', 'color-surface-raised'],
  ['color-danger', 'color-bg'],
  ['color-danger', 'color-surface'],
  ['color-success', 'color-surface'],
  ['color-success', 'color-surface-raised'],
  ['color-cluster-text', 'color-cluster-bg'],
  ['color-pin-fallback-text', 'color-pin-fallback-bg'],
  ['color-map-label', 'color-map-label-halo'],
  ['color-map-label', 'color-map-land'],
  // D-120: the map's own buttons, at rest, hovered and pressed
  ['color-map-control-ink', 'color-map-control'],
  ['color-map-control-ink', 'color-map-control-hover'],
  ['color-map-control-ink', 'color-map-control-pressed'],
]

// WCAG 1.4.11: focus rings, control outlines and fills, and map marks against what they sit on >= 3:1.
// --n-color-border and the region lines are decorative dividers (the plan's #DFE5EA cannot reach 3:1 on white); form
// fields and secondary buttons are outlined with --n-color-field-border, which can.
const UI: [fg: string, bg: string][] = [
  ['color-field-border', 'color-bg'],
  ['color-field-border', 'color-surface'],
  ['color-field-border', 'color-surface-raised'],
  ['color-focus', 'color-bg'],
  ['color-focus', 'color-surface'],
  ['color-focus', 'color-surface-raised'],
  ['color-accent', 'color-bg'],
  ['color-accent', 'color-surface'],
  ['color-like', 'color-surface'],
  ['color-danger', 'color-surface-raised'],
  ['color-map-ua-border', 'color-map-land'],
  ['color-cluster-bg', 'color-map-land'],
  ['color-pin-ring-audio', 'color-map-land'],
  ['color-pin-ring-playing', 'color-map-land'],
  ['color-pin-fallback-bg', 'color-map-land'],
  // D-120: a disabled map button (▶ before the pins) still reads; its focus ring sits on the map around it
  ['color-map-control-ink-disabled', 'color-map-control'],
  ['color-focus', 'color-map-land'],
]

describe.each(THEMES)('diia.css, %s theme', (theme) => {
  const t = tokens[theme]

  it.each(TEXT)('text: %s on %s >= 4.5:1', (fg, bg) => {
    expect(contrast(t[fg], t[bg])).toBeGreaterThanOrEqual(4.5)
  })

  it.each(UI)('ui: %s on %s >= 3:1', (fg, bg) => {
    expect(contrast(t[fg], t[bg])).toBeGreaterThanOrEqual(3)
  })

  it('overrides every colour token of the generated tokens.css (no night-map colour leaks through)', () => {
    const names = [...generated.matchAll(/--n-(color-[\w-]+)\s*:/g)].map((m) => m[1])
    expect(names.length).toBeGreaterThan(20)
    expect(names.filter((n) => !(n in t))).toEqual([])
  })

  it('e-Ukraine type with Source Sans 3 as the fallback, Diia radii', () => {
    expect(t['font-family-display']).toMatch(/^"e-UkraineHead", "e-Ukraine", "Source Sans 3", sans-serif$/)
    expect(t['font-family-body']).toMatch(/^"e-Ukraine", "Source Sans 3", sans-serif$/)
    expect([t['font-weight-regular'], t['font-weight-medium'], t['font-weight-bold']]).toEqual(['400', '500', '500'])
    expect(t['font-weight-light']).toBe('300')
    expect(t['letter-spacing-tight']).toBe('-0.02em')
    expect([t['radius-sm'], t['radius-field'], t['radius-md'], t['radius-lg'], t['radius-pill']]).toEqual(['8px', '12px', '16px', '24px', '100px'])
  })

  it('headings use the preloaded e-UkraineHead Regular face', () => {
    expect(t['font-weight-heading']).toBe('400')
    expect(diia).toMatch(/font-family: "e-UkraineHead";\s*src: url\("\.\/fonts\/e-UkraineHead-Regular\.woff2"\) format\("woff2"\);\s*font-weight: 300 400;/)
  })

  it('the raised surface (hover fills, placeholders) differs from the card colour', () => {
    expect(t['color-surface-raised']).not.toBe(t['color-surface'])
  })

  it('the page gradient is the Diia one over the page colour', () => {
    expect(t['page-gradient']).toContain('linear-gradient(125deg, #c3aab2 0%, #99eecc 36%, #80c0c8 64%, #4b8bfa 100%)')
    expect(t['page-gradient']).toMatch(/color-mix\(in srgb, var\(--n-color-bg\) \d+%, transparent\)/)
  })
})

describe('diia.css', () => {
  it('both themes define the same tokens', () => {
    expect(Object.keys(tokens.light).sort()).toEqual(Object.keys(tokens.dark).sort())
  })

  // docs/plans/2026-11-30-01-diia-redesign-plan.md, «Візуальний контракт»
  it.each([
    ['color-bg', '#f4f6f8', '#0b0d10'],
    ['color-surface', '#ffffff', '#16191e'],
    ['color-surface-raised', '#f1f4f7', '#1f2329'],
    ['color-text', '#000000', '#ffffff'],
    ['color-text-muted', '#606060', '#a5abb3'],
    ['color-border', '#dfe5ea', '#2c3138'],
    ['color-field-border', '#7b8794', '#6b7480'],
    ['color-accent', '#000000', '#ffffff'],
    ['color-accent-hover', '#333333', '#e0e0e0'],
    ['color-on-accent', '#ffffff', '#000000'],
    ['color-focus', '#0073e6', '#5aa2ff'],
    ['color-link', '#004bc1', '#8ab8ff'],
    ['color-like', '#e5484d', '#ff6b75'],
    ['color-map-land', '#ffffff', '#1a1f26'],
    ['color-map-water', '#c7dceb', '#0b1a26'],
    ['color-map-region-line', '#9aa8b4', '#4a5562'],
    ['color-map-ua-border', '#000000', '#ffffff'],
    ['color-map-region-fill-active', '#4b8bfa', '#4b8bfa'],
    ['color-cluster-bg', '#000000', '#ffffff'],
    ['color-cluster-text', '#ffffff', '#000000'],
    ['color-cluster-ring', '#ffffff', '#000000'],
  ])('%s: %s light, %s dark', (name, light, dark) => {
    expect([tokens.light[name], tokens.dark[name]]).toEqual([light, dark])
  })

  it('sets color-scheme per theme', () => {
    expect(diia).toMatch(/:root\[data-theme="light"\]\s*\{\s*color-scheme:\s*light;/)
    expect(diia).toMatch(/:root\[data-theme="dark"\]\s*\{\s*color-scheme:\s*dark;/)
  })

  it('every @font-face swaps and points at a file that exists', () => {
    const faces = [...diia.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => m[1])
    expect(faces).toHaveLength(5)
    for (const face of faces) {
      expect(face).toMatch(/font-display:\s*swap;/)
      const url = /url\("\.\/([^"]+)"\)/.exec(face)?.[1]
      expect(url && existsSync(resolve(process.cwd(), 'src/ui/theme', url)), url).toBe(true)
    }
  })

  it('index.html preloads the regular faces of body and headings, which diia.css declares', () => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8')
    for (const file of ['e-Ukraine-Regular.woff2', 'e-UkraineHead-Regular.woff2']) {
      expect(html).toMatch(new RegExp(`<link rel="preload" href="/src/ui/theme/fonts/${file}" as="font" type="font/woff2" crossorigin />`))
      expect(diia).toContain(`url("./fonts/${file}")`)
    }
  })
})

describe('cards and notices', () => {
  // The owner rejected the 2px top line in the text colour (black in the light theme, white in the dark one) on the
  // cards and notices: a surface is outlined by its edge and its shadow only. A red line on an error notice stays.
  it('draw no top line in the text colour', () => {
    const dir = resolve(process.cwd(), 'src')
    const files = (readdirSync(dir, { recursive: true }) as string[]).filter((f) => f.endsWith('.css') && !f.startsWith('design'))
    const offenders = files.filter((f) => /linear-gradient\(\s*var\(--n-color-text\)|--status-line\s*:\s*var\(--n-color-text\)/.test(read(`src/${f}`)))
    expect(offenders).toEqual([])
  })
})
