import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ThemeRoot } from '../../core/theme/ThemeRoot'
import { useOverlayColors } from './MapOverlays'

let style: HTMLStyleElement

beforeEach(() => {
  vi.useFakeTimers()
  // stands in for src/ui/theme/diia.css
  style = document.createElement('style')
  style.textContent = `
    :root[data-theme="light"] { --n-color-map-region-fill-active: #4b8bfa; --n-color-map-region-line: #9aa8b4; --n-color-map-ua-border: #000000 }
    :root[data-theme="dark"] { --n-color-map-region-fill-active: #4b8bfa; --n-color-map-region-line: #4a5562; --n-color-map-ua-border: #ffffff }`
  document.head.appendChild(style)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  style.remove()
  delete document.documentElement.dataset.theme
})

describe('useOverlayColors', () => {
  it('reads the overlay tokens again when the theme switches', () => {
    vi.setSystemTime(new Date(2026, 10, 30, 17, 59, 59))
    document.documentElement.dataset.theme = 'light' // what the pre-paint script of index.html does
    const { result } = renderHook(useOverlayColors, { wrapper: ThemeRoot })
    expect(result.current).toEqual({ theme: 'light', fill: '#4b8bfa', line: '#9aa8b4', border: '#000000' })

    act(() => vi.advanceTimersByTime(1000))
    expect(result.current).toEqual({ theme: 'dark', fill: '#4b8bfa', line: '#4a5562', border: '#ffffff' })
  })
})
