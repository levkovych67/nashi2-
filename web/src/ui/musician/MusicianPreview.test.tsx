import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { useState } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { API_BASE } from '../../api/client'
import { server } from '../../api/mocks/node'
import type { components } from '../../api/types.gen'
import { AudioEngineContext } from '../../core/audio/AudioRoot'
import type { AudioEngine, EngineState } from '../../core/audio/engine'
import { DesignContext, loadDesignConfig } from '../../core/design/config'
import { CopyContext, createCopy } from '../../core/i18n/copy'
import { LikesRoot } from '../../core/likes/LikesRoot'
import decisions from '../../design/decisions.json'
import okean from '../../../../contracts/fixtures/musicians/okean-elzy.json'
import noWorks from '../../../../contracts/fixtures/musicians/999.json'
import { UNPLACED } from '../../api/mocks/unplaced'
import { MusicianPreview, type PreviewTarget } from './MusicianPreview'

type Musician = components['schemas']['MusicianDetails']
type MapPin = components['schemas']['MapPin']
type DecisionsFile = Parameters<typeof loadDesignConfig>[0]

const t = createCopy({})
const MUSICIAN = okean as Musician
const NO_WORKS = noWorks as Musician
const pinOf = (m: Musician, over: Partial<MapPin> = {}): MapPin => ({
  id: m.id, slug: m.slug, name: m.name, kind: m.kind, lat: 49.84, lon: 24.03, region: 'LVIV', placeId: 'Q36036', hasAudio: m.hasAudio, hasTrack: false, disciplines: m.disciplines, ...over,
})
const PIN = pinOf(MUSICIAN, { thumbUrl: 'https://img.example/okean-t.jpg' })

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

/** A pin (the trigger) that opens the window, as the map does; closing the window unmounts it. */
function Harness({ target, onClose, onShowOnMap }: { target: PreviewTarget; onClose(): void; onShowOnMap?(): void }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" data-testid="trigger" onClick={() => setOpen(true)}>
        {target.name ?? target.slug}
      </button>
      {open && (
        <MusicianPreview
          target={target}
          onShowOnMap={onShowOnMap}
          onClose={() => {
            onClose()
            setOpen(false)
          }}
        />
      )}
    </>
  )
}

let app: HTMLElement

/** Opens the window for `target`; `noPin` opens it as the map does for a musician without a pin (no «Показати на карті»). */
function open(target: PreviewTarget, { engine = fakeEngine().engine, onClose = vi.fn(), onShowOnMap = vi.fn(), noPin = false } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      {/* the approved decisions: musician.preview = FLOATING_CARD */}
      <DesignContext.Provider value={loadDesignConfig(decisions as DecisionsFile)}>
        <CopyContext.Provider value={t}>
          <AudioEngineContext.Provider value={engine}>
            <LikesRoot>
              <MemoryRouter>
                <Harness target={target} onClose={onClose} onShowOnMap={noPin ? undefined : onShowOnMap} />
              </MemoryRouter>
            </LikesRoot>
          </AudioEngineContext.Provider>
        </CopyContext.Provider>
      </DesignContext.Provider>
    </QueryClientProvider>,
    { container: app.appendChild(document.createElement('div')) },
  )
  const trigger = screen.getByTestId('trigger')
  trigger.focus()
  fireEvent.click(trigger)
  return { trigger, onClose, onShowOnMap, dialog: screen.getByRole('dialog') }
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  app = document.body.appendChild(document.createElement('div'))
  app.id = 'root'
})
afterEach(() => {
  cleanup()
  app.remove()
  vi.restoreAllMocks()
})

describe('MusicianPreview (FLOATING_CARD: the profile window)', () => {
  it('is a modal dialog labelled by the name, over the app, with the full profile', async () => {
    serve(MUSICIAN)
    const { dialog } = open(PIN)
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(dialog.dataset.testid).toBe('musician-preview')
    expect(app.contains(dialog)).toBe(false) // portalled out of the app, which goes inert
    expect(screen.getByRole('dialog', { name: 'Океан Ельзи' })).toBe(dialog)
    await within(dialog).findByTestId('musician-biography')
    for (const id of ['musician-name', 'musician-image', 'musician-actions', 'musician-social-links', 'musician-platform-links', 'musician-origin', 'musician-materials', 'musician-projects', 'musician-products', 'like-button', 'audio-player']) {
      expect(within(dialog).getByTestId(id), id).toBeTruthy()
    }
    expect(screen.getByRole('dialog', { name: 'Океан Ельзи' })).toBe(dialog) // now labelled by the profile's heading
    await waitFor(() => expect(within(dialog).getByTestId('likes-count').textContent).toMatch(/5\s?313/))
  })

  it('has no «Відкрити профіль» and no text close button: only the round ×', async () => {
    serve(MUSICIAN)
    const { dialog } = open(PIN)
    await within(dialog).findByTestId('musician-biography')
    expect(within(dialog).queryByText('Відкрити профіль')).toBeNull()
    expect(within(dialog).queryByText(t('common.close'))).toBeNull()
    const close = within(dialog).getByRole('button', { name: t('common.close') })
    expect(close.textContent).toBe('')
    expect(close.querySelector('svg')).toBeTruthy()
  })

  it('shows the pin and a loading state at once, then the details', async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    server.use(
      http.get(`${API_BASE}/musicians/${MUSICIAN.slug}`, async () => {
        await gate
        return HttpResponse.json(MUSICIAN)
      }),
    )
    const { dialog } = open(PIN)
    expect(within(dialog).getByRole('heading', { name: 'Океан Ельзи' })).toBeTruthy()
    expect(within(dialog).getByTestId('preview-photo').querySelector('img')?.getAttribute('src')).toBe(PIN.thumbUrl)
    expect(within(dialog).getByRole('status').textContent).toBe(t('common.loading'))
    release()
    expect(await within(dialog).findByTestId('musician-biography')).toBeTruthy()
    expect(within(dialog).queryByTestId('preview-loading')).toBeNull()
  })

  it('falls back to the initials without a pin photo while loading', () => {
    server.use(http.get(`${API_BASE}/musicians/${MUSICIAN.slug}`, () => new Promise<never>(() => {})))
    const { dialog } = open({ ...PIN, thumbUrl: undefined })
    const photo = within(dialog).getByTestId('preview-photo')
    expect(photo.querySelector('img')).toBeNull()
    expect(photo.textContent).toBe('ОЕ')
  })

  it('a failed load says what happened and retry loads the profile', async () => {
    let fail = true
    server.use(http.get(`${API_BASE}/musicians/${MUSICIAN.slug}`, () => (fail ? HttpResponse.error() : HttpResponse.json(MUSICIAN))))
    const { dialog } = open(PIN)
    expect((await within(dialog).findByRole('alert')).textContent).toContain(t('errors.network'))
    fail = false
    fireEvent.click(within(dialog).getByRole('button', { name: t('errors.retry') }))
    expect(await within(dialog).findByTestId('musician-biography')).toBeTruthy()
  })

  it('a musician the server does not know says not found, without a retry', async () => {
    const { dialog } = open(pinOf(MUSICIAN, { slug: 'no-such-musician' }))
    expect((await within(dialog).findByRole('alert')).textContent).toContain(t('errors.notFound'))
    expect(within(dialog).queryByRole('button', { name: t('errors.retry') })).toBeNull()
  })

  it('takes focus, keeps the app behind inert and still, and gives focus back to the pin on close', async () => {
    serve(MUSICIAN)
    const { dialog, trigger } = open(PIN)
    expect(document.activeElement).toBe(dialog)
    expect(app.hasAttribute('inert')).toBe(true)
    expect(document.body.style.overflow).toBe('hidden')
    fireEvent.click(within(dialog).getByRole('button', { name: t('common.close') }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(app.hasAttribute('inert')).toBe(false)
    expect(document.body.style.overflow).toBe('')
    expect(document.activeElement).toBe(trigger)
  })

  it('gives focus to the musician\'s pin when nothing had it (a click on a map marker does not focus it)', () => {
    serve(MUSICIAN)
    const marker = app.appendChild(document.createElement('button'))
    marker.dataset.slug = MUSICIAN.slug
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <DesignContext.Provider value={loadDesignConfig(decisions as DecisionsFile)}>
          <CopyContext.Provider value={t}>
            <MemoryRouter>
              <MusicianPreview target={PIN} onClose={() => {}} onShowOnMap={() => {}} />
            </MemoryRouter>
          </CopyContext.Provider>
        </DesignContext.Provider>
      </QueryClientProvider>,
      { container: app.appendChild(document.createElement('div')) },
    )
    expect(document.activeElement).toBe(screen.getByRole('dialog'))
    cleanup()
    expect(document.activeElement).toBe(marker)
  })

  it('traps Tab inside: from the last control to the first and back', async () => {
    serve(MUSICIAN)
    const { dialog } = open(PIN)
    await within(dialog).findByTestId('musician-biography')
    const focusable = [...dialog.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')]
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    expect(first.getAttribute('aria-label')).toBe(t('common.close')) // the × comes first
    last.focus()
    fireEvent.keyDown(last, { key: 'Tab' })
    expect(document.activeElement).toBe(first)
    fireEvent.keyDown(first, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(last)
    dialog.focus() // the window itself (on open): Shift+Tab goes to the last control
    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(last)
  })

  it.each([
    ['the ×', (dialog: HTMLElement) => fireEvent.click(within(dialog).getByRole('button', { name: t('common.close') }))],
    ['Escape', () => fireEvent.keyDown(document, { key: 'Escape' })],
    ['a click on the backdrop', () => fireEvent.click(screen.getByTestId('dialog-backdrop'))],
  ])('closes with %s', (_, act) => {
    serve(MUSICIAN)
    const { dialog, onClose } = open(PIN)
    act(dialog)
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('a click inside the window does not close it', async () => {
    serve(MUSICIAN)
    const { dialog, onClose } = open(PIN)
    fireEvent.click(await within(dialog).findByTestId('musician-biography'))
    fireEvent.click(dialog)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('«Показати на карті» closes the window and hands the pin to the map instead of navigating', async () => {
    serve(MUSICIAN)
    const { dialog, onClose, onShowOnMap } = open(PIN)
    const show = await within(dialog).findByRole('button', { name: t('musician.showOnMap') })
    expect(within(dialog).queryByRole('link', { name: t('musician.showOnMap') })).toBeNull()
    fireEvent.click(show)
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onShowOnMap).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('opens for a musician without a pin by its slug alone: the status names it until the name comes; no «Показати на карті»', async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    server.use(
      http.get(`${API_BASE}/musicians/${MUSICIAN.slug}`, async () => {
        await gate
        return HttpResponse.json(MUSICIAN)
      }),
    )
    // the details even have an origin, but the map has no pin to show
    const { dialog, onShowOnMap } = open({ slug: MUSICIAN.slug }, { noPin: true })
    expect(screen.getByRole('dialog', { name: t('common.loading') })).toBe(dialog)
    expect(within(dialog).getByTestId('preview-photo').textContent).toBe('')
    expect(within(dialog).queryByRole('heading')).toBeNull()
    release()
    await within(dialog).findByTestId('musician-biography')
    expect(screen.getByRole('dialog', { name: 'Океан Ельзи' })).toBe(dialog)
    expect(within(dialog).queryByRole('button', { name: t('musician.showOnMap') })).toBeNull()
    expect(within(dialog).queryByRole('link', { name: t('musician.showOnMap') })).toBeNull()
    expect(onShowOnMap).not.toHaveBeenCalled()
  })

  it('a musician without a pin and without an origin shows its profile', async () => {
    const [kalush] = UNPLACED
    serve(kalush)
    const { dialog } = open({ slug: kalush.slug, name: kalush.name, kind: kalush.kind }, { noPin: true })
    expect(within(dialog).getByRole('heading', { name: 'Kalush' })).toBeTruthy()
    await within(dialog).findByTestId('musician-name')
    expect(screen.getByRole('dialog', { name: 'Kalush' })).toBe(dialog)
    expect(within(dialog).queryByText(t('musician.showOnMap'))).toBeNull()
  })

  it('an unknown slug alone: the window says not found and is named by it', async () => {
    const { dialog } = open({ slug: 'no-such-musician' }, { noPin: true })
    expect((await within(dialog).findByRole('alert')).textContent).toContain(t('errors.notFound'))
    expect(screen.getByRole('dialog', { name: t('errors.notFound') })).toBe(dialog)
  })

  it('without a trigger or a pin, focus goes back to «Останні» in the top bar on close', () => {
    serve(UNPLACED[0])
    const recent = app.appendChild(document.createElement('button'))
    recent.className = 'n-topbar__recent'
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <DesignContext.Provider value={loadDesignConfig(decisions as DecisionsFile)}>
          <CopyContext.Provider value={t}>
            <MemoryRouter>
              <MusicianPreview target={{ slug: UNPLACED[0].slug }} onClose={() => {}} />
            </MemoryRouter>
          </CopyContext.Provider>
        </DesignContext.Provider>
      </QueryClientProvider>,
      { container: app.appendChild(document.createElement('div')) },
    )
    expect(document.activeElement).toBe(screen.getByRole('dialog'))
    expect(() => cleanup()).not.toThrow()
    expect(document.activeElement).toBe(recent)
  })

  it('plays the fragment from the window and shows its title and source', async () => {
    serve(MUSICIAN)
    const { engine, plays } = fakeEngine()
    const { dialog } = open(PIN, { engine })
    fireEvent.click(await within(dialog).findByRole('button', { name: t('preview.play') }))
    await waitFor(() => expect(plays).toEqual([MUSICIAN.id]))
    expect(await within(dialog).findByText('Тестове джерело звуку')).toBeTruthy()
  })

  it('without any works shows the «Роботи не знайдено» notice in place of music and materials', async () => {
    serve(NO_WORKS)
    const { dialog } = open(pinOf(NO_WORKS))
    const notice = await within(dialog).findByTestId('musician-no-works')
    expect(within(notice).getByRole('link', { name: t('musician.noWorks.cta') }).getAttribute('href')).toBe('/suggest')
    expect(within(dialog).queryByTestId('musician-materials')).toBeNull()
    expect(within(dialog).queryByTestId('musician-music')).toBeNull()
  })
})
