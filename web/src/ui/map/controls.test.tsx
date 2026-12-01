import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BottomSheet } from '../layout/BottomSheet'
import { Toast, useToast } from '../layout/Toast'
import { FilterSheet } from './FilterSheet'
import { MapStatus } from './MapStatus'
import { RegionFilter } from './RegionFilter'
import { SoundToggle } from './SoundToggle'
import { EqualizerBadge } from './variants/EqualizerBadge'

const options = [
  { value: 'LVIV', label: 'Львівська область', count: 484 },
  { value: 'KYIV', label: 'Київська область', count: 100 },
  { value: 'VOLYN', label: 'Волинська область', count: 69 },
]

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  window.localStorage.clear()
})

describe('Toast', () => {
  function Demo() {
    const { message, show } = useToast()
    return (
      <>
        <button onClick={() => show('Повідомлення')}>go</button>
        <Toast message={message} />
      </>
    )
  }

  it('is a polite live region that is there before the message and clears itself', () => {
    vi.useFakeTimers()
    render(<Demo />)
    const region = screen.getByRole('status')
    expect(region.getAttribute('aria-live')).toBe('polite')
    expect(screen.queryByTestId('toast')).toBeNull()
    fireEvent.click(screen.getByText('go'))
    expect(region.textContent).toBe('Повідомлення')
    act(() => void vi.advanceTimersByTime(7000))
    expect(screen.queryByTestId('toast')).toBeNull()
  })
})

describe('BottomSheet', () => {
  it('has a visible close button, takes focus on open and returns it to the trigger on close', () => {
    render(<button data-testid="trigger">open</button>)
    const trigger = screen.getByTestId('trigger')
    trigger.focus()
    const onClose = vi.fn()
    const { unmount } = render(
      <BottomSheet label="Фільтри" onClose={onClose}>
        <p>x</p>
      </BottomSheet>,
    )
    expect(document.activeElement).toBe(screen.getByRole('dialog'))
    fireEvent.click(screen.getByRole('button', { name: 'Закрити' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    unmount()
    expect(document.activeElement).toBe(trigger)
  })

  it('closes with a round × icon button named «Закрити», with no visible text', () => {
    render(
      <BottomSheet label="Фільтри" title="Фільтри" onClose={() => {}}>
        <p>x</p>
      </BottomSheet>,
    )
    const close = screen.getByRole('button', { name: 'Закрити' })
    expect(close.textContent).toBe('')
    expect(close.querySelector('svg[aria-hidden="true"]')).toBeTruthy()
    expect(close.classList.contains('n-button--icon')).toBe(true)
  })

  it('keeps the title and the close button in a fixed header, apart from the scrolling body', () => {
    render(
      <BottomSheet label="Фільтри" title="Фільтри" onClose={() => {}}>
        <p>content</p>
      </BottomSheet>,
    )
    const body = screen.getByText('content').parentElement!
    expect(body.className).toBe('n-sheet__body')
    expect(body.contains(screen.getByRole('button', { name: 'Закрити' }))).toBe(false)
    expect(body.contains(screen.getByRole('heading', { name: 'Фільтри' }))).toBe(false)
  })

  it('closes on Escape', () => {
    const onClose = vi.fn()
    render(
      <BottomSheet label="Фільтри" onClose={onClose}>
        <p>x</p>
      </BottomSheet>,
    )
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

describe('SoundToggle', () => {
  it('is a round icon button: the speaker, crossed out while muted; its name says what a press does (D-96)', () => {
    const onToggle = vi.fn()
    const { rerender } = render(<SoundToggle muted={false} blocked={false} onToggle={onToggle} />)
    const button = screen.getByTestId('sound-toggle')
    expect(button).toBe(screen.getByRole('button', { name: 'Вимкнути звук' }))
    expect(button.getAttribute('aria-pressed')).toBe('false')
    expect(button.dataset.muted).toBe('false')
    expect(button.textContent).toBe('')
    expect(button.querySelectorAll('svg path')).toHaveLength(3)
    fireEvent.click(button)
    expect(onToggle).toHaveBeenCalledTimes(1)
    rerender(<SoundToggle muted blocked={false} onToggle={onToggle} />)
    expect(button).toBe(screen.getByRole('button', { name: 'Увімкнути звук' }))
    expect(button.getAttribute('aria-pressed')).toBe('true')
    expect(button.dataset.muted).toBe('true')
    // the crossed-out speaker has the slash
    expect(button.querySelector('path[d="M3 3l18 18"]')).not.toBeNull()
  })

  it('shows the hint only while the browser blocks sound', () => {
    const { rerender } = render(<SoundToggle muted={false} blocked={false} onToggle={() => {}} />)
    expect(screen.queryByText('Натисніть, щоб увімкнути звук')).toBeNull()
    rerender(<SoundToggle muted={false} blocked onToggle={() => {}} />)
    expect(screen.getByText('Натисніть, щоб увімкнути звук')).toBeTruthy()
  })
})

describe('RegionFilter', () => {
  it('searches the list, applies the draft and resets', () => {
    const onApply = vi.fn()
    const onReset = vi.fn()
    render(<RegionFilter options={options} selected={['KYIV']} onApply={onApply} onReset={onReset} />)
    expect(screen.getAllByRole('checkbox')).toHaveLength(3)
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ЛЬВ' } })
    expect(screen.getAllByRole('checkbox')).toHaveLength(1)
    fireEvent.click(screen.getByRole('checkbox', { name: /Львівська область/ }))
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'xyz' } })
    expect(screen.getByText('Митців за цим запитом не знайдено.')).toBeTruthy()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } })
    expect(onApply).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Застосувати' }))
    expect(onApply).toHaveBeenCalledWith(['KYIV', 'LVIV'], [])
    fireEvent.click(screen.getByRole('button', { name: 'Скинути' }))
    expect(onReset).toHaveBeenCalledTimes(1)
  })
})

describe('RegionFilter with «Тип митця» (D-145)', () => {
  const disciplines = [
    { value: 'MUSIC', label: 'Музика', count: 3661 },
    { value: 'PAINTING', label: 'Живопис і графіка', count: 2 },
    { value: 'SCULPTURE', label: 'Скульптура', count: 0 },
  ]

  it('offers the disciplines that have artists, each with its glyph and count, and applies them with the regions', () => {
    const onApply = vi.fn()
    render(<RegionFilter options={options} selected={[]} disciplineOptions={disciplines} onApply={onApply} onReset={() => {}} />)
    const group = screen.getByRole('group', { name: 'Тип митця' })
    expect(within(group).getAllByRole('checkbox')).toHaveLength(2)
    expect(group.querySelector('svg[data-icon="brush"]')).not.toBeNull()
    expect(group.textContent).toContain('2')
    fireEvent.click(within(group).getByRole('checkbox', { name: /Живопис і графіка/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Застосувати' }))
    expect(onApply).toHaveBeenCalledWith([], ['PAINTING'])
  })

  it('is left out while only one discipline has artists', () => {
    render(
      <RegionFilter options={options} selected={[]} disciplineOptions={[{ value: 'MUSIC', label: 'Музика', count: 3661 }]} onApply={() => {}} onReset={() => {}} />,
    )
    expect(screen.queryByRole('group', { name: 'Тип митця' })).toBeNull()
  })
})

describe('FilterSheet', () => {
  const props = { options, selected: ['LVIV', 'KYIV'], activeCount: 2, onApply: vi.fn() }

  beforeEach(() => props.onApply.mockClear())

  it('on a phone: a round funnel button opens the list in a sheet; apply closes it', () => {
    render(<FilterSheet slot="button" {...props} />)
    const open = screen.getByTestId('filters-open')
    expect(open.textContent).toBe('')
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(open)
    expect(screen.getByRole('dialog', { name: 'Фільтри' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Застосувати' }))
    expect(props.onApply).toHaveBeenCalledWith(['LVIV', 'KYIV'], [])
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('active filters: a dot on the corner, the number only in the name (D-101)', () => {
    const { rerender } = render(<FilterSheet slot="button" {...props} />)
    const open = screen.getByTestId('filters-open')
    expect(open).toBe(screen.getByRole('button', { name: 'Фільтри, застосовано: 2' }))
    expect(open.dataset.active).toBe('true')
    expect(open.querySelector('.n-map-icon__dot')?.getAttribute('aria-hidden')).toBe('true')
    rerender(<FilterSheet slot="button" {...props} selected={[]} activeCount={0} />)
    expect(open).toBe(screen.getByRole('button', { name: 'Фільтри' }))
    expect(open.dataset.active).toBeUndefined()
    expect(open.querySelector('.n-map-icon__dot')).toBeNull()
  })

  it('the panel slot is empty on a phone', () => {
    const { container } = render(<FilterSheet slot="panel" {...props} />)
    expect(container.firstChild).toBeNull()
  })

  it('from 1024 px: a left panel instead of the button', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }))
    const panel = render(<FilterSheet slot="panel" {...props} />)
    expect(screen.getByRole('complementary', { name: 'Фільтри' })).toBeTruthy()
    panel.unmount()
    const { container } = render(<FilterSheet slot="button" {...props} />)
    expect(container.firstChild).toBeNull()
  })
})

describe('EqualizerBadge', () => {
  it('is three bars, hidden from assistive tech', () => {
    render(<EqualizerBadge />)
    const badge = screen.getByTestId('playing-badge')
    expect(badge.getAttribute('aria-hidden')).toBe('true')
    expect(badge.querySelectorAll('b')).toHaveLength(3)
  })
})

describe('MapStatus', () => {
  it('says the map is loading in a polite status', () => {
    render(<MapStatus loading error={null} onRetry={() => {}} />)
    expect(screen.getByRole('status').textContent).toBe('Завантажуємо карту…')
  })

  it('shows a failed load as an alert with a retry button', () => {
    const onRetry = vi.fn()
    render(<MapStatus loading={false} error="errors.network" onRetry={onRetry} />)
    expect(screen.getByRole('alert').textContent).toContain('Перевірте підключення й спробуйте ще раз.')
    fireEvent.click(screen.getByRole('button', { name: 'Спробувати ще' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('renders nothing when the map is ready', () => {
    const { container } = render(<MapStatus loading={false} error={null} onRetry={() => {}} />)
    expect(container.textContent).toBe('')
  })
})
