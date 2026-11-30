import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NavSlot, SLOT_PHASES, type NavSlotProps } from './NavSlot'

const slot = () => screen.getByTestId('nav-slot')
const phase = () => slot().dataset.phase
const active = () => slot().querySelector<HTMLElement>('[data-active="true"]')!

function renderSlot(props: Partial<NavSlotProps> = {}) {
  const all: NavSlotProps = { paused: false, ...props }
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
  it('cycles Цибуля → Дріл Мото → Галичина → Є → Про проєкт, starting at Цибуля, always five phases (D-121)', () => {
    expect(SLOT_PHASES.map((p) => p.id)).toEqual(['tsybulia', 'moto', 'galychyna', 'yedril', 'about'])
    renderSlot()
    expect(phase()).toBe('tsybulia')
    const seen: string[] = [phase()!]
    for (let i = 0; i < 5; i++) {
      act(() => void vi.advanceTimersByTime(1000))
      seen.push(phase()!)
    }
    expect(seen).toEqual(['tsybulia', 'moto', 'galychyna', 'yedril', 'about', 'tsybulia'])
    // no bell, no menu and no «Написати нам» among them
    for (const gone of ['news', 'menu', 'chat']) expect(slot().querySelector(`[data-slot="${gone}"]`)).toBeNull()
  })

  it('every phase lasts 1 s in the first two cycles, 2 s in the third, 3 s in the fourth, 5 s in the fifth', () => {
    renderSlot()
    const changes = watch(40_000).map(([at]) => at / 1000)
    // five phases: cycles 1–2 at 0–10 s (1 s each), cycle 3 at 10–20 s (2 s), cycle 4 at 20–35 s (3 s), cycle 5 from 35 s (5 s)
    expect(changes).toEqual([0.1, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 23, 26, 29, 32, 35, 40])
  })

  it('only the active action can be focused or clicked; the others are inert and hidden', () => {
    renderSlot()
    const items = [...slot().querySelectorAll<HTMLElement>('.n-slot__item')]
    expect(items).toHaveLength(5)
    const live = items.filter((el) => !el.hasAttribute('inert'))
    expect(live).toEqual([active()])
    for (const el of items.filter((x) => x !== active())) {
      expect(el.getAttribute('tabindex')).toBe('-1')
      expect(el.getAttribute('aria-hidden')).toBe('true')
    }
    expect(slot().getAttribute('aria-live')).toBeNull()
  })

  it('names every action; links go to the sites in this tab, Є is live text, «Про проєкт» is a page of the app', () => {
    renderSlot()
    const byId = (id: string) => slot().querySelector<HTMLElement>(`[data-slot="${id}"]`)!
    const links = Object.fromEntries(
      ['tsybulia', 'moto', 'galychyna', 'yedril', 'about'].map((id) => [id, [byId(id).getAttribute('href'), byId(id).getAttribute('aria-label')]]),
    )
    expect(links).toEqual({
      tsybulia: ['https://tsybulia.radio.fm/', 'Цибуля — слухати радіо'],
      moto: ['https://ye-dril.com/moto', 'Грати в Дріл Мото'],
      galychyna: ['https://galychyna.online/', 'Галичина — сайт компанії'],
      yedril: ['https://ye-dril.com/', 'Єдріл — перейти на сайт'],
      about: ['/about', 'Про проєкт'],
    })
    expect(byId('about').getAttribute('title')).toBe('Про проєкт')
    // a question mark in a circle, decorative
    expect(byId('about').querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
    expect(byId('about').querySelectorAll('svg path')).toHaveLength(3)
    expect(slot().querySelectorAll('[target]')).toHaveLength(0)
    expect(byId('yedril').textContent).toBe('Є')
    expect(byId('yedril').querySelector('span')?.getAttribute('aria-hidden')).toBe('true')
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
    expect(phase()).toBe('moto')
  })

  it('a finger holds the phase only while it touches', () => {
    renderSlot()
    fireEvent.pointerDown(slot(), { pointerType: 'touch' })
    act(() => void vi.advanceTimersByTime(5000))
    expect(phase()).toBe('tsybulia')
    fireEvent.pointerUp(document, { pointerType: 'touch' })
    act(() => void vi.advanceTimersByTime(1000))
    expect(phase()).toBe('moto')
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
    expect(phase()).toBe('moto')
    matches.mockRestore()
  })

  it('an open panel holds the phase; closing it lets the rest run', () => {
    const { rerender } = renderSlot()
    rerender({ paused: true })
    act(() => void vi.advanceTimersByTime(5000))
    expect(phase()).toBe('tsybulia')
    rerender({ paused: false })
    act(() => void vi.advanceTimersByTime(1000))
    expect(phase()).toBe('moto')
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
    expect(phase()).toBe('moto')
    hidden.mockRestore()
  })

  it('re-renders keep the progress; unmounting leaves no timer', () => {
    const { rerender, unmount } = renderSlot()
    act(() => void vi.advanceTimersByTime(1000))
    expect(phase()).toBe('moto')
    rerender({ paused: false })
    expect(phase()).toBe('moto')
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})
