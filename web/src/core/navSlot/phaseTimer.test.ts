import { describe, expect, it } from 'vitest'
import { MAX_TIMEOUT, PhaseTimer, type PhaseTimerOptions } from './phaseTimer'

type Handle = ReturnType<typeof setTimeout>

/** A controllable clock: timers fire only when the test moves time forward. */
function clock() {
  let now = 0
  let id = 0
  const timers = new Map<number, { fn(): void; at: number }>()
  return {
    now: () => now,
    setTimer: (fn: () => void, delay: number) => {
      expect(delay >= 0 && delay <= MAX_TIMEOUT, `delay ${delay} fits a browser timer`).toBe(true)
      timers.set(++id, { fn, at: now + delay })
      return id as unknown as Handle
    },
    clearTimer: (handle: Handle) => void timers.delete(handle as unknown as number),
    pending: () => timers.size,
    advance(ms: number) {
      const end = now + ms
      for (;;) {
        const next = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0]
        if (!next || next[1].at > end) break
        timers.delete(next[0])
        now = next[1].at
        next[1].fn()
      }
      now = end
    },
  }
}

function timer(c: ReturnType<typeof clock>, length: number, extra: Partial<PhaseTimerOptions> = {}) {
  const phases: [number, number][] = []
  const t = new PhaseTimer({
    length,
    onPhase: (index) => phases.push([c.now() / 1000, index]),
    now: c.now,
    setTimer: c.setTimer,
    clearTimer: c.clearTimer,
    ...extra,
  })
  return { t, phases }
}

describe('PhaseTimer', () => {
  it('every phase of a cycle lasts the same; the duration grows by Fibonacci after each full cycle', () => {
    const c = clock()
    const { t, phases } = timer(c, 3)
    t.start()
    c.advance(21_000)
    const cycleStarts = phases.filter(([, index]) => index === 0).map(([at]) => at)
    expect(cycleStarts, 'cycles of three end at 3, 6, 12 and 21 s').toEqual([0, 3, 6, 12, 21])
    expect(phases.slice(0, 10).map(([at, i]) => `${i}@${at}`)).toEqual([
      '0@0', '1@1', '2@2', '0@3', '1@4', '2@5', '0@6', '1@8', '2@10', '0@12',
    ])
    expect(c.pending(), 'one timer at a time').toBe(1)
  })

  it('pauses keep the remaining time, overlap independently, and never finish a phase or touch Fibonacci', () => {
    const c = clock()
    const { t, phases } = timer(c, 2)
    t.start()
    c.advance(400)
    t.pause('hover')
    t.pause('focus')
    c.advance(10_000)
    expect(phases, 'nothing switches while paused').toHaveLength(1)
    t.resume('hover')
    c.advance(5_000)
    expect(phases, 'still paused by focus').toHaveLength(1)
    t.resume('focus')
    c.advance(599)
    expect(phases).toHaveLength(1)
    c.advance(1)
    expect(phases, 'switches after the remaining 600 ms').toHaveLength(2)
    t.pause('hidden')
    t.pause('hidden')
    t.resume('hidden')
    c.advance(1_000)
    expect(phases.at(-1)?.[1], 'a repeated pause reason is one reason').toBe(0)
    expect(t.fib[0], 'the second cycle is still 1 s').toBe(1)
  })

  it('a new list starts from its first phase and keeps the Fibonacci pair; an empty list runs no timer', () => {
    const c = clock()
    const { t, phases } = timer(c, 2)
    t.start()
    c.advance(4_000) // cycles 1 and 2 done → 2 s phases
    expect(t.fib).toEqual([2, 3])
    t.setLength(3)
    expect(phases.at(-1)).toEqual([4, 0])
    expect(t.fib, 'changing the list is not a finished cycle').toEqual([2, 3])
    t.setLength(0)
    expect(c.pending()).toBe(0)
    c.advance(60_000)
    t.setLength(1)
    c.advance(2_000)
    expect(t.fib, 'a single phase is a whole cycle').toEqual([3, 5])
    t.destroy()
    expect(c.pending(), 'destroy clears the timer').toBe(0)
    t.resume('hover')
    expect(c.pending(), 'nothing restarts a destroyed timer').toBe(0)
  })

  it('an empty list does not start', () => {
    const c = clock()
    const { t, phases } = timer(c, 0)
    t.start()
    c.advance(10_000)
    expect(phases).toEqual([])
    expect(c.pending()).toBe(0)
  })

  it('huge durations are scheduled in pieces that fit a browser timer and still last the full time', () => {
    const c = clock()
    const { t, phases } = timer(c, 1, { fib: [5_000_000, 8_000_000] }) // 5 000 000 s ≈ 58 days
    t.start()
    c.advance(MAX_TIMEOUT * 2)
    expect(phases, 'no early switch at the timer limit').toHaveLength(1)
    c.advance(5_000_000 * 1000 - MAX_TIMEOUT * 2)
    expect(phases).toHaveLength(2)
  })
})
