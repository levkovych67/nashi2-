import { useEffect, useRef, useState } from 'react'

const sameEntries = <T,>(a: Presence<T>[], b: Presence<T>[]) =>
  a.length === b.length && a.every((e, i) => e.key === b[i].key && e.item === b[i].item && e.leaving === b[i].leaving)

export interface Presence<T> {
  key: string
  item: T
  /** Gone from the list: still shown for its exit animation, then removed. */
  leaving: boolean
}

/**
 * The items to draw (D-109): the current ones, and those just gone for another `leaveMs`, marked `leaving`, so their
 * markers can animate out before they unmount. A leaving item is known in the very render it leaves in (derived state,
 * not an effect a render later), so its marker is never unmounted and mounted again. One that comes back while it
 * leaves is simply present again. `leaveMs` 0 (reduced motion) drops them at once. The same `items` array gives the
 * same result array.
 */
export function usePresence<T>(items: readonly T[], keyOf: (item: T) => string, leaveMs: number): Presence<T>[] {
  const [state, setState] = useState(() => ({ input: items, shown: items.map((item) => ({ key: keyOf(item), item, leaving: false })) }))
  let current = state
  if (state.input !== items) {
    const present = new Set(items.map(keyOf))
    const shown: Presence<T>[] = items.map((item) => ({ key: keyOf(item), item, leaving: false }))
    if (leaveMs > 0) for (const e of state.shown) if (!present.has(e.key)) shown.push(e.leaving ? e : { ...e, leaving: true })
    // a new array with the same items (an inline `[]`) changes nothing: no new state, or every render would set it again
    if (!sameEntries(shown, state.shown)) {
      current = { input: items, shown }
      setState(current)
    }
  }

  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  const shown = current.shown
  useEffect(() => {
    const leaving = new Set(shown.filter((e) => e.leaving).map((e) => e.key))
    for (const [key, timer] of timers.current) {
      if (leaving.has(key)) continue
      clearTimeout(timer)
      timers.current.delete(key)
    }
    for (const key of leaving) {
      if (timers.current.has(key)) continue
      timers.current.set(
        key,
        setTimeout(() => {
          timers.current.delete(key)
          setState((s) => ({ ...s, shown: s.shown.filter((e) => !(e.key === key && e.leaving)) }))
        }, leaveMs),
      )
    }
  }, [shown, leaveMs])
  useEffect(() => {
    const own = timers.current
    return () => {
      for (const timer of own.values()) clearTimeout(timer)
      own.clear()
    }
  }, [])
  return shown
}
