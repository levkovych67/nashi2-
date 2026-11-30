import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { AdminDesignRoot, useDesignAdmin } from './AdminDesignRoot'
import { useDesign } from './config'
import { OVERRIDES_KEY } from './overrides'
import type { DecisionsFile } from './types'

const base: DecisionsFile = {
  schemaVersion: 1,
  decisions: { 'map.pin-morph': { variant: 'BUBBLE', status: 'PROPOSED' }, 'map.aggregation': { variant: 'DOTS_PIN', status: 'APPROVED' } },
}
const wrapper = ({ children }: { children: ReactNode }) => <AdminDesignRoot base={base}>{children}</AdminDesignRoot>
const both = () => ({ design: useDesign(), admin: useDesignAdmin()! })

afterEach(() => window.localStorage.clear())

describe('AdminDesignRoot (D-112)', () => {
  it('an override changes useDesign() for the whole app at once, and is kept in this browser', () => {
    const { result } = renderHook(both, { wrapper })
    expect(result.current.design.variant('map.pin-morph')).toBe('BUBBLE')
    act(() => result.current.admin.set('map.pin-morph', 'DROP'))
    expect(result.current.design.variant('map.pin-morph')).toBe('DROP')
    expect(result.current.admin.overrides).toEqual({ 'map.pin-morph': 'DROP' })
    expect(JSON.parse(window.localStorage.getItem(OVERRIDES_KEY)!)).toEqual({ 'map.pin-morph': 'DROP' })
  })

  it('starts from what this browser kept', () => {
    window.localStorage.setItem(OVERRIDES_KEY, JSON.stringify({ 'map.aggregation': 'REGION_PLACE_PIN' }))
    const { result } = renderHook(both, { wrapper })
    expect(result.current.design.variant('map.aggregation')).toBe('REGION_PLACE_PIN')
  })

  it('one override back to the approved value, or all of them at once', () => {
    const { result } = renderHook(both, { wrapper })
    act(() => result.current.admin.set('map.pin-morph', 'IRIS'))
    act(() => result.current.admin.set('map.aggregation', 'PLACE_PIN'))
    act(() => result.current.admin.set('map.pin-morph', null))
    expect(result.current.design.variant('map.pin-morph')).toBe('BUBBLE')
    expect(result.current.design.variant('map.aggregation')).toBe('PLACE_PIN')
    act(() => result.current.admin.reset())
    expect(result.current.design.variant('map.aggregation')).toBe('DOTS_PIN')
    expect(window.localStorage.getItem(OVERRIDES_KEY)).toBeNull()
  })

  it('off (no root): no admin state', () => {
    const { result } = renderHook(() => useDesignAdmin())
    expect(result.current).toBeNull()
  })
})
