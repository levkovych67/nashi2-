import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NavSlot, slotCycle, type NavSlotProps } from './NavSlot'

const slot = () => screen.getByTestId('nav-slot')
const phase = () => slot().dataset.phase
const active = () => slot().querySelector<HTMLElement>('[data-active="true"]')!

function renderSlot(props: Partial<NavSlotProps> = {}) {
  const all: NavSlotProps = {
    hasNews: false,
    unread: false,
    paused: false,
    menuOpen: false,
    recentOpen: false,
    menuId: 'menu',
    recentId: 'recent',
    onMenu: vi.fn(),
    onNews: vi.fn(),
    ...props,
  }
  const view = render(
    <MemoryRouter>
      <NavSlot {...all} />
    </MemoryRouter>,
  )
  const rerender = (next: Partial<NavSlotProps>) =>
    view.rerender(
      <MemoryRouter>
        <NavSlot {...all} {...next} />
      </MemoryRouter>,
    )
  return { ...view, props: all, rerender }
}

/** The phase ids seen while time moves on by `ms`, one step of `step` ms at a time. */
function watch(ms: number, step = 100) {
  const seen: [number, string][] = []
  for (let at = step; at <= ms; at += step) {
    act(() => void vi.advanceTimersByTime(step))
    if (seen.at(-1)?.[1] !== phase() || seen.length === 0) seen.push([at, phase()!])
  }
  return seen
}

// jsdom's pointer events carry no pointerType; the slot tells a mouse from a finger by it
class TestPointerEvent extends MouseEvent {
  pointerType: string
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init)
    this.pointerType = init.pointerType ?? ''
  }
}

beforeEach(() => {
  vi.stubGlobal('PointerEvent', TestPointerEvent)
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'] })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('NavSlot', () => {
  it('cycles Меню → Цибуля → Звернення → Дріл Мото → Галичина → Є, starting at the menu', () => {
    expect(slotCycle(false).map((p) => p.id)).toEqual(['menu', 'tsybulia', 'chat', 'moto', 'galychyna', 'yedril'])
    renderSlot()
    expect(phase()).toBe('menu')
    const seen: string[] = [phase()!]
    for (let i = 0; i < 6; i++) {
      act(() => void vi.advanceTimersByTime(1000))
      seen.push(phase()!)
    }
    expect(seen).toEqual(['menu', 'tsybulia', 'chat', 'moto', 'galychyna', 'yedril', 'menu'])
  })

  it('with rows in «Останні» the same cycle gets a second menu and the bell', () => {
    expect(slotCycle(true).map((p) => p.id)).toEqual([
      'menu', 'tsybulia', 'chat', 'moto', 'galychyna', 'yedril', 'menu', 'news',
    ])
    renderSlot({ hasNews: true })
    act(() => void vi.advanceTimersByTime(7000))
    expect(phase()).toBe('news')
    act(() => void vi.advanceTimersByTime(1000))
    expect(phase()).toBe('menu')
  })

  it('every phase lasts 1 s in the first two cycles and 2 s in the third', () => {
    renderSlot()
    const changes = watch(24_000).map(([at]) => at / 1000)
    // six phases: cycle 1 at 0–6 s, cycle 2 at 6–12 s, cycle 3 at 12–24 s (2 s each)
    expect(changes).toEqual([0.1, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24])
  })

  it('only the active action can be focused or clicked; the others are inert and hidden', () => {
    renderSlot({ hasNews: true })
    const items = [...slot().querySelectorAll<HTMLElement>('.n-slot__item')]
    expect(items).toHaveLength(8)
    const live = items.filter((el) => !el.hasAttribute('inert'))
    expect(live).toEqual([active()])
    for (const el of items.filter((x) => x !== active())) {
      expect(el.getAttribute('tabindex')).toBe('-1')
      expect(el.getAttribute('aria-hidden')).toBe('true')
    }
    expect(slot().getAttribute('aria-live')).toBeNull()
  })

  it('names every action; links go to the sites in this tab, Є is live text', () => {
    renderSlot({ hasNews: true, unread: true })
    const byId = (id: string) => slot().querySelector<HTMLElement>(`[data-slot="${id}"]`)!
    expect(byId('menu').getAttribute('aria-label')).toBe('Меню')
    expect(byId('menu').tagName).toBe('BUTTON')
    const links = Object.fromEntries(
      ['tsybulia', 'chat', 'moto', 'galychyna', 'yedril'].map((id) => [id, [byId(id).getAttribute('href'), byId(id).getAttribute('aria-label')]]),
    )
    expect(links).toEqual({
      tsybulia: ['https://tsybulia.radio.fm/', 'Цибуля — слухати радіо'],
      chat: ['/suggest', 'Написати нам — запропонувати митця'],
      moto: ['https://ye-dril.com/moto', 'Грати в Дріл Мото'],
      galychyna: ['https://galychyna.online/', 'Галичина — сайт компанії'],
      yedril: ['https://ye-dril.com/', 'Єдріл — перейти на сайт'],
    })
    expect(slot().querySelectorAll('[target]')).toHaveLength(0)
    expect(byId('yedril').textContent).toBe('Є')
    expect(byId('yedril').querySelector('span')?.getAttribute('aria-hidden')).toBe('true')
    const news = byId('news')
    expect(news.getAttribute('aria-label')).toBe('Останні — є нове')
    expect(news.querySelector('.n-slot__dot')?.getAttribute('aria-hidden')).toBe('true')
  })

  it('read news keep the bell, without the dot', () => {
    renderSlot({ hasNews: true, unread: false })
    const news = slot().querySelector<HTMLElement>('[data-slot="news"]')!
    expect(news.getAttribute('aria-label')).toBe('Останні')
    expect(news.querySelector('.n-slot__dot')).toBeNull()
  })

  it('the menu and bell phases open their panels with the button as the trigger', () => {
    const { props } = renderSlot({ hasNews: true })
    fireEvent.click(active())
    expect(props.onMenu).toHaveBeenCalledWith(active())
    act(() => void vi.advanceTimersByTime(7000))
    fireEvent.click(active())
    expect(props.onNews).toHaveBeenCalledTimes(1)
  })

  it('a mouse over the slot holds the phase and keeps the rest of it', () => {
    renderSlot()
    act(() => void vi.advanceTimersByTime(400))
    fireEvent.pointerEnter(slot(), { pointerType: 'mouse' })
    act(() => void vi.advanceTimersByTime(10_000))
    expect(phase()).toBe('menu')
    fireEvent.pointerLeave(slot(), { pointerType: 'mouse' })
    act(() => void vi.advanceTimersByTime(599))
    expect(phase()).toBe('menu')
    act(() => void vi.advanceTimersByTime(1))
    expect(phase()).toBe('tsybulia')
  })

  it('a finger holds the phase only while it touches', () => {
    renderSlot()
    fireEvent.pointerDown(slot(), { pointerType: 'touch' })
    act(() => void vi.advanceTimersByTime(5000))
    expect(phase()).toBe('menu')
    fireEvent.pointerUp(document, { pointerType: 'touch' })
    act(() => void vi.advanceTimersByTime(1000))
    expect(phase()).toBe('tsybulia')
  })

  it('keyboard focus holds the phase until it leaves the slot', () => {
    renderSlot()
    const menu = active()
    const matches = vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, s: string) {
      return s === ':focus-visible' ? this === document.activeElement : false
    })
    act(() => menu.focus())
    act(() => void vi.advanceTimersByTime(5000))
    expect(phase()).toBe('menu')
    act(() => menu.blur())
    act(() => void vi.advanceTimersByTime(1000))
    expect(phase()).toBe('tsybulia')
    matches.mockRestore()
  })

  it('an open panel holds the phase; closing it lets the rest run', () => {
    const { rerender } = renderSlot()
    rerender({ paused: true, menuOpen: true })
    act(() => void vi.advanceTimersByTime(5000))
    expect(phase()).toBe('menu')
    expect(active().getAttribute('aria-expanded')).toBe('true')
    rerender({ paused: false, menuOpen: false })
    act(() => void vi.advanceTimersByTime(1000))
    expect(phase()).toBe('tsybulia')
  })

  it('a hidden tab holds the phase', () => {
    renderSlot()
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    act(() => void vi.advanceTimersByTime(5000))
    expect(phase()).toBe('menu')
    hidden.mockReturnValue(false)
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    act(() => void vi.advanceTimersByTime(1000))
    expect(phase()).toBe('tsybulia')
    hidden.mockRestore()
  })

  it('re-renders keep the progress; the bell joining restarts at the menu; unmounting leaves no timer', () => {
    const { rerender, unmount } = renderSlot()
    act(() => void vi.advanceTimersByTime(2000))
    expect(phase()).toBe('chat')
    rerender({ unread: true })
    expect(phase()).toBe('chat')
    rerender({ hasNews: true })
    expect(phase()).toBe('menu')
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})
