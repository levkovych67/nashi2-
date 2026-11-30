import { describe, expect, it } from 'vitest'
import { loadGeo } from './geo'

describe('geo', () => {
  it('loads 27 regions and one outline polygon once', async () => {
    const geo = await loadGeo()
    expect(geo.regions.features).toHaveLength(27)
    expect(geo.outline.features).toHaveLength(1)
    expect(await loadGeo()).toBe(geo)
  })
})
