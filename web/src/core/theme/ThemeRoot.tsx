import { createContext, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import { nextSwitchAt, themeAt, themeOverride, type Theme } from './schedule'

/** The longest delay browsers keep in setTimeout (2^31 − 1 ms); a longer one fires at once. */
export const MAX_TIMER_DELAY = 2_147_483_647

const ThemeContext = createContext<Theme>('light')

/** The current theme (`light` 10:00–18:00 local time, `dark` otherwise, or the `?theme=` override). */
export function useTheme(): Theme {
  return useContext(ThemeContext)
}

/**
 * Puts the theme on the document: `data-theme` on <html> (src/ui/theme/diia.css keys the --n-* tokens off it),
 * `color-scheme`, and <meta name="theme-color"> set to the theme's page colour, read back from --n-color-bg so the
 * colour lives in the stylesheet only (D-68).
 */
export function applyTheme(theme: Theme, doc: Document = document): void {
  const root = doc.documentElement
  root.dataset.theme = theme
  root.style.colorScheme = theme
  let meta = doc.head.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  if (!meta) {
    meta = doc.createElement('meta')
    meta.name = 'theme-color'
    doc.head.appendChild(meta)
  }
  const bg = getComputedStyle(root).getPropertyValue('--n-color-bg').trim()
  if (bg) meta.content = bg
}

/**
 * Switches the theme by the device clock (D-76, D-77): live at 10:00 and 18:00 with a timer to the next boundary,
 * and again whenever the tab becomes visible or the window gets focus (a sleeping device or a throttled background
 * tab can miss the timer). `?theme=light|dark` in the URL at load fixes the theme for the session, without storing it.
 * index.html sets the same theme before the first paint, so there is no flash.
 */
export function ThemeRoot({ children }: { children: ReactNode }) {
  const [override] = useState(() => themeOverride(window.location.search))
  const [theme, setTheme] = useState<Theme>(() => override ?? themeAt(new Date()))

  useLayoutEffect(() => applyTheme(theme), [theme])

  useEffect(() => {
    if (override) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const check = () => {
      clearTimeout(timer)
      const now = new Date()
      const current = themeAt(now)
      // The document first, then React: whatever re-renders for the new theme reads the new tokens.
      applyTheme(current)
      setTheme(current)
      timer = setTimeout(check, Math.min(nextSwitchAt(now).getTime() - now.getTime(), MAX_TIMER_DELAY))
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') check()
    }
    check()
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('focus', check)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('focus', check)
    }
  }, [override])

  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>
}
