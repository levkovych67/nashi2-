import { describe, expect, it } from 'vitest'
import { loadDesignConfig, withDecisionOverrides } from './config'
import { canOverride, cleanOverrides, OVERRIDES_KEY, overrideEntries, readOverrides, withOverride, writeOverrides } from './overrides'
import type { DecisionsFile } from './types'

const memory = () => {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  }
}

describe('design overrides (D-112)', () => {
  it('read what was written; nothing written, nothing read', () => {
    const storage = memory()
    expect(readOverrides(storage)).toEqual({})
    writeOverrides({ 'map.pin-morph': 'DROP' }, storage)
    expect(storage.data.get(OVERRIDES_KEY)).toBe('{"map.pin-morph":"DROP"}')
    expect(readOverrides(storage)).toEqual({ 'map.pin-morph': 'DROP' })
  })

  it('reset: writing none removes the key', () => {
    const storage = memory()
    writeOverrides({ 'map.pin-morph': 'IRIS' }, storage)
    writeOverrides({}, storage)
    expect(storage.data.has(OVERRIDES_KEY)).toBe(false)
  })

  it('drops what is not a supported variant of a known decision, and garbage', () => {
    expect(cleanOverrides({ 'map.pin-morph': 'IRIS', 'map.pin': 'NOPE', identity: 'atlas', 'no.such': 'X', 'map.aggregation': 7 })).toEqual({
      'map.pin-morph': 'IRIS',
    })
    expect(cleanOverrides('x')).toEqual({})
    expect(cleanOverrides(['map.pin-morph'])).toEqual({})
    const storage = memory()
    storage.setItem(OVERRIDES_KEY, '{not json')
    expect(readOverrides(storage)).toEqual({})
  })

  it('a blocked storage is not an error', () => {
    const blocked = {
      getItem: () => {
        throw new Error('SecurityError')
      },
      setItem: () => {
        throw new Error('SecurityError')
      },
      removeItem: () => {
        throw new Error('SecurityError')
      },
    }
    expect(readOverrides(blocked)).toEqual({})
    expect(() => writeOverrides({ 'map.pin-morph': 'DROP' }, blocked)).not.toThrow()
  })

  it('withOverride sets, replaces and clears one decision, never an unsupported value', () => {
    let o = withOverride({}, 'map.pin-morph', 'DROP')
    o = withOverride(o, 'map.aggregation', 'REGION_PLACE_PIN')
    expect(o).toEqual({ 'map.pin-morph': 'DROP', 'map.aggregation': 'REGION_PLACE_PIN' })
    expect(withOverride(o, 'map.pin-morph', null)).toEqual({ 'map.aggregation': 'REGION_PLACE_PIN' })
    expect(withOverride(o, 'map.pin-morph', 'SPLASH')).toEqual({ 'map.aggregation': 'REGION_PLACE_PIN' })
    expect(canOverride('identity', 'atlas')).toBe(false)
  })

  it('an override changes what the design config answers, over an approved or a proposed entry', () => {
    const file: DecisionsFile = {
      schemaVersion: 1,
      decisions: {
        'map.aggregation': { variant: 'DOTS_PIN', status: 'APPROVED' },
        'map.pin-morph': { variant: 'BUBBLE', status: 'PROPOSED' },
      },
    }
    const plain = loadDesignConfig(file)
    expect(plain.variant('map.pin-morph')).toBe('BUBBLE')
    const over = loadDesignConfig(withDecisionOverrides(file, overrideEntries({ 'map.pin-morph': 'IRIS', 'map.aggregation': 'PLACE_PIN' })))
    expect(over.variant('map.pin-morph')).toBe('IRIS')
    expect(over.variant('map.aggregation')).toBe('PLACE_PIN')
  })
})
