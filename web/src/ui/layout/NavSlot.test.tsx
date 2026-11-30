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
    recentOpen: false,
    recentId: 'recent',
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
  it('cycles Цибуля → Написати нам → Дріл Мото → Галичина → Є, starting at Цибуля, with no menu phase', () => {
    expect(slotCycle(false).map((p) => p.id)).toEqual(['tsybulia', 'chat', 'moto', 'galychyna', 'yedril'])
    renderSlot()
    expect(phase()).toBe('tsybulia')
    const seen: string[] = [phase()!]
    for (let i = 0; i < 5; i++) {
      act(() => void vi.advanceTimersByTime(1000))
      seen.push(phase()!)
    }
    expect(seen).toEqual(['tsybulia', 'chat', 'moto', 'galychyna', 'yedril', 'tsybulia'])
  })

  it('with rows in «Останні» the same cycle ends with the bell', () => {
    expect(slotCycle(true).map((p) => p.id)).toEqual(['tsybulia', 'chat', 'moto', 'galychyna', 'yedril', 'news'])
    renderSlot({ hasNews: true })
    act(() => void vi.advanceTimersByTime(5000))
    expect(phase()).toBe('news')
    act(() => void vi.advanceTimersByTime(1000))
    expect(phase()).toBe('tsybulia')
  })

  it('every phase lasts 1 s in the first two cycles, 2 s in the third and 3 s in the fourth', () => {
    renderSlot()
    const changes = watch(24_000).map(([at]) => at / 1000)
    // five phases: cycle 1 at 0–5 s, cycle 2 at 5–10 s, cycle 3 at 10–20 s (2 s each), cycle 4 from 20 s (3 s each)
    expect(changes).toEqual([0.1, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 23])
  })

  it('only the active action can be focused or clicked; the others are inert and hidden', () => {
    renderSlot({ hasNews: true })
    const items = [...slot().querySelectorAll<HTMLElement>('.n-slot__item')]
    expect(items).toHaveLength(6)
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
    expect(slot().querySelector('[data-slot="menu"]')).toBeNull()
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

  it('the bell phase opens «Останні» with the button as the trigger', () => {
    const { props } = renderSlot({ hasNews: true, recentOpen: true })
    act(() => void vi.advanceTimersByTime(5000))
    expect(active().getAttribute('aria-expanded')).toBe('true')
    expect(active().getAttribute('aria-controls')).toBe('recent')
    fireEvent.click(active())
    expect(props.onNews).toHaveBeenCalledWith(active())
  })

  it('a mouse over the slot holds the phase and keeps the rest of it', () => {
    renderSlot()
    act(() => void vi.advanceTimersByTime(400))
    fireEvent.pointerEnter(slot(), { pointerType: 'mouse' })
    act(() => void vi.advanceTimersByTime(10_000))
    expect(phase()).toBe('tsybulia')
    fireEvent.pointerLeave(slot(), { pointerType: 'mouse' })
    act(() => void vi.advanceTimersByTime(599))
    expect(phase()).toBe('tsybulia')
    act(() => void vi.advanceTimersByTime(1))
    expect(phase()).toBe('chat')
  })

  it('a finger holds the phase only while it touches', () => {
    renderSlot()
    fireEvent.pointerDown(slot(), { pointerType: 'touch' })
    act(() => void vi.advanceTimersByTime(5000))
    expect(phase()).toBe('tsybulia')
    fireEvent.pointerUp(document, { pointerType: 'touch' })
    act(() => void vi.advanceTimersByTime(1000))
    expect(phase()).toBe('chat')
  })

  it('keyboard focus holds the phase until it leaves the slot', () => {
    renderSlot()
    const first = active()
    const matches = vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, s: string) {
      return s === ':focus-visible' ? this === document.activeElement : false
    })
    act(() => first.focus())
    act(() => void vi.advanceTimersByTime(5000))
    expect(phase()).toBe('tsybulia')
    act(() => first.blur())
    act(() => void vi.advanceTimersByTime(1000))
    expect(phase()).toBe('chat')
    matches.mockRestore()
  })

  it('an open panel holds the phase; closing it lets the rest run', () => {
    const { rerender } = renderSlot()
    rerender({ paused: true })
    act(() => void vi.advanceTimersByTime(5000))
    expect(phase()).toBe('tsybulia')
    rerender({ paused: false })
    act(() => void vi.advanceTimersByTime(1000))
    expect(phase()).toBe('chat')
  })

  it('a hidden tab holds the phase', () => {
    renderSlot()
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    act(() => void vi.advanceTimersByTime(5000))
    expect(phase()).toBe('tsybulia')
    hidden.mockReturnValue(false)
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    act(() => void vi.advanceTimersByTime(1000))
    expect(phase()).toBe('chat')
    hidden.mockRestore()
  })

  it('re-renders keep the progress; the bell joining restarts at Цибуля; unmounting leaves no timer', () => {
    const { rerender, unmount } = renderSlot()
    act(() => void vi.advanceTimersByTime(2000))
    expect(phase()).toBe('moto')
    rerender({ unread: true })
    expect(phase()).toBe('moto')
    rerender({ hasNews: true })
    expect(phase()).toBe('tsybulia')
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})
