import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { themeAt, themeOverride, type Theme } from './schedule'

// index.html sets data-theme before the first paint with its own copy of the rule (no module can run that early).
// This runs that inline script against fixed clocks and URLs and compares it with schedule.ts, so the two cannot drift.
const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8')
const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1])

function runPrepaint(now: Date, search = ''): { theme: string | null; colorScheme: string } {
  const attributes = new Map<string, string>()
  const root = {
    setAttribute: (name: string, value: string) => attributes.set(name, value),
    style: { colorScheme: '' },
  }
  // `new Date()` in the script is the fixed moment (a constructor that returns an object yields that object)
  const FixedDate = function () {
    return new Date(now.getTime())
  }
  new Function('document', 'location', 'Date', inline[0])({ documentElement: root }, { search }, FixedDate)
  return { theme: attributes.get('data-theme') ?? null, colorScheme: root.style.colorScheme }
}

const expected = (now: Date, search = ''): Theme => themeOverride(search) ?? themeAt(now)

describe('index.html pre-paint theme script', () => {
  it('is a single inline classic script in <head>, before the app', () => {
    expect(inline).toHaveLength(1)
    const head = html.slice(0, html.indexOf('</head>'))
    expect(head).toContain(inline[0])
    expect(html.indexOf(inline[0])).toBeLessThan(html.indexOf('/src/main.tsx'))
  })

  const moments: Date[] = []
  for (let h = 0; h < 24; h++) moments.push(new Date(2026, 10, 30, h, 0, 0), new Date(2026, 10, 30, h, 59, 59, 999))
  moments.push(new Date(2026, 10, 30, 9, 59, 59), new Date(2026, 10, 30, 10), new Date(2026, 10, 30, 17, 59, 59))
  moments.push(new Date(2026, 10, 30, 18), new Date(2027, 2, 28, 10), new Date(2027, 9, 31, 18))

  it('matches themeAt every hour and at the boundaries', () => {
    for (const now of moments) {
      const { theme, colorScheme } = runPrepaint(now)
      expect(theme, now.toString()).toBe(themeAt(now))
      expect(colorScheme).toBe(theme)
    }
  })

  it.each(['?theme=light', '?theme=dark', '?m=okean-elzy&theme=light', '?theme=', '?theme=blue', '?themes=dark', ''])(
    'matches themeOverride for %j',
    (search) => {
      for (const now of [new Date(2026, 10, 30, 3), new Date(2026, 10, 30, 12), new Date(2026, 10, 30, 21)]) {
        expect(runPrepaint(now, search).theme).toBe(expected(now, search))
      }
    },
  )
})
