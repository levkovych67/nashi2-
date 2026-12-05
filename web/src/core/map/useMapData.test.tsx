import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import { http } from 'msw'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import pinsFixture from '../../../../contracts/fixtures/map-pins.json'
import { server } from '../../api/mocks/node'
import { restWantedNow, useMapData } from './useMapData'

const ALL = pinsFixture.pins.length
const MUSICIANS = pinsFixture.pins.filter((p) => p.disciplines.includes('MUSIC')).length

/** What the map asked for, as path + query, in order; the musicians' dots held until `release`. */
function recordAndHoldMusic() {
  const asked: string[] = []
  let release!: () => void
  const gate = new Promise<void>((r) => (release = r))
  server.use(
    http.get('*/map/:what', async ({ request }) => {
      const url = new URL(request.url)
      asked.push(url.pathname.replace(/.*\/map/, '/map') + url.search)
      if (url.pathname.endsWith('/dots') && url.searchParams.get('discipline') === 'MUSIC') await gate
      return undefined // the fixture handler answers
    }),
  )
  return { asked, release }
}

function setup(url: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>{children}</MemoryRouter>
    </QueryClientProvider>
  )
  return renderHook(() => useMapData(), { wrapper })
}

afterEach(() => server.resetHandlers())

describe('useMapData: the musicians first, the rest in the background (D-154)', () => {
  it('asks for the musicians only, and for every other artist once they are there', async () => {
    const { asked, release } = recordAndHoldMusic()
    const { result } = setup('/?discipline=MUSIC')
    await waitFor(() => expect(asked).toContain('/map/dots?discipline=MUSIC'))
    // held: nothing of the rest yet, the map waits for its first dots
    await new Promise((r) => setTimeout(r, 50))
    expect(asked.some((a) => a.includes('withoutDiscipline'))).toBe(false)
    expect(result.current.isPending).toBe(true)
    release()
    await waitFor(() => expect(result.current.points?.length).toBeGreaterThanOrEqual(MUSICIANS))
    // then the rest by itself, without anything chosen
    await waitFor(() => expect(result.current.points).toHaveLength(ALL))
    await waitFor(() => expect(result.current.pins).toHaveLength(ALL))
    expect(asked.indexOf('/map/dots?withoutDiscipline=MUSIC')).toBeGreaterThan(asked.indexOf('/map/dots?discipline=MUSIC'))
    // the musicians first, each dot its own index, every pin once
    const points = result.current.points!
    expect(points.slice(0, MUSICIANS).every((p) => p.disciplines.includes('MUSIC'))).toBe(true)
    expect(points.slice(MUSICIANS).some((p) => p.disciplines.includes('MUSIC'))).toBe(false)
    expect(new Set(points.map((p) => p.index)).size).toBe(ALL)
    expect(new Set(result.current.pins!.map((p) => p.id)).size).toBe(ALL)
    // the artists born in independent Ukraine keep their mark (D-156)
    const blue = pinsFixture.pins.filter((p) => 'independenceBorn' in p && p.independenceBorn).map((p) => p.slug).sort()
    expect(result.current.pins!.filter((p) => p.independenceBorn).map((p) => p.slug).sort()).toEqual(blue)
    expect(points.filter((p) => p.independenceBorn)).toHaveLength(blue.length)
    // and those added by people theirs (D-169), one of them both
    const yellow = pinsFixture.pins.filter((p) => 'submitted' in p && p.submitted).map((p) => p.slug).sort()
    expect(yellow.length).toBeGreaterThan(0)
    expect(result.current.pins!.filter((p) => p.submitted).map((p) => p.slug).sort()).toEqual(yellow)
    expect(points.filter((p) => p.submitted && p.independenceBorn)).toHaveLength(1)
  })

  it('an address that chooses other types asks for the rest at once, with the musicians', async () => {
    const { asked, release } = recordAndHoldMusic()
    const { result } = setup('/?discipline=PAINTING')
    await waitFor(() => expect(asked).toContain('/map/dots?withoutDiscipline=MUSIC'))
    expect(result.current.isPending).toBe(true)
    release()
    await waitFor(() => expect(result.current.points).toHaveLength(ALL))
  })

  it('which addresses want the rest at once', () => {
    expect(restWantedNow(new URLSearchParams(''))).toBe(false)
    expect(restWantedNow(new URLSearchParams('discipline=MUSIC'))).toBe(false)
    expect(restWantedNow(new URLSearchParams('discipline='))).toBe(false)
    expect(restWantedNow(new URLSearchParams('discipline=MUSIC,ACTING'))).toBe(true)
    expect(restWantedNow(new URLSearchParams('musician=kalush'))).toBe(true)
  })
})
