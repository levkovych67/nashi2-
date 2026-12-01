import { describe, expect, it } from 'vitest'
import type { components } from '../../api/types.gen'
import { pickRandom, pickTrack, remember, RECENT_LIMIT } from './pick'

type MapPin = components['schemas']['MapPin']
type MusicEmbed = components['schemas']['MusicEmbed']

const pin = (id: string, hasTrack = true): MapPin => ({
  id, slug: id, name: id, kind: 'BAND', lon: 24, lat: 49.8, region: 'LVIV', placeId: 'Q36036', hasAudio: false, hasTrack,
  disciplines: ['MUSIC'],
})
const embed = (provider: MusicEmbed['provider'], kind: MusicEmbed['kind'], externalId: string): MusicEmbed => ({
  provider, kind, externalId, title: externalId, url: `https://example.com/${externalId}`,
})
/** A generator that hands out the given numbers in turn. */
const sequence = (...values: number[]) => {
  let i = 0
  return () => values[i++ % values.length]
}

describe('pickRandom (D-98)', () => {
  it('an empty pool, or one without tracks, picks nothing', () => {
    expect(pickRandom([], [], Math.random)).toBeNull()
    expect(pickRandom([pin('a', false), pin('b', false)], [], Math.random)).toBeNull()
  })

  it('picks only pins with a track, by the generator', () => {
    const pins = [pin('a', false), pin('b'), pin('c', false), pin('d')]
    expect(pickRandom(pins, [], () => 0)?.id).toBe('b')
    expect(pickRandom(pins, [], () => 0.99)?.id).toBe('d')
  })

  it('never repeats any of the last five while there are others', () => {
    const pins = Array.from({ length: 7 }, (_, i) => pin(`p${i}`))
    let recent: string[] = []
    const seen: string[] = []
    const rng = sequence(0, 0.5, 0.99, 0.3, 0.7, 0.1, 0.9, 0.4, 0.6, 0.2)
    for (let i = 0; i < 40; i++) {
      const next = pickRandom(pins, recent, rng)!
      expect(recent.slice(-RECENT_LIMIT)).not.toContain(next.id)
      recent = remember(recent, next.id)
      seen.push(next.id)
    }
    expect(new Set(seen).size).toBe(7)
  })

  it('with five or fewer pins it still never plays the same musician twice in a row', () => {
    const pins = [pin('a'), pin('b'), pin('c')]
    let recent: string[] = []
    let last = ''
    for (let i = 0; i < 20; i++) {
      const next = pickRandom(pins, recent, sequence(0.5))!
      expect(next.id).not.toBe(last)
      last = next.id
      recent = remember(recent, next.id)
    }
  })

  it('a pool of one plays that one again', () => {
    expect(pickRandom([pin('only')], ['only'], Math.random)?.id).toBe('only')
  })

  it('the filter narrows the radio: it picks from the pins it is given (the filtered ones)', () => {
    const lviv = [pin('l1'), pin('l2')]
    for (let i = 0; i < 10; i++) expect(['l1', 'l2']).toContain(pickRandom(lviv, [], Math.random)!.id)
  })
})

describe('remember', () => {
  it('keeps the last five, newest last', () => {
    let recent: string[] = []
    for (const id of ['a', 'b', 'c', 'd', 'e', 'f', 'g']) recent = remember(recent, id)
    expect(recent).toEqual(['c', 'd', 'e', 'f', 'g'])
    expect(RECENT_LIMIT).toBe(5)
  })
})

describe('pickTrack', () => {
  it('takes a random valid Deezer TRACK and nothing else', () => {
    const music = [
      embed('SPOTIFY', 'TRACK', '4iV5W9uYEdYUVa79Axb7Rh'),
      embed('DEEZER', 'ARTIST', '796042'),
      embed('DEEZER', 'TRACK', '111'),
      embed('DEEZER', 'TRACK', 'not-a-number'),
      embed('DEEZER', 'TRACK', '222'),
    ]
    expect(pickTrack(music, () => 0)?.externalId).toBe('111')
    expect(pickTrack(music, () => 0.99)?.externalId).toBe('222')
  })

  it('none: null', () => {
    expect(pickTrack([embed('DEEZER', 'ALBUM', '1')], Math.random)).toBeNull()
    expect(pickTrack([], Math.random)).toBeNull()
  })
})
