import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { API_BASE } from '../../api/client'
import { server } from '../../api/mocks/node'
import { UPDATES } from '../../content/updates'
import { SEEN_KEY } from '../../core/recent/recent'
import { registerSuggestClose } from '../suggest/suggestClose'
import { TopBarMenu } from './variants/TopBarMenu'
import type { components } from '../../api/types.gen'
import { socialLinks, workPlatformLinks } from '../../core/musician/platforms'
import dakhabrakha from '../../../../contracts/fixtures/musicians/dakhabrakha.json'
import noLinks from '../../../../contracts/fixtures/musicians/andrii-lytvynenko.json'

function Where() {
  const { pathname, search } = useLocation()
  return <output data-testid="where">{pathname + search}</output>
}

function renderBar(path = '/') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <TopBarMenu />
        <Routes>
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const recentButton = () => screen.getByTestId('recent-open')
const panel = () => screen.getByRole('dialog', { name: 'Останні додані' })

beforeEach(() => {
  // only the date: MSW and React Query keep their real timers
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 30, 12))
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  window.localStorage.clear()
})

describe('TopBarMenu', () => {
  it('«Останні» is a round icon button named by aria-label and title, with no visible text', () => {
    renderBar()
    const button = recentButton()
    expect(button.getAttribute('aria-label')).toBe('Останні — є нове')
    expect(button.getAttribute('title')).toBe('Останні — є нове')
    expect(button.textContent).toBe('')
    expect(button.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
    expect(button.classList.contains('n-button--icon')).toBe(true)
  })

  it('«+» opens the suggestion window over the map, keeping the map’s filters; it is «−» while the window is open (D-122)', () => {
    renderBar('/?region=LVIV')
    const plus = screen.getByTestId('suggest-open')
    expect(plus.getAttribute('href')).toBe('/suggest?region=LVIV')
    expect(plus.getAttribute('aria-label')).toBe('Запропонувати митця')
    expect(plus.getAttribute('aria-expanded')).toBe('false')
    expect(plus.dataset.open).toBeUndefined()
    // two strokes; the vertical one is the one that turns
    expect(plus.querySelectorAll('svg path')).toHaveLength(2)
    expect(plus.querySelector('.n-plus__v')).not.toBeNull()
    fireEvent.click(plus)
    expect(screen.getByTestId('where').textContent).toBe('/suggest?region=LVIV')
    const minus = screen.getByTestId('suggest-open')
    expect(minus).toBe(plus) // the same element, so its stroke can turn
    expect(minus.getAttribute('aria-label')).toBe('Закрити пропозицію')
    expect(minus.getAttribute('title')).toBe('Закрити пропозицію')
    expect(minus.getAttribute('aria-expanded')).toBe('true')
    expect(minus.getAttribute('aria-controls')).toBe('suggest-window')
    expect(minus.dataset.open).toBe('true')
  })

  it('«−» asks the open window to close, the way × does; with no window it goes to the map', () => {
    const close = vi.fn()
    const unregister = registerSuggestClose(close)
    renderBar('/suggest')
    fireEvent.click(screen.getByTestId('suggest-open'))
    expect(close).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('where').textContent).toBe('/suggest')
    unregister()
    fireEvent.click(screen.getByTestId('suggest-open'))
    expect(screen.getByTestId('where').textContent).toBe('/')
  })

  it('from another page «+» opens the window without carrying that page’s address', () => {
    renderBar('/about')
    expect(screen.getByTestId('suggest-open').getAttribute('href')).toBe('/suggest')
  })

  it('has no menu: no «Меню» button and no list of sections; the logo goes to the map (D-121)', () => {
    renderBar()
    expect(screen.queryByTestId('menu-open')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Меню' })).toBeNull()
    expect(screen.queryByRole('navigation')).toBeNull()
    expect(screen.getByRole('link', { name: 'Наші' }).getAttribute('href')).toBe('/')
  })

  it('suggesting a musician is its own round «+» before the bell, named by its label (D-118)', () => {
    renderBar()
    const plus = screen.getByRole('link', { name: 'Запропонувати митця' })
    expect(plus.getAttribute('href')).toBe('/suggest')
    expect(plus.getAttribute('title')).toBe('Запропонувати митця')
    expect(plus.classList.contains('n-button--icon')).toBe(true)
    expect(plus.textContent).toBe('')
    expect(plus.compareDocumentPosition(screen.getByTestId('recent-open')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getAllByRole('link', { name: 'Запропонувати митця' })).toHaveLength(1)
  })

  it('the right side is the «+», the bell and the slot, which starts at Цибуля and has no bell of its own (D-121)', () => {
    renderBar()
    const slot = screen.getByTestId('nav-slot')
    const actions = slot.parentElement!
    const plus = screen.getByTestId('suggest-open')
    const part = (el: Element) => (el === plus ? 'plus' : el.contains(recentButton()) ? 'bell' : el === slot ? 'slot' : el.tagName)
    expect([...actions.children].map(part)).toEqual(['plus', 'bell', 'slot'])
    expect(slot.dataset.phase).toBe('tsybulia')
    expect(slot.querySelector('[data-slot="news"]')).toBeNull()
    expect(slot.querySelector('[data-slot="about"]')?.getAttribute('href')).toBe('/about')
  })
})

describe('«Останні»', () => {
  it('a first visit: the dot and «Останні — є нове»; opening shows the heading, the news and the new musicians', async () => {
    renderBar()
    const button = recentButton()
    expect(button.getAttribute('aria-label')).toBe('Останні — є нове')
    expect(button.querySelector('.n-topbar__dot')?.getAttribute('aria-hidden')).toBe('true')
    fireEvent.click(button)
    const card = panel()
    expect(document.activeElement).toBe(card)
    for (const u of UPDATES) expect(within(card).getByText(u.title)).toBeTruthy()
    expect(within(card).getAllByText('30 листопада').length).toBeGreaterThanOrEqual(UPDATES.length)
    await waitFor(() => expect(within(card).getAllByTestId('recent-musician')).toHaveLength(10))
    // a musician row: the day it came, its name and «Гурт · Київ»-like subtitle
    expect(within(card).getAllByTestId('recent-musician')[0].textContent).toMatch(/28 листопада.+(Гурт|Виконавець)( · .+)?$/)
    expect(within(card).getAllByRole('listitem')).toHaveLength(UPDATES.length + 10)
  })

  it('opening marks everything read: the dot goes and seenAt is stored', async () => {
    renderBar()
    fireEvent.click(recentButton())
    await waitFor(() => expect(within(panel()).getAllByTestId('recent-musician')).toHaveLength(10))
    await waitFor(() => expect(recentButton().getAttribute('aria-label')).toBe('Останні'))
    expect(recentButton().querySelector('.n-topbar__dot')).toBeNull()
    expect(window.localStorage.getItem(SEEN_KEY)).toBe(new Date(2026, 10, 30, 12).toISOString())
  })

  it('nothing new since the last opening: no dot', async () => {
    window.localStorage.setItem(SEEN_KEY, new Date(2026, 10, 30, 11).toISOString())
    renderBar()
    expect(recentButton().getAttribute('aria-label')).toBe('Останні')
    await act(() => new Promise((r) => setTimeout(r, 50)))
    expect(recentButton().getAttribute('aria-label')).toBe('Останні')
  })

  it('× and Escape close it and give the focus back to «Останні»', () => {
    renderBar()
    fireEvent.click(recentButton())
    fireEvent.click(within(panel()).getByRole('button', { name: 'Закрити' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(recentButton())
    fireEvent.click(recentButton())
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(recentButton())
  })

  it('a click outside closes it', () => {
    renderBar()
    fireEvent.click(recentButton())
    fireEvent.pointerDown(screen.getByTestId('where'))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('«Останні» lays the blurred scrim over the page below the bar; a press on it closes the panel', () => {
    const button = recentButton
    renderBar()
    expect(screen.queryByTestId('topbar-scrim')).toBeNull()
    fireEvent.click(button())
    const scrim = screen.getByTestId('topbar-scrim')
    expect(scrim.getAttribute('aria-hidden')).toBe('true')
    // a sibling of the bar, not inside it (a backdrop-filter inside the bar's own would only blur the bar)
    expect(scrim.closest('.n-topbar')).toBeNull()
    fireEvent.pointerDown(scrim)
    expect(button().getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByTestId('topbar-scrim')).toBeNull()
  })

  it('failed musicians: the news stay, with a quiet line and «Спробувати ще»', async () => {
    let calls = 0
    server.use(
      http.get(`${API_BASE}/musicians`, () => {
        calls++
        return HttpResponse.json({ code: 'INTERNAL' }, { status: 500 })
      }),
    )
    renderBar()
    fireEvent.click(recentButton())
    const note = await within(panel()).findByTestId('recent-error')
    expect(note.textContent).toContain('Нових митців зараз не видно')
    for (const u of UPDATES) expect(within(panel()).getByText(u.title)).toBeTruthy()
    fireEvent.click(within(note).getByRole('button', { name: 'Спробувати ще' }))
    await waitFor(() => expect(calls).toBe(2))
  })

  it('a musician on another page: the map opens with ?musician=<slug>', async () => {
    renderBar('/about')
    fireEvent.click(recentButton())
    const [first] = await within(panel()).findAllByTestId('recent-musician')
    fireEvent.click(first)
    expect(screen.getByTestId('where').textContent).toMatch(/^\/\?musician=[\w-]+$/)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('a musician on the map: ?musician=<slug> is added to the address, the filters stay', async () => {
    renderBar('/?region=LVIV')
    fireEvent.click(recentButton())
    const [first] = await within(panel()).findAllByTestId('recent-musician')
    fireEvent.click(first)
    expect(screen.getByTestId('where').textContent).toMatch(/^\/\?region=LVIV&musician=[\w-]+$/)
  })
})

describe('«Останні»: links of a musician (D-173)', () => {
  type Details = components['schemas']['MusicianDetails']
  const listItem = (m: Details, day: number): components['schemas']['MusicianListItem'] => ({
    id: m.id,
    slug: m.slug,
    name: m.name,
    kind: m.kind,
    placeName: m.origin?.placeName ?? null,
    region: m.origin?.region ?? null,
    likesCount: 0,
    hasAudio: m.hasAudio,
    publishedAt: `2026-11-${day}T09:00:00.000Z`,
    disciplines: m.disciplines,
  })

  beforeEach(() => {
    server.use(
      http.get(`${API_BASE}/musicians`, () =>
        HttpResponse.json({
          items: [listItem(dakhabrakha as Details, 28), listItem(noLinks as Details, 27)],
          page: 0,
          size: 10,
          totalItems: 2,
          totalPages: 1,
        }),
      ),
    )
  })

  const rowOf = async (name: string) => {
    fireEvent.click(recentButton())
    const button = (await within(panel()).findAllByTestId('recent-musician')).find((b) => b.textContent?.includes(name))!
    return { button, item: button.closest('li')! }
  }

  it('under the name: round links to the pages of the musician, the same and in the same order as its profile', async () => {
    renderBar()
    const { item } = await rowOf(dakhabrakha.name)
    const row = await within(item).findByTestId('recent-links')
    const expected = [...socialLinks(dakhabrakha as Details), ...workPlatformLinks(dakhabrakha as Details)]
    expect(expected.length).toBeGreaterThan(3)
    const links = within(row).getAllByRole('link')
    expect(links.map((a) => a.getAttribute('href'))).toEqual(expected.map((l) => l.url))
    expect(links.map((a) => a.getAttribute('aria-label'))).toContain('Вікіпедія')
    for (const a of links) {
      expect(a.getAttribute('target')).toBe('_blank')
      expect(a.getAttribute('rel')).toBe('noopener noreferrer')
      expect(a.textContent).toBe('')
    }
    // the links are not inside the button that opens the profile
    expect(within(item).getByTestId('recent-musician').contains(row)).toBe(false)
    expect(row.getAttribute('aria-label')).toBe(`Посилання: ${dakhabrakha.name}`)
  })

  it('a musician without links has no row of them; the news rows have none either', async () => {
    renderBar()
    const { item } = await rowOf(noLinks.name)
    await within(panel()).findAllByTestId('recent-links')
    expect(within(item).queryByTestId('recent-links')).toBeNull()
    expect(within(panel()).getAllByTestId('recent-links')).toHaveLength(1)
  })

  it('a press on a link leaves the panel open and the address as it was; the name still opens the profile', async () => {
    renderBar('/about')
    const { button, item } = await rowOf(dakhabrakha.name)
    const [first] = within(await within(item).findByTestId('recent-links')).getAllByRole('link')
    first.addEventListener('click', (e) => e.preventDefault()) // jsdom does not open tabs
    fireEvent.click(first)
    expect(screen.getByTestId('recent-panel')).toBeTruthy()
    expect(screen.getByTestId('where').textContent).toBe('/about')
    fireEvent.click(button)
    expect(screen.getByTestId('where').textContent).toBe(`/?musician=${dakhabrakha.slug}`)
  })
})

