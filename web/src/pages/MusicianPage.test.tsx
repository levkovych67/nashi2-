import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { API_BASE } from '../api/client'
import { server } from '../api/mocks/node'
import type { components } from '../api/types.gen'
import { AudioEngineContext } from '../core/audio/AudioRoot'
import type { AudioEngine, EngineState } from '../core/audio/engine'
import { DesignContext, loadDesignConfig } from '../core/design/config'
import { CopyContext, createCopy } from '../core/i18n/copy'
import { LikesRoot } from '../core/likes/LikesRoot'
import okean from '../../../contracts/fixtures/musicians/okean-elzy.json'
import noImages from '../../../contracts/fixtures/musicians/999.json'
import painter from '../../../contracts/fixtures/musicians/oksana-verbytska.json'
import bare from '../../../contracts/fixtures/musicians/halyna-tkachuk.json'
import MusicianPage from './MusicianPage'
import NotFoundPage from './NotFoundPage'

type Musician = components['schemas']['MusicianDetails']

const t = createCopy({})
const FULL: Musician = {
  ...(okean as Musician),
  tagline: 'Український рок-гурт зі Львова',
  biography: null,
  projects: [],
  products: [],
  materials: {
    clips: (okean as Musician).materials.clips,
    works: [{ title: 'Земля', year: 2013, type: 'ALBUM', url: 'https://example.com/zemlya' }],
    videos: [{ youtubeId: 'dQw4w9WgXcQ', title: 'Не вдавайся у відчай' }],
    music: [],
  },
}
const DEMO = okean as Musician // the fixture carries a full enrichment
const NO_IMAGES = noImages as Musician

function fakeEngine() {
  let state: EngineState = { status: 'idle', musicianId: null, clipId: null }
  const subs = new Set<(s: EngineState) => void>()
  const set = (s: EngineState) => {
    state = s
    subs.forEach((l) => l(s))
  }
  const plays: string[] = []
  const engine: AudioEngine = {
    async play(id, f) {
      plays.push(id)
      set({ status: 'playing', musicianId: id, clipId: f.clipId })
    },
    unlock: async () => true,
    stop: () => set({ status: 'idle', musicianId: null, clipId: null }),
    getState: () => state,
    subscribe: (l) => (subs.add(l), () => subs.delete(l)),
  }
  return { engine, plays }
}

function serve(m: Musician) {
  server.use(
    http.get(`${API_BASE}/musicians/${m.slug}`, () => HttpResponse.json(m)),
    http.get(`${API_BASE}/musicians/${m.id}/fragment`, () =>
      m.hasAudio
        ? HttpResponse.json({ clipId: 'c1', title: 'Демоетюд 2', url: '/a.wav', startSec: 0, durationSec: 15, fadeInMs: 0, fadeOutMs: 0, source: 'UPLOAD', attribution: 'Тестове джерело звуку' })
        : new HttpResponse(null, { status: 204 }),
    ),
  )
}

function renderPage(slug: string, engine = fakeEngine().engine) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <DesignContext.Provider value={loadDesignConfig(null)}>
        <CopyContext.Provider value={t}>
          <AudioEngineContext.Provider value={engine}>
            <LikesRoot>
              <MemoryRouter initialEntries={[`/m/${slug}`]}>
                <Routes>
                  <Route path="/m/:slug" element={<MusicianPage />} />
                  <Route path="*" element={<NotFoundPage />} />
                </Routes>
              </MemoryRouter>
            </LikesRoot>
          </AudioEngineContext.Provider>
        </CopyContext.Provider>
      </DesignContext.Provider>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {}) // "variant not implemented" notes while decisions are PROPOSED
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('MusicianPage', () => {
  it('renders all required blocks', async () => {
    serve(FULL)
    renderPage(FULL.slug)
    expect((await screen.findByTestId('musician-name')).textContent).toContain('Океан Ельзи')
    for (const id of ['musician-tagline', 'musician-summary', 'musician-image', 'musician-materials', 'musician-music-links', 'musician-youtube', 'musician-origin', 'like-button', 'likes-count']) {
      expect(screen.getByTestId(id), id).toBeTruthy()
    }
    expect(within(screen.getByTestId('musician-origin')).getByTestId('origin-notice').textContent).toContain(t('map.originNotice'))
    expect(screen.getByTestId('musician-origin').textContent).toContain('Місце заснування: Львів')
    expect(screen.getByTestId('likes-count').textContent).toMatch(/5\s?313/)
  })

  it('sets the document title and description', async () => {
    serve(FULL)
    renderPage(FULL.slug)
    await screen.findByTestId('musician-name')
    await waitFor(() => expect(document.title).toContain('Океан Ельзи'))
    expect(document.head.querySelector('meta[name="description"]')?.getAttribute('content')).toContain('український рок-гурт')
  })

  it('hides the listen button and shows musician.noAudio when hasAudio is false', async () => {
    serve({ ...FULL, hasAudio: false })
    renderPage(FULL.slug)
    await screen.findByTestId('musician-name')
    expect(screen.queryByRole('button', { name: t('preview.play') })).toBeNull()
    expect(within(screen.getByTestId('musician-materials')).getByText(t('musician.noAudio'))).toBeTruthy()
  })

  it('plays a fragment of the musician and shows its title and source next to the controls', async () => {
    serve(FULL)
    const { engine, plays } = fakeEngine()
    renderPage(FULL.slug, engine)
    fireEvent.click(await screen.findByRole('button', { name: t('preview.play') }))
    await waitFor(() => expect(plays).toEqual([FULL.id]))
    expect(await screen.findByText('Тестове джерело звуку')).toBeTruthy()
    expect(screen.getByRole('button', { name: t('preview.stop') })).toBeTruthy()
    expect(screen.getByRole('button', { name: t('musician.nextFragment') })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: t('preview.stop') }))
    expect(await screen.findByRole('button', { name: t('preview.play') })).toBeTruthy()
  })

  it('shows the CC BY-SA source under the Wikipedia text and the photo credit', async () => {
    serve(FULL)
    renderPage(FULL.slug)
    const source = await screen.findByTestId('text-source')
    expect(source.textContent).toContain('CC BY-SA 4.0')
    expect(within(source).getByRole('link', { name: /Океан Ельзи/ }).getAttribute('href')).toBe(FULL.textSource!.url)
    expect(within(source).getByRole('link', { name: 'CC BY-SA 4.0' }).getAttribute('href')).toBe(FULL.textSource!.licenseUrl)
    const credit = screen.getByTestId('photo-credit')
    expect(credit.textContent).toContain('Alexander Khanin')
    expect(credit.textContent).toContain('CC BY-SA 4.0')
    expect(within(credit).getAllByRole('link').every((a) => a.getAttribute('rel') === 'noopener noreferrer' && a.getAttribute('target') === '_blank')).toBe(true)
  })

  it('shows the biography with the AI note, the sources and the licence instead of the plain text', async () => {
    serve(DEMO)
    renderPage(DEMO.slug)
    const bio = await screen.findByTestId('musician-biography')
    expect(within(bio).getByRole('heading', { name: t('musician.biography.title') })).toBeTruthy()
    expect(bio.querySelectorAll('p.n-musician__paragraph')).toHaveLength(3)
    expect(within(bio).getByText(t('musician.biography.aiNote'))).toBeTruthy()
    const sources = within(bio).getAllByRole('link')
    expect(sources).toHaveLength(2)
    expect(sources.every((a) => a.getAttribute('rel') === 'noopener noreferrer')).toBe(true)
    expect(within(bio).getByText(t('musician.biography.license', { license: 'CC BY-SA 4.0' }))).toBeTruthy()
    expect(screen.queryByTestId('musician-summary')).toBeNull()
    expect(screen.queryByTestId('text-source')).toBeNull()
  })

  it('without a biography keeps the plain text and its source note', async () => {
    serve(FULL)
    renderPage(FULL.slug)
    expect(await screen.findByTestId('musician-summary')).toBeTruthy()
    expect(screen.getByTestId('text-source')).toBeTruthy()
    expect(screen.queryByTestId('musician-biography')).toBeNull()
    expect(screen.queryByTestId('musician-projects')).toBeNull()
    expect(screen.queryByTestId('musician-products')).toBeNull()
  })

  it('links a project that has its own page to /m/<slug> and others outside', async () => {
    serve(DEMO)
    renderPage(DEMO.slug)
    const block = await screen.findByTestId('musician-projects')
    expect(within(block).getByRole('link', { name: 'Вакарчук' }).getAttribute('href')).toBe('/m/sviatoslav-vakarchuk')
    const outer = within(block).getByRole('link', { name: 'Скрябін' })
    expect(outer.getAttribute('target')).toBe('_blank')
    expect(within(block).getByText('Благодійний тур «Рок для України»').closest('a')).toBeNull()
    expect(block.textContent).toContain('вокаліст')
    expect(block.textContent).toContain('2007–2009')
  })

  it('lists products with their kind', async () => {
    serve(DEMO)
    renderPage(DEMO.slug)
    const block = await screen.findByTestId('musician-products')
    expect(within(block).getByRole('link', { name: 'Земля' }).getAttribute('href')).toBe('https://okeanelzy.com/music/zemlia')
    expect(block.textContent).toContain(t('musician.product.kind.RELEASE'))
    expect(block.textContent).toContain(t('musician.product.kind.TICKETS'))
    expect(block.textContent).toContain('2013')
  })

  it('shows the works in blocks by type (D-140)', async () => {
    serve(FULL)
    renderPage(FULL.slug)
    expect((await screen.findByTestId('musician-materials')).textContent).toContain(t('musician.works.ALBUM'))
  })

  it('a painter: «Художниця», «Твори й матеріали» with her paintings as pictures in their block (D-139, D-140)', async () => {
    const m = painter as Musician
    serve(m)
    renderPage(m.slug)
    expect((await screen.findByTestId('musician-kind')).textContent).toBe('Художниця · 1931–2004')
    const block = await screen.findByTestId('musician-materials')
    expect(within(block).getByRole('heading', { level: 2 }).textContent).toBe(t('musician.materialsOther'))
    const paintings = within(block).getByTestId('works-PAINTING')
    expect(within(paintings).getByRole('heading').textContent).toBe(t('musician.works.PAINTING'))
    expect(within(paintings).getAllByRole('img')).toHaveLength(4)
    expect(within(paintings).getByRole('img', { name: t('musician.workImage', { title: 'Яблуневий сад' }) })).toBeTruthy()
    expect(within(block).getByTestId('works-EXHIBITION').textContent).toContain('Персональна виставка у Львові · 1989')
    expect(within(block).queryByText(t('musician.noAudio'))).toBeNull()
  })

  it('an artist of another discipline without works reads of works and pictures, not songs', async () => {
    const m = bare as Musician
    serve(m)
    renderPage(m.slug)
    const notice = await screen.findByTestId('musician-no-works')
    expect(notice.textContent).toContain(t('musician.noWorks.textOther'))
    expect((await screen.findByTestId('musician-kind')).textContent).toBe('Художниця · 1911–1983')
  })

  it('shows four videos and the rest after "show more"', async () => {
    const ids = ['dQw4w9WgXcQ', '9bZkp7q19f0', 'kJQP7kiw5Fk', 'aaaaaaaaaaa', 'bbbbbbbbbbb', 'ccccccccccc']
    serve({ ...FULL, materials: { ...FULL.materials, videos: ids.map((youtubeId, i) => ({ youtubeId, title: `Відео ${i + 1}` })) } })
    renderPage(FULL.slug)
    const block = await screen.findByTestId('musician-youtube')
    expect(within(block).getAllByRole('button', { name: /Дивитися відео/ })).toHaveLength(4)
    fireEvent.click(within(block).getByRole('button', { name: t('musician.videos.showMore', { count: 2 }) }))
    expect(within(block).getAllByRole('button', { name: /Дивитися відео/ })).toHaveLength(6)
    expect(within(block).queryByRole('button', { name: /Показати ще/ })).toBeNull()
  })

  it('renders without images', async () => {
    serve(NO_IMAGES)
    renderPage(NO_IMAGES.slug)
    expect(await screen.findByTestId('musician-name')).toBeTruthy()
    expect(screen.queryByRole('img')).toBeNull()
    expect(screen.queryByTestId('photo-credit')).toBeNull()
    expect(screen.getByTestId('musician-image')).toBeTruthy() // the monogram placeholder keeps the layout
    expect(screen.getByTestId('text-source').textContent).toContain('CC BY-SA 4.0')
  })

  it('without any works shows the «Роботи не знайдено» notice instead of the music and materials cards', async () => {
    serve(NO_IMAGES) // no fragment, no materials, no channel, no video or music links
    renderPage(NO_IMAGES.slug)
    const notice = await screen.findByTestId('musician-no-works')
    expect(within(notice).getByRole('heading', { name: t('musician.noWorks.title') })).toBeTruthy()
    expect(notice.textContent).toContain(t('musician.noWorks.text'))
    expect(within(notice).getByRole('link', { name: t('musician.noWorks.cta') }).getAttribute('href')).toBe('/suggest')
    expect(notice.classList.contains('n-card')).toBe(true)
    expect(screen.queryByTestId('musician-materials')).toBeNull()
    expect(screen.queryByTestId('musician-music')).toBeNull()
    expect(screen.queryByText(t('musician.noAudio'))).toBeNull()
  })

  it('any single work keeps the music and materials cards and no notice', async () => {
    const bare: Musician = { ...NO_IMAGES, hasAudio: false, youtubeChannelUrl: null, links: [], materials: { clips: [], works: [], videos: [], music: [] } }
    for (const m of [
      { ...bare, hasAudio: true },
      { ...bare, materials: { ...bare.materials, works: [{ title: 'Земля', type: 'ALBUM' as const }] } },
      { ...bare, youtubeChannelUrl: 'https://www.youtube.com/@example' },
    ]) {
      serve(m)
      const { unmount } = renderPage(m.slug)
      expect(await screen.findByTestId('musician-materials')).toBeTruthy()
      expect(screen.queryByTestId('musician-no-works')).toBeNull()
      unmount()
    }
  })

  it('opens external links in a new tab and drops unsafe urls', async () => {
    serve({
      ...FULL,
      links: [
        { platform: 'SPOTIFY', group: 'MUSIC', url: 'https://open.spotify.com/artist/1' },
        { platform: 'OTHER', group: 'MUSIC', url: 'javascript:alert(1)' },
        { platform: 'OTHER', group: 'SOCIAL', url: 'data:text/html,x' },
      ],
    })
    renderPage(FULL.slug)
    const block = await screen.findByTestId('musician-music-links')
    const links = within(block).getAllByRole('link')
    expect(links).toHaveLength(1)
    expect(links[0].getAttribute('target')).toBe('_blank')
    expect(links[0].getAttribute('rel')).toBe('noopener noreferrer')
    expect(document.querySelector('a[href^="javascript"], a[href^="data"]')).toBeNull()
  })

  it('loads the YouTube iframe only after the click', async () => {
    serve(FULL)
    renderPage(FULL.slug)
    const block = await screen.findByTestId('musician-youtube')
    expect(block.querySelector('iframe')).toBeNull()
    fireEvent.click(within(block).getByRole('button', { name: t('musician.playVideo', { title: 'Не вдавайся у відчай' }) }))
    expect(block.querySelector('iframe')?.getAttribute('src')).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ')
  })

  it('loads no music iframe before a click, then exactly the Spotify player', async () => {
    serve(DEMO)
    renderPage(DEMO.slug)
    const section = await screen.findByRole('region', { name: t('musician.music.title') })
    expect(document.querySelector('iframe')).toBeNull()
    fireEvent.click(within(section).getByRole('button', { name: t('musician.music.load', { provider: t('musician.music.provider.SPOTIFY') }) }))
    const frames = section.querySelectorAll('iframe')
    expect(frames).toHaveLength(1)
    expect(frames[0].getAttribute('src')).toBe('https://open.spotify.com/embed/artist/6NTzEgUmN1PIBIYEHhf1kS')
    expect(frames[0].getAttribute('title')).toBeTruthy()
    expect(frames[0].getAttribute('referrerpolicy')).toBe('strict-origin-when-cross-origin')
  })

  it('shows only the link for an embed with an invalid id', async () => {
    const bad = { provider: 'SPOTIFY', kind: 'TRACK', externalId: 'javascript:alert(1)', title: 'Погане', url: 'https://open.spotify.com/track/x' } as const
    serve({ ...DEMO, materials: { ...DEMO.materials, music: [bad] } })
    renderPage(DEMO.slug)
    const section = await screen.findByRole('region', { name: t('musician.music.title') })
    expect(within(section).queryByRole('button')).toBeNull()
    expect(section.querySelector('iframe')).toBeNull()
    expect(within(section).getByRole('link', { name: t('musician.music.open', { provider: t('musician.music.provider.SPOTIFY') }) }).getAttribute('href')).toBe(bad.url)
  })

  it('links to the map with the musician slug', async () => {
    serve(FULL)
    renderPage(FULL.slug)
    expect((await screen.findByRole('link', { name: t('musician.showOnMap') })).getAttribute('href')).toBe('/?musician=okean-elzy')
  })

  it('every tap on the heart adds one like at once and shows the burst', async () => {
    serve(FULL)
    renderPage(FULL.slug)
    const button = await screen.findByTestId('like-button')
    for (let i = 0; i < 3; i++) fireEvent.click(button)
    expect(screen.getByTestId('likes-count').textContent).toMatch(/5\s?316/)
    expect(button.querySelectorAll('[data-burst]').length).toBeGreaterThan(0)
  })

  it('shows not found with a link to the map for an unknown slug', async () => {
    renderPage('no-such-musician')
    expect(await screen.findByText(t('errors.notFound'))).toBeTruthy()
    expect(screen.getByRole('link', { name: t('errors.backToMap') }).getAttribute('href')).toBe('/')
  })

  it('says the page is loading while the musician loads', async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    server.use(
      http.get(`${API_BASE}/musicians/${FULL.slug}`, async () => {
        await gate
        return HttpResponse.json(FULL)
      }),
    )
    renderPage(FULL.slug)
    expect((await screen.findByRole('status')).textContent).toBe(t('common.loading'))
    release()
    await screen.findByTestId('musician-name')
    expect(screen.queryByText(t('common.loading'))).toBeNull()
  })

  it('a failed load says what happened and retry loads the page', async () => {
    let fail = true
    server.use(
      http.get(`${API_BASE}/musicians/${FULL.slug}`, () => (fail ? HttpResponse.error() : HttpResponse.json(FULL))),
    )
    renderPage(FULL.slug)
    expect((await screen.findByRole('alert')).textContent).toContain(t('errors.network'))
    fail = false
    fireEvent.click(screen.getByRole('button', { name: t('errors.retry') }))
    expect(await screen.findByTestId('musician-name')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
