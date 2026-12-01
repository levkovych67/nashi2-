import { describe, expect, it } from 'vitest'
import type { components } from '../../api/types.gen'
import { UPDATES, type UpdateEntry } from '../../content/updates'
import { dayTime, formatDay, hasUnread, isUnread, mergeRecent, readSeenAt, RECENT_MAX, SEEN_KEY, seenTime, writeSeenAt } from './recent'

type MusicianListItem = components['schemas']['MusicianListItem']

const NOW = new Date(2026, 10, 30, 12).getTime() // 30 Nov 2026, local midday
const entry = (id: string, date: string): UpdateEntry => ({ id, date, kind: 'NEWS', title: id })
const musician = (slug: string, publishedAt?: string): MusicianListItem => ({
  id: slug,
  slug,
  name: slug,
  kind: 'BAND',
  placeName: 'Львів',
  region: 'LVIV',
  likesCount: 0,
  hasAudio: false,
  disciplines: ['MUSIC'],
  ...(publishedAt ? { publishedAt } : {}),
})
const iso = (y: number, m: number, d: number, h = 9) => new Date(y, m - 1, d, h).toISOString()

describe('mergeRecent', () => {
  it('puts curated entries and musicians together, newest first; a curated entry wins a tie', () => {
    const rows = mergeRecent(
      [entry('a', '2026-11-28'), entry('b', '2026-11-30')],
      [musician('x', iso(2026, 11, 29)), musician('y', iso(2026, 11, 30, 0))],
      NOW,
    )
    expect(rows.map((r) => r.id)).toEqual(['u:b', 'm:y', 'm:x', 'u:a'])
    expect(rows[1]).toMatchObject({ kind: 'MUSICIAN', title: 'y', musician: { slug: 'y', kind: 'BAND', placeName: 'Львів' } })
  })

  it('keeps curated entries of the last 90 days only; musicians stay whatever their age', () => {
    const rows = mergeRecent(
      [entry('today', '2026-11-30'), entry('day-90', '2026-09-01'), entry('day-91', '2026-08-31')],
      [musician('old', iso(2025, 1, 1))],
      new Date(2026, 10, 30).getTime(),
    )
    expect(rows.map((r) => r.id)).toEqual(['u:today', 'u:day-90', 'm:old'])
  })

  it('shows 20 rows at most', () => {
    const updates = Array.from({ length: 15 }, (_, i) => entry(`e${i}`, `2026-11-${String(i + 1).padStart(2, '0')}`))
    const musicians = Array.from({ length: 10 }, (_, i) => musician(`m${i}`, iso(2026, 10, 20 - i)))
    const rows = mergeRecent(updates, musicians, NOW)
    expect(rows).toHaveLength(RECENT_MAX)
    expect(rows[0].id).toBe('u:e14')
    // the oldest go: 15 curated rows of November first, then the October musicians, newest first
    expect(rows.at(-1)?.id).toBe('m:m4')
  })

  it('keeps musicians without publishedAt after every dated row, in the API order, with no date', () => {
    const rows = mergeRecent([entry('a', '2026-10-01')], [musician('p'), musician('q', iso(2026, 11, 1)), musician('r')], NOW)
    expect(rows.map((r) => [r.id, r.time])).toEqual([
      ['m:q', new Date(2026, 10, 1, 9).getTime()],
      ['u:a', dayTime('2026-10-01')],
      ['m:p', null],
      ['m:r', null],
    ])
  })

  it('drops a curated entry with a malformed date instead of placing it anywhere', () => {
    expect(mergeRecent([entry('bad', '30.11.2026')], [], NOW)).toEqual([])
  })

  it('the shipped feed has unique ids and valid dates, all within the window on 30 November 2026', () => {
    expect(new Set(UPDATES.map((u) => u.id)).size).toBe(UPDATES.length)
    expect(mergeRecent(UPDATES, [], NOW)).toHaveLength(UPDATES.length)
  })
})

describe('unread', () => {
  const rows = mergeRecent([entry('a', '2026-11-30')], [musician('x', iso(2026, 11, 29)), musician('undated')], NOW)

  it('no seenAt: every dated row is new', () => {
    expect(hasUnread(rows, null)).toBe(true)
    expect(rows.filter((r) => isUnread(r, null)).map((r) => r.id)).toEqual(['u:a', 'm:x'])
  })

  it('only rows newer than seenAt are new; an undated musician never is', () => {
    const seen = new Date(2026, 10, 29, 12).toISOString()
    expect(rows.filter((r) => isUnread(r, seen)).map((r) => r.id)).toEqual(['u:a'])
    expect(hasUnread(rows, new Date(NOW).toISOString())).toBe(false)
  })

  it('a garbled seenAt counts as none', () => {
    expect(hasUnread(rows, 'yesterday')).toBe(true)
  })

  it('opening remembers now, or the newest row when the server clock is ahead', () => {
    expect(seenTime(rows, NOW)).toBe(new Date(NOW).toISOString())
    const ahead = mergeRecent([], [musician('soon', new Date(NOW + 60_000).toISOString())], NOW)
    expect(hasUnread(ahead, seenTime(ahead, NOW))).toBe(false)
  })
})

describe('seenAt storage', () => {
  it('reads and writes nashi.recent.seenAt', () => {
    const data = new Map<string, string>()
    const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) }
    expect(readSeenAt(storage)).toBeNull()
    writeSeenAt('2026-11-30T10:00:00.000Z', storage)
    expect(data.get(SEEN_KEY)).toBe('2026-11-30T10:00:00.000Z')
    expect(readSeenAt(storage)).toBe('2026-11-30T10:00:00.000Z')
  })

  it('a blocked storage neither throws nor remembers', () => {
    const blocked = {
      getItem: () => {
        throw new DOMException('blocked', 'SecurityError')
      },
      setItem: () => {
        throw new DOMException('full', 'QuotaExceededError')
      },
    }
    expect(readSeenAt(blocked)).toBeNull()
    expect(() => writeSeenAt('2026-11-30T10:00:00.000Z', blocked)).not.toThrow()
  })
})

describe('formatDay', () => {
  it('a day of this year is «30 листопада»; another year carries it', () => {
    expect(formatDay(dayTime('2026-11-30'), NOW)).toBe('30 листопада')
    expect(formatDay(dayTime('2026-03-01'), NOW)).toBe('1 березня')
    expect(formatDay(dayTime('2025-12-02'), NOW)).toBe('2 грудня 2025 р.')
  })
})
