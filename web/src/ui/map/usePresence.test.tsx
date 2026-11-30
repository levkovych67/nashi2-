import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { usePresence } from './usePresence'

interface Item { id: string }
const items = (...ids: string[]): Item[] => ids.map((id) => ({ id }))
const keyOf = (i: Item) => i.id
const view = (list: ReturnType<typeof usePresence<Item>>) => list.map((e) => `${e.key}${e.leaving ? '-' : ''}`)

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('usePresence (D-109)', () => {
  it('shows the items as they come, none leaving', () => {
    const { result } = renderHook(({ list }) => usePresence(list, keyOf, 240), { initialProps: { list: items('a', 'b') } })
    expect(view(result.current)).toEqual(['a', 'b'])
  })

  it('an item that goes stays for the leave time, marked leaving, then is gone', () => {
    const { result, rerender } = renderHook(({ list }) => usePresence(list, keyOf, 240), { initialProps: { list: items('a', 'b') } })
    rerender({ list: items('a') })
    // in the same render, not one later: its marker is never unmounted and mounted again
    expect(view(result.current)).toEqual(['a', 'b-'])
    act(() => vi.advanceTimersByTime(239))
    expect(view(result.current)).toEqual(['a', 'b-'])
    act(() => vi.advanceTimersByTime(1))
    expect(view(result.current)).toEqual(['a'])
  })

  it('keeps the item object it had, so the leaving marker draws what it drew', () => {
    const b = { id: 'b' }
    const { result, rerender } = renderHook(({ list }) => usePresence(list, keyOf, 240), { initialProps: { list: [{ id: 'a' }, b] } })
    rerender({ list: [{ id: 'a' }] })
    expect(result.current.find((e) => e.key === 'b')!.item).toBe(b)
  })

  it('an item that comes back while it leaves is present again and is not removed by the old timer', () => {
    const { result, rerender } = renderHook(({ list }) => usePresence(list, keyOf, 240), { initialProps: { list: items('a', 'b') } })
    rerender({ list: items('a') })
    act(() => vi.advanceTimersByTime(100))
    rerender({ list: items('a', 'b') })
    expect(view(result.current)).toEqual(['a', 'b'])
    act(() => vi.advanceTimersByTime(500))
    expect(view(result.current)).toEqual(['a', 'b'])
  })

  it('several leave at different times, each on its own clock', () => {
    const { result, rerender } = renderHook(({ list }) => usePresence(list, keyOf, 240), { initialProps: { list: items('a', 'b', 'c') } })
    rerender({ list: items('a', 'b') })
    act(() => vi.advanceTimersByTime(120))
    rerender({ list: items('a') })
    expect(view(result.current)).toEqual(['a', 'b-', 'c-'])
    act(() => vi.advanceTimersByTime(120))
    expect(view(result.current)).toEqual(['a', 'b-'])
    act(() => vi.advanceTimersByTime(120))
    expect(view(result.current)).toEqual(['a'])
  })

  it('with no leave time (reduced motion) an item goes at once', () => {
    const { result, rerender } = renderHook(({ list }) => usePresence(list, keyOf, 0), { initialProps: { list: items('a', 'b') } })
    rerender({ list: items('a') })
    expect(view(result.current)).toEqual(['a'])
  })

  it('a new array of the same items each render changes nothing and does not loop', () => {
    const a = { id: 'a' }
    const { result, rerender } = renderHook(() => usePresence([a], keyOf, 240))
    const first = result.current
    rerender()
    rerender()
    expect(result.current).toBe(first)
    const { result: empty, rerender: again } = renderHook(() => usePresence([] as Item[], keyOf, 240))
    again()
    expect(empty.current).toEqual([])
  })

  it('the same list again changes nothing (no new array, no re-render of the markers)', () => {
    const list = items('a', 'b')
    const { result, rerender } = renderHook(({ list: l }) => usePresence(l, keyOf, 240), { initialProps: { list } })
    const first = result.current
    rerender({ list })
    expect(result.current).toBe(first)
  })
})
