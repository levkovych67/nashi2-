import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { delay, http, HttpResponse } from 'msw'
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
import midnyi from '../../../contracts/fixtures/musicians/midnyi-papir.json'
import tykha from '../../../contracts/fixtures/musicians/tykha-liniia.json'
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
    for (const id of ['musician-tagline', 'musician-summary', 'musician-image', 'musician-materials', 'musician-social-links', 'musician-platform-links', 'musician-youtube', 'musician-origin', 'like-button', 'likes-count']) {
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

  it('titles the page with the brand alone while the musician loads, and has no description', async () => {
    server.use(http.get(`${API_BASE}/musicians/${FULL.slug}`, async () => (await delay('infinite'), HttpResponse.json(FULL))))
    renderPage(FULL.slug)
    expect(await screen.findByTestId('page-loading')).toBeTruthy()
    expect(document.title).toBe('Наші')
    expect(document.head.querySelector('meta[name="description"]')).toBeNull()
  })

  it('keeps the brand title when the load fails with something other than 404', async () => {
    server.use(http.get(`${API_BASE}/musicians/${FULL.slug}`, () => HttpResponse.json({ status: 500 }, { status: 500 })))
    renderPage(FULL.slug)
    expect(await screen.findByTestId('page-error')).toBeTruthy()
    expect(document.title).toBe('Наші')
    expect(document.head.querySelector('meta[name="robots"]')).toBeNull()
  })

  it('describes the page with the first non-blank of summary, description, tagline, else with the home description', async () => {
    const description = () => document.head.querySelector('meta[name="description"]')?.getAttribute('content')
    serve({ ...FULL, summary: '  ', description: 'Опис гурту', tagline: 'Слоган' })
    renderPage(FULL.slug)
    await waitFor(() => expect(description()).toBe('Опис гурту'))
    cleanup()

    serve({ ...FULL, summary: null, description: ' \u00A0 ', tagline: 'Слоган' })
    renderPage(FULL.slug)
    await waitFor(() => expect(description()).toBe('Слоган'))
    cleanup()

    serve({ ...FULL, summary: null, description: null, tagline: '' })
    renderPage(FULL.slug)
    await waitFor(() => expect(document.title).toBe('Океан Ельзи — Наші'))
    expect(description()).toBe('Інтерактивна карта українських митців за місцем походження: музиканти, художники, актори, письменники та інші.')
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
      youtubeChannelUrl: null,
      links: [
        { platform: 'SPOTIFY', group: 'MUSIC', url: 'https://open.spotify.com/artist/1' },
        { platform: 'OTHER', group: 'MUSIC', url: 'javascript:alert(1)' },
        { platform: 'OTHER', group: 'SOCIAL', url: 'data:text/html,x' },
      ],
    })
    renderPage(FULL.slug)
    const block = await screen.findByTestId('musician-platform-links')
    const links = within(block).getAllByRole('link')
    expect(links).toHaveLength(1)
    expect(screen.queryByTestId('musician-social-links')).toBeNull()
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

  it('has no player or «open on platform» buttons for the releases: their platforms are icons of the platform row (D-170)', async () => {
    serve(DEMO) // the fixture carries five music players (Spotify, Deezer, Apple Music, SoundCloud, Bandcamp)
    renderPage(DEMO.slug)
    const row = await screen.findByTestId('musician-platform-links')
    expect(screen.queryByTestId('musician-music')).toBeNull()
    expect(screen.queryByRole('region', { name: t('musician.music.title') })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Увімкнути плеєр/ })).toBeNull()
    expect(screen.queryByRole('link', { name: /^Відкрити в / })).toBeNull()
    expect(document.querySelector('iframe')).toBeNull()
    // the Bandcamp release has no artist link: its player's address stands for the platform
    expect(within(row).getByRole('link', { name: 'Bandcamp' }).getAttribute('href')).toBe('https://okeanelzy.bandcamp.com/album/demo')
    // Spotify has both an artist link and a player: one icon, the artist's page
    expect(within(row).getAllByRole('link', { name: 'Spotify' })).toHaveLength(1)
    expect(within(row).getByRole('link', { name: 'Spotify' }).getAttribute('href')).toBe('https://open.spotify.com/artist/6NTzEgUmN1PIBIYEHhf1kS')
  })

  it('the top of the profile reads kind, name, tagline, portrait, «Показати на карті» with the heart, social icons, platform icons, then the text (D-170)', async () => {
    serve(FULL)
    renderPage(FULL.slug)
    await screen.findByTestId('musician-name')
    expect(screen.getByTestId('musician-kind').textContent).toBe('Гурт · з 1994')
    const order = ['musician-kind', 'musician-name', 'musician-tagline', 'musician-image', 'musician-actions', 'musician-social-links', 'musician-platform-links', 'musician-summary'].map((id) => screen.getByTestId(id))
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING, `${order[i - 1].dataset.testid} before ${order[i].dataset.testid}`).toBeTruthy()
    }
    const actions = within(screen.getByTestId('musician-actions'))
    const [show, like] = [actions.getByRole('link', { name: t('musician.showOnMap') }), actions.getByTestId('like-button')]
    expect(show.compareDocumentPosition(like) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Океан Ельзи')
  })

  it('the social row has an icon for each social link the artist has, named by its platform, and no other', async () => {
    serve(FULL)
    renderPage(FULL.slug)
    const row = await screen.findByTestId('musician-social-links')
    expect(row.getAttribute('aria-label')).toBe(t('musician.links.SOCIAL'))
    const links = within(row).getAllByRole('link')
    expect(links.map((a) => a.getAttribute('aria-label'))).toEqual(['Instagram', 'Facebook', 'X', 'Вебсайт', 'Вікіпедія', 'discogs.com', 'last.fm'])
    expect(links.every((a) => a.textContent === '' && a.querySelector('svg[aria-hidden="true"]'))).toBe(true)
    expect(links.every((a) => a.getAttribute('target') === '_blank' && a.getAttribute('rel') === 'noopener noreferrer')).toBe(true)
    expect(within(row).getByRole('link', { name: 'Instagram' }).getAttribute('href')).toBe('https://www.instagram.com/okeanelzy_official/')
    expect(within(row).queryByRole('link', { name: 'TikTok' })).toBeNull()
    expect(within(row).queryByRole('link', { name: 'Telegram' })).toBeNull()
  })

  it('the platform row: one icon per platform the works are on, only those the artist has', async () => {
    serve(FULL)
    renderPage(FULL.slug)
    const row = await screen.findByTestId('musician-platform-links')
    expect(row.getAttribute('aria-label')).toBe(t('musician.listenOn'))
    expect(within(row).getAllByRole('link').map((a) => a.getAttribute('aria-label'))).toEqual(['Spotify', 'Apple Music', 'Deezer', 'SoundCloud', 'YouTube'])
    // the channel is the platform's icon now, not a link in the materials card
    expect(within(screen.getByTestId('musician-materials')).queryByRole('link', { name: t('musician.youtubeChannel') })).toBeNull()
  })

  it('an artist with only an Instagram: one social icon and no platform row', async () => {
    serve({ ...FULL, youtubeChannelUrl: null, links: [{ platform: 'INSTAGRAM', group: 'SOCIAL', url: 'https://www.instagram.com/someone/' }] })
    renderPage(FULL.slug)
    const row = await screen.findByTestId('musician-social-links')
    expect(within(row).getAllByRole('link').map((a) => a.getAttribute('aria-label'))).toEqual(['Instagram'])
    expect(screen.queryByTestId('musician-platform-links')).toBeNull()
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

  it('the heart is a round button with the count inside, named «Подобається, <count>», without a «Подобається» text', async () => {
    serve(FULL)
    renderPage(FULL.slug)
    const button = await screen.findByRole('button', { name: /^Подобається, 5\s313$/ })
    expect(button).toBe(screen.getByTestId('like-button'))
    expect(button.contains(screen.getByTestId('likes-count'))).toBe(true)
    expect(button.textContent).toMatch(/^5\s313$/) // the heart is an icon, the "+1"s come with taps
    expect(button.querySelector('.n-icon--heart')).toBeTruthy()
    expect(screen.queryByText(t('musician.likeLabel'))).toBeNull()
    fireEvent.click(button)
    expect(button.getAttribute('aria-label')).toMatch(/^Подобається, 5\s314$/)
    expect(screen.getByTestId('likes-count').textContent).toMatch(/^5\s314$/)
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

describe('MusicianPage: a profile people suggested (D-165, D-170)', () => {
  const SELF = midnyi as Musician
  const OTHER = tykha as Musician

  it('says who suggested it under the icon rows; a scraped profile says nothing', async () => {
    serve(SELF)
    renderPage(SELF.slug)
    expect((await screen.findByTestId('musician-submitted')).textContent).toBe(t('musician.submitted.SELF'))
    cleanup()
    serve(OTHER)
    renderPage(OTHER.slug)
    expect((await screen.findByTestId('musician-submitted')).textContent).toBe(t('musician.submitted.OTHER'))
    cleanup()
    serve({ ...OTHER, submittedBy: null })
    renderPage(OTHER.slug)
    expect((await screen.findByTestId('musician-submitted')).textContent).toBe(t('musician.submitted.unknown'))
    cleanup()
    serve(FULL)
    renderPage(FULL.slug)
    await screen.findByTestId('musician-name')
    expect(screen.queryByTestId('musician-submitted')).toBeNull()
  })

  it('the line comes after the platform icons and before the biography (the order of D-170)', async () => {
    serve({ ...SELF, links: FULL.links })
    renderPage(SELF.slug)
    const line = await screen.findByTestId('musician-submitted')
    const after = (a: Node, b: Node) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
    expect(after(screen.getByTestId('like-button'), line)).toBe(true)
    expect(after(screen.getByTestId('musician-social-links'), line)).toBe(true)
    expect(after(screen.getByTestId('musician-platform-links'), line)).toBe(true)
    expect(after(line, screen.getByTestId('musician-summary'))).toBe(true)
  })

  it('an uploaded picture is a figure captioned by who gave it, without a licence', async () => {
    serve(SELF)
    renderPage(SELF.slug)
    const album = await screen.findByTestId('works-ALBUM')
    expect(within(album).getByRole('img', { name: t('musician.workImage', { title: 'Мідний папір (EP)' }) })).toBeTruthy()
    expect(within(album).getByTestId('work-credit').textContent).toBe(t('musician.workUploaded.SELF'))
    cleanup()
    serve(OTHER)
    renderPage(OTHER.slug)
    const piece = await screen.findByTestId('works-COMPOSITION')
    expect(within(piece).getByTestId('work-credit').textContent).toBe(t('musician.workUploaded.OTHER'))
    expect(within(piece).queryByTestId('work-play')).toBeNull()
  })

  it('▶ of a work with its own track plays that clip (the fragment API asked past the others) and ■ stops it', async () => {
    let state: EngineState = { status: 'idle', musicianId: null, clipId: null }
    const subs = new Set<(s: EngineState) => void>()
    const set = (s: EngineState) => ((state = s), subs.forEach((l) => l(s)))
    const clips: string[] = []
    const engine: AudioEngine = {
      async play(id, f) {
        clips.push(f.clipId)
        set({ status: 'playing', musicianId: id, clipId: f.clipId })
      },
      unlock: async () => true,
      stop: () => set({ status: 'idle', musicianId: null, clipId: null }),
      getState: () => state,
      subscribe: (l) => (subs.add(l), () => subs.delete(l)),
    }
    renderPage(SELF.slug, engine) // the default mock: `exclude` gives the next clip of the artist
    const songs = await screen.findByTestId('works-SONG')
    const buttons = within(songs).getAllByTestId('work-play')
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual([
      t('musician.workPlay', { title: 'Демоетюд 3' }),
      t('musician.workPlay', { title: 'Демоетюд 4' }),
    ])
    // the album has a cover but no track: no ▶
    expect(within(screen.getByTestId('works-ALBUM')).queryByTestId('work-play')).toBeNull()
    fireEvent.click(buttons[1])
    await waitFor(() => expect(clips).toEqual(['c_6c616a827657ce10c9bfa3b4_2']))
    const stopButton = await within(songs).findByRole('button', { name: t('musician.workStop', { title: 'Демоетюд 4' }) })
    expect(within(songs).getByRole('button', { name: t('musician.workPlay', { title: 'Демоетюд 3' }) })).toBeTruthy()
    fireEvent.click(stopButton)
    await waitFor(() => expect(state.status).toBe('idle'))
    expect(within(songs).getByRole('button', { name: t('musician.workPlay', { title: 'Демоетюд 4' }) })).toBeTruthy()
  })
})
