// The clock of the rotating slot in the top bar (ROTATING-NAV-BUTTON-PROMPT.md, D-81): a TypeScript port of PhaseTimer
// from Radio Tsybulia (src/nav-slot.js). Every phase of a cycle lasts the same; after each full cycle the duration grows
// by Fibonacci (1, 1, 2, 3, 5, 8… s). Sequential timeouts with a variable delay, one at a time; time only counts while
// no pause reason is active, and a pause keeps the remaining time of the phase.

/** The largest delay a browser timer accepts (2^31 − 1 ms); a longer one would fire at once. */
export const MAX_TIMEOUT = 2_147_483_647

type Handle = ReturnType<typeof setTimeout>

export interface PhaseTimerOptions {
  /** Number of phases in one cycle. */
  length: number
  /** Called with the index of the phase that became active (also for phase 0 on start). */
  onPhase(index: number): void
  /** Seconds of the first two cycles' phases, [1, 1] by default; tests start further along the sequence. */
  fib?: readonly [number, number]
  now?(): number
  setTimer?(fn: () => void, ms: number): Handle
  clearTimer?(handle: Handle): void
}

export class PhaseTimer {
  length: number
  index = 0
  fib: [number, number]
  /** Milliseconds left of the current phase. */
  remaining: number
  private readonly reasons = new Set<string>()
  private timer: Handle | null = null
  private startedAt = 0
  private readonly onPhase: (index: number) => void
  private readonly now: () => number
  private readonly setTimer: (fn: () => void, ms: number) => Handle
  private readonly clearTimer: (handle: Handle) => void

  constructor({
    length,
    onPhase,
    fib = [1, 1],
    now = () => performance.now(),
    setTimer = (fn, ms) => setTimeout(fn, ms),
    clearTimer = (handle) => clearTimeout(handle),
  }: PhaseTimerOptions) {
    this.length = length
    this.onPhase = onPhase
    this.fib = [fib[0], fib[1]]
    this.remaining = this.fib[0] * 1000
    this.now = now
    this.setTimer = setTimer
    this.clearTimer = clearTimer
  }

  /** Shows phase 0 and starts counting; an empty list runs no timer. */
  start(): void {
    if (!this.length) return
    this.onPhase(this.index)
    this.schedule()
  }

  /** Pauses for `reason`; reasons are independent and a repeated one counts once. */
  pause(reason: string): void {
    this.stop()
    this.reasons.add(reason)
  }

  /** Lifts `reason`; the remaining time runs on only when no other reason holds the timer. */
  resume(reason: string): void {
    this.reasons.delete(reason)
    this.schedule()
  }

  /** Whether `reason` currently holds the timer. */
  paused(reason?: string): boolean {
    return reason === undefined ? this.reasons.size > 0 : this.reasons.has(reason)
  }

  /** A new list starts from its first phase with the current Fibonacci pair: changing the list is not a finished cycle. */
  setLength(length: number): void {
    this.stop()
    this.length = length
    this.index = 0
    this.remaining = this.fib[0] * 1000
    if (!length) return
    this.onPhase(0)
    this.schedule()
  }

  /** Clears the timer for good: no reason can be lifted afterwards. */
  destroy(): void {
    this.stop()
    this.reasons.add('destroyed')
  }

  /** Whether a timeout is pending (one at most). */
  get running(): boolean {
    return this.timer !== null
  }

  private schedule(): void {
    if (this.timer !== null || this.reasons.size || !this.length) return
    this.startedAt = this.now()
    this.timer = this.setTimer(() => this.tick(), Math.min(Math.max(0, this.remaining), MAX_TIMEOUT))
  }

  private tick(): void {
    this.timer = null
    this.remaining -= this.now() - this.startedAt
    // a long phase goes on in the next piece; the timer limit never cuts it short
    if (this.remaining > 1) return this.schedule()
    this.index++
    if (this.index >= this.length) {
      this.index = 0
      this.fib = [this.fib[1], this.fib[0] + this.fib[1]]
    }
    this.remaining = this.fib[0] * 1000
    this.onPhase(this.index)
    this.schedule()
  }

  private stop(): void {
    if (this.timer === null) return
    this.clearTimer(this.timer)
    this.timer = null
    this.remaining -= this.now() - this.startedAt
  }
}
