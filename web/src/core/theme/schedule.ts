// Theme by the time of day (D-76, D-77): device local time, light from 10:00:00 up to 18:00:00, dark otherwise.
// index.html repeats this rule in its pre-paint script; prepaint.test.ts keeps the two in step.

export type Theme = 'light' | 'dark'

export const LIGHT_FROM_HOUR = 10
export const DARK_FROM_HOUR = 18

/** The theme for a moment, by the device's local clock. */
export function themeAt(date: Date): Theme {
  const hour = date.getHours()
  return hour >= LIGHT_FROM_HOUR && hour < DARK_FROM_HOUR ? 'light' : 'dark'
}

/**
 * The next 10:00 or 18:00 local boundary strictly after `date`. Built from the local date parts, not by adding
 * milliseconds, so a day of 23 or 25 hours (a DST change) still lands on the wall-clock hour.
 */
export function nextSwitchAt(date: Date): Date {
  const at = (dayOffset: number, hour: number) =>
    new Date(date.getFullYear(), date.getMonth(), date.getDate() + dayOffset, hour, 0, 0, 0)
  const light = at(0, LIGHT_FROM_HOUR)
  if (date < light) return light
  const dark = at(0, DARK_FROM_HOUR)
  if (date < dark) return dark
  return at(1, LIGHT_FROM_HOUR)
}

/** `?theme=light|dark` forces a theme for a check by hand. It is read from the URL only, never stored. */
export function themeOverride(search: string): Theme | null {
  const value = new URLSearchParams(search).get('theme')
  return value === 'light' || value === 'dark' ? value : null
}
