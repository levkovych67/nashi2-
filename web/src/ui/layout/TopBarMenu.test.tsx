import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { API_BASE } from '../../api/client'
import { server } from '../../api/mocks/node'
import { UPDATES } from '../../content/updates'
import { SEEN_KEY } from '../../core/recent/recent'
import { TopBarMenu } from './variants/TopBarMenu'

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
const menuButton = () => screen.getByTestId('menu-open')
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
  it('«Меню» and «Останні» are round icon buttons named by aria-label and title, with no visible text', () => {
    renderBar()
    for (const [button, name] of [[menuButton(), 'Меню'], [recentButton(), 'Останні — є нове']] as const) {
      expect(button.getAttribute('aria-label')).toBe(name)
      expect(button.getAttribute('title')).toBe(name)
      expect(button.textContent).toBe('')
      expect(button.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
      expect(button.classList.contains('n-button--icon')).toBe(true)
    }
    expect(screen.getByRole('button', { name: 'Меню' })).toBe(menuButton())
    expect(menuButton().getAttribute('aria-controls')).toBeTruthy()
  })

  it('opens a menu with the map and the about page; the suggestion form is not in it (D-118)', () => {
    renderBar()
    const button = menuButton()
    expect(screen.queryByRole('link', { name: 'Карта' })).toBeNull()
    fireEvent.click(button)
    expect(button.getAttribute('aria-expanded')).toBe('true')
    const hrefs = Object.fromEntries(screen.getAllByRole('link').filter((a) => a.closest('ul')).map((a) => [a.textContent, a.getAttribute('href')]))
    expect(hrefs).toEqual({ Карта: '/', 'Про проєкт': '/about' })
  })

  it('suggesting a musician is its own round «+» before the bell, named by its label (D-118)', () => {
    renderBar()
    const plus = screen.getByRole('link', { name: 'Запропонувати музиканта' })
    expect(plus.getAttribute('href')).toBe('/suggest')
    expect(plus.getAttribute('title')).toBe('Запропонувати музиканта')
    expect(plus.classList.contains('n-button--icon')).toBe(true)
    expect(plus.textContent).toBe('')
    expect(plus.compareDocumentPosition(screen.getByTestId('recent-open')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getAllByRole('link', { name: 'Запропонувати музиканта' })).toHaveLength(1)
  })

  it('closes on Escape and gives the focus back to the button', () => {
    renderBar()
    const button = menuButton()
    fireEvent.click(button)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('link', { name: 'Карта' })).toBeNull()
    expect(document.activeElement).toBe(button)
  })

  it('keeps one panel open at a time', () => {
    renderBar()
    fireEvent.click(menuButton())
    fireEvent.click(recentButton())
    expect(panel()).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Карта' })).toBeNull()
    expect(menuButton().getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(menuButton())
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('the right side is the «+», the bell, the menu and the slot, which starts at Цибуля and has no menu phase', () => {
    renderBar()
    const slot = screen.getByTestId('nav-slot')
    const actions = slot.parentElement!
    const plus = screen.getByTestId('suggest-open')
    const part = (el: Element) =>
      el === plus ? 'plus' : el.contains(recentButton()) ? 'bell' : el.contains(menuButton()) ? 'menu' : el === slot ? 'slot' : el.tagName
    expect([...actions.children].map(part)).toEqual(['plus', 'bell', 'menu', 'slot'])
    expect(slot.dataset.phase).toBe('tsybulia')
    expect(slot.querySelector('[data-slot="menu"]')).toBeNull()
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

  it.each([
    ['«Останні»', recentButton],
    ['the menu', menuButton],
  ])('%s lays the blurred scrim over the page below the bar; a press on it closes the panel', (_, button) => {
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
