import { describe, expect, it } from 'vitest'
import { pinTone } from './pinTone'

describe('pinTone (D-156, D-169)', () => {
  it('yellow over light blue over the theme, in all four combinations', () => {
    expect(pinTone({})).toBe('default')
    expect(pinTone({ independenceBorn: true })).toBe('independence')
    expect(pinTone({ submitted: true })).toBe('submitted')
    // a suggested artist born after 24.08.1991 is yellow: the year of birth is the suggester's word
    expect(pinTone({ submitted: true, independenceBorn: true })).toBe('submitted')
    expect(pinTone({ submitted: false, independenceBorn: false })).toBe('default')
  })
})
