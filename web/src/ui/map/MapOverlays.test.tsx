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
    :root[data-theme="light"] { --n-color-map-region-fill-active: #4b8bfa; --n-color-map-region-line: #9aa8b4; --n-color-map-ua-border: #000000; --n-color-accent: #000000; --n-color-surface: #ffffff; --n-color-pin-independence: #12a8e0; --n-color-pin-submitted: #ffc107; --n-color-pin-submitted-ring: #6b4e00 }
    :root[data-theme="dark"] { --n-color-map-region-fill-active: #4b8bfa; --n-color-map-region-line: #4a5562; --n-color-map-ua-border: #ffffff; --n-color-accent: #ffffff; --n-color-surface: #16191e; --n-color-pin-independence: #87d7ff; --n-color-pin-submitted: #ffd54a; --n-color-pin-submitted-ring: #3d2e00 }`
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
    expect(result.current).toEqual({ theme: 'light', fill: '#4b8bfa', line: '#9aa8b4', border: '#000000', dot: '#000000', dotRing: '#ffffff', independence: '#12a8e0', submitted: '#ffc107', submittedRing: '#6b4e00' })

    act(() => vi.advanceTimersByTime(1000))
    expect(result.current).toEqual({ theme: 'dark', fill: '#4b8bfa', line: '#4a5562', border: '#ffffff', dot: '#ffffff', dotRing: '#16191e', independence: '#87d7ff', submitted: '#ffd54a', submittedRing: '#3d2e00' })
  })
})
