import { describe, expect, it } from 'vitest'
import { DISCIPLINES } from './mapData'
import { isPinBadgeStyle, PIN_BADGE, PIN_BADGE_STYLES, pinBadge } from './pinBadge'

describe('pinBadge (D-146, generalising D-135)', () => {
  it('has a badge for every discipline, each its own', () => {
    expect(Object.keys(PIN_BADGE).sort()).toEqual([...DISCIPLINES].sort())
    expect(new Set(Object.values(PIN_BADGE)).size).toBe(DISCIPLINES.length)
    expect(PIN_BADGE.MUSIC).toBe('note')
  })

  it('a pin of several disciplines shows the badge of the main one', () => {
    expect(pinBadge(['LITERATURE', 'PAINTING'])).toBe('book')
    expect(pinBadge(['DIRECTING', 'ACTING'])).toBe('clapper')
    expect(pinBadge(undefined)).toBe('note')
  })

  it('knows the three styles of map.pin-badge (D-148)', () => {
    expect(PIN_BADGE_STYLES).toEqual(['LINE_SURFACE', 'LINE_ACCENT', 'BOLD_HALO'])
    expect(isPinBadgeStyle('LINE_ACCENT')).toBe(true)
    expect(isPinBadgeStyle('EMOJI')).toBe(false)
  })
})
