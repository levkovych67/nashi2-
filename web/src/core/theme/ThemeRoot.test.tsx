import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_TIMER_DELAY, ThemeRoot, useTheme } from './ThemeRoot'

function Probe() {
  return <p data-testid="theme">{useTheme()}</p>
}

const local = (h: number, m = 0, s = 0, day = 30) => new Date(2026, 10, day, h, m, s)
const root = document.documentElement
const meta = () => document.head.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
const shown = () => screen.getByTestId('theme').textContent

let style: HTMLStyleElement

beforeEach(() => {
  vi.useFakeTimers()
  // stands in for src/ui/theme/diia.css: the meta colour is read back from --n-color-bg
  style = document.createElement('style')
  style.textContent =
    ':root[data-theme="light"]{--n-color-bg:#f4f6f8} :root[data-theme="dark"]{--n-color-bg:#0b0d10}'
  document.head.appendChild(style)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  style.remove()
  meta()?.remove()
  delete root.dataset.theme
  root.style.colorScheme = ''
  window.history.replaceState(null, '', '/')
})

describe('ThemeRoot', () => {
  it('puts the theme of the moment on <html>, color-scheme and a theme-color meta it creates', () => {
    vi.setSystemTime(local(12))
    expect(meta()).toBeNull()
    render(<ThemeRoot><Probe /></ThemeRoot>)
    expect(shown()).toBe('light')
    expect(root.dataset.theme).toBe('light')
    expect(root.style.colorScheme).toBe('light')
    expect(meta()?.content).toBe('#f4f6f8')
  })

  it('switches live at 18:00 and back at 10:00', () => {
    vi.setSystemTime(local(17, 59, 59))
    render(<ThemeRoot><Probe /></ThemeRoot>)
    expect(shown()).toBe('light')

    act(() => vi.advanceTimersByTime(999))
    expect(shown()).toBe('light')
    act(() => vi.advanceTimersByTime(1))
    expect(shown()).toBe('dark')
    expect(root.dataset.theme).toBe('dark')
    expect(root.style.colorScheme).toBe('dark')
    expect(meta()?.content).toBe('#0b0d10')

    // the next timer runs to 10:00 the next morning
    act(() => vi.advanceTimersByTime(16 * 3600_000 - 1))
    expect(shown()).toBe('dark')
    act(() => vi.advanceTimersByTime(1))
    expect(shown()).toBe('light')
  })

  it('keeps a single pending timer and clears it on unmount', () => {
    vi.setSystemTime(local(9))
    const { unmount } = render(<ThemeRoot><Probe /></ThemeRoot>)
    expect(vi.getTimerCount()).toBe(1)
    act(() => vi.advanceTimersByTime(3600_000))
    expect(vi.getTimerCount()).toBe(1)
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('clamps the delay to the longest browser timer', () => {
    vi.setSystemTime(local(9))
    const spy = vi.spyOn(globalThis, 'setTimeout')
    render(<ThemeRoot><Probe /></ThemeRoot>)
    const delays = spy.mock.calls.map(([, ms]) => ms ?? 0)
    expect(delays).toContain(3600_000)
    expect(Math.max(...delays)).toBeLessThanOrEqual(MAX_TIMER_DELAY)
    spy.mockRestore()
  })

  it('re-checks when the tab becomes visible and when the window gets focus', () => {
    vi.setSystemTime(local(12))
    render(<ThemeRoot><Probe /></ThemeRoot>)
    expect(shown()).toBe('light')

    // the device slept through 18:00: the clock moved on, the timer did not fire
    vi.setSystemTime(local(19))
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(shown()).toBe('dark')

    vi.setSystemTime(local(10, 30, 0, 31))
    act(() => {
      window.dispatchEvent(new Event('focus'))
    })
    expect(shown()).toBe('light')
    expect(vi.getTimerCount()).toBe(1)
  })

  it('does not re-check while the tab is hidden', () => {
    vi.setSystemTime(local(12))
    render(<ThemeRoot><Probe /></ThemeRoot>)
    vi.setSystemTime(local(19))
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(shown()).toBe('light')
    visibility.mockRestore()
  })

  it('?theme= fixes the theme without a timer and without storing it', () => {
    window.history.replaceState(null, '', '/about?theme=dark')
    vi.setSystemTime(local(12))
    const { unmount } = render(<ThemeRoot><Probe /></ThemeRoot>)
    expect(shown()).toBe('dark')
    expect(root.dataset.theme).toBe('dark')
    expect(vi.getTimerCount()).toBe(0)
    act(() => {
      window.dispatchEvent(new Event('focus'))
    })
    expect(shown()).toBe('dark')
    expect(window.localStorage.length).toBe(0)
    unmount()

    window.history.replaceState(null, '', '/about')
    render(<ThemeRoot><Probe /></ThemeRoot>)
    expect(shown()).toBe('light')
  })

  it('an unknown ?theme= value is ignored', () => {
    window.history.replaceState(null, '', '/?theme=sepia')
    vi.setSystemTime(local(20))
    render(<ThemeRoot><Probe /></ThemeRoot>)
    expect(shown()).toBe('dark')
    expect(vi.getTimerCount()).toBe(1)
  })
})
