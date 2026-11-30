import { describe, expect, it } from 'vitest'
import { nextSwitchAt, themeAt, themeOverride } from './schedule'

// Local wall-clock time (the rule follows the device's own clock)
const at = (h: number, m = 0, s = 0, day = 30, month = 10) => new Date(2026, month, day, h, m, s)

describe('themeAt', () => {
  it.each([
    [at(9, 59, 59), 'dark'],
    [at(10, 0, 0), 'light'],
    [at(12, 0, 0), 'light'],
    [at(17, 59, 59), 'light'],
    [at(18, 0, 0), 'dark'],
    [at(0, 0, 0), 'dark'],
    [at(23, 59, 59), 'dark'],
  ])('%s → %s', (date, theme) => {
    expect(themeAt(date)).toBe(theme)
  })

  it('counts the last millisecond before a boundary as the old theme', () => {
    expect(themeAt(new Date(2026, 10, 30, 9, 59, 59, 999))).toBe('dark')
    expect(themeAt(new Date(2026, 10, 30, 17, 59, 59, 999))).toBe('light')
  })
})

describe('nextSwitchAt', () => {
  it.each([
    ['09:00 → 10:00 the same day', at(9), at(10)],
    ['12:00 → 18:00 the same day', at(12), at(18)],
    ['18:30 → 10:00 the next day', at(18, 30), at(10, 0, 0, 1, 11)],
    ['23:59 → 10:00 the next day', at(23, 59), at(10, 0, 0, 1, 11)],
    ['00:00 → 10:00 the same day', at(0), at(10)],
  ])('%s', (_, from, expected) => {
    expect(nextSwitchAt(from)).toEqual(expected)
  })

  it('is strictly after the moment: from a boundary it goes to the next one', () => {
    expect(nextSwitchAt(at(10))).toEqual(at(18))
    expect(nextSwitchAt(at(18))).toEqual(at(10, 0, 0, 1, 11))
  })

  it('crosses month and year ends by local date parts', () => {
    expect(nextSwitchAt(new Date(2026, 11, 31, 20))).toEqual(new Date(2027, 0, 1, 10))
    expect(nextSwitchAt(new Date(2027, 1, 28, 19))).toEqual(new Date(2027, 2, 1, 10))
  })

  it('lands on 10:00 local time across DST changes (days of 23 or 25 hours)', () => {
    // last Sundays of March and October: the clock changes at night in Europe; elsewhere these are ordinary days
    for (const [month, day] of [[2, 28], [9, 31]] as const) {
      const next = nextSwitchAt(new Date(2027, month, day - 1, 22))
      expect([next.getFullYear(), next.getMonth(), next.getDate(), next.getHours(), next.getMinutes()]).toEqual([
        2027, month, day, 10, 0,
      ])
      expect(themeAt(next)).toBe('light')
    }
  })

  it('the theme changes exactly at the returned moment', () => {
    for (const from of [at(0), at(9, 59, 59), at(10), at(15, 30), at(18), at(23, 59, 59)]) {
      const next = nextSwitchAt(from)
      expect(themeAt(new Date(next.getTime() - 1))).toBe(themeAt(from))
      expect(themeAt(next)).not.toBe(themeAt(from))
    }
  })
})

describe('themeOverride', () => {
  it.each([
    ['?theme=light', 'light'],
    ['?theme=dark', 'dark'],
    ['?m=okean-elzy&theme=dark', 'dark'],
    ['theme=light', 'light'],
    ['', null],
    ['?theme=', null],
    ['?theme=blue', null],
    ['?theme=DARK', null],
    ['?themes=dark', null],
    ['?xtheme=dark', null],
  ])('%j → %s', (search, theme) => {
    expect(themeOverride(search)).toBe(theme)
  })
})
