import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { components } from '../../api/types.gen'
import { DesignContext, loadDesignConfig } from '../../core/design/config'
import { DEFAULT_COPY } from '../../core/i18n/defaults.uk'
import { DISCIPLINE_BARS } from '../../core/map/disciplineBar'
import { DISCIPLINES } from '../../core/map/mapData'
import { PIN_BADGE } from '../../core/map/pinBadge'
import { BottomSheet } from '../layout/BottomSheet'
import { DisciplineBar } from './DisciplineBar'
import { OriginInfo } from './OriginInfo'
import { OriginNotice } from './OriginNotice'
import { PinMarker } from './PinMarker'
import { morphDelayMs, popDelayMs } from './markers'
import { PinStackList } from './PinStackList'
import { RegionBubble } from './RegionBubble'
import { AvatarRing, initials } from './variants/AvatarRing'
import { BubbleCount } from './variants/BubbleCount'
import { EqualizerBadge } from './variants/EqualizerBadge'

type MapPin = components['schemas']['MapPin']

const pin = (over: Partial<MapPin> = {}): MapPin => ({
  id: 'id-1', slug: 'okean-elzy', name: 'Океан Ельзи', kind: 'BAND', lon: 24, lat: 49.8, region: 'LVIV',
  placeId: 'Q36036', hasAudio: true, hasTrack: false, disciplines: ['MUSIC'], ...over,
})
afterEach(cleanup)

// jsdom has no PointerEvent; React reads `pointerType` from the native event.
const realPointerEvent = window.PointerEvent
beforeAll(() => {
  class TestPointerEvent extends MouseEvent {
    pointerType: string
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init)
      this.pointerType = init.pointerType ?? ''
    }
  }
  window.PointerEvent = TestPointerEvent as unknown as typeof PointerEvent
})
afterAll(() => {
  window.PointerEvent = realPointerEvent
})

function renderPin(over: Partial<ComponentProps<typeof PinMarker>> = {}) {
  const calls = { onActivate: vi.fn(), onHoverStart: vi.fn(), onHoverEnd: vi.fn() }
  render(<PinMarker pin={pin()} placeName="Львів" playing={false} selected={false} skin={AvatarRing} {...calls} {...over} />)
  return { ...calls, button: screen.getByTestId('pin') }
}

describe('PinMarker', () => {
  it('an artist born in independent Ukraine is light blue (D-156): its ring and the dot it flows from', () => {
    const { button } = renderPin({ pin: pin({ independenceBorn: true }), morph: 'BUBBLE' })
    expect(button.classList.contains('n-marker--independence')).toBe(true)
    expect(button.dataset.tone).toBe('independence')
    cleanup()
    const other = renderPin({ pin: pin() })
    expect(other.button.classList.contains('n-marker--independence')).toBe(false)
    expect(other.button.dataset.tone).toBe('default')
  })

  it('an artist added by people is yellow, over light blue, and its name says «запропоновано» (D-169)', () => {
    const { button } = renderPin({ pin: pin({ submitted: true, independenceBorn: true }), morph: 'BUBBLE' })
    expect(button.dataset.tone).toBe('submitted')
    expect(button.classList.contains('n-marker--submitted')).toBe(true)
    expect(button.classList.contains('n-marker--independence')).toBe(false)
    expect(button.getAttribute('aria-label')).toBe('Океан Ельзи, музика, Львів, запропоновано')
    cleanup()
    expect(renderPin().button.getAttribute('aria-label')).toBe('Океан Ельзи, музика, Львів')
  })

  it('wears the badge of its main discipline in the style of map.pin-badge, named in its label (D-146, D-148)', () => {
    const { button } = renderPin({ pin: pin({ disciplines: ['LITERATURE', 'PAINTING'], name: 'Тарас Гайовий' }) })
    const badge = button.querySelector('[data-testid="pin-badge"]')!
    expect(badge.getAttribute('data-badge')).toBe('book')
    expect(badge.getAttribute('aria-hidden')).toBe('true')
    expect(badge.classList.contains('n-badge--line-surface')).toBe(true)
    expect(button.getAttribute('aria-label')).toBe('Тарас Гайовий, література, Львів')
    expect(button.dataset.discipline).toBe('LITERATURE')
    cleanup()
    const bold = renderPin({ pin: pin(), disciplineBadge: 'BOLD_HALO' }).button.querySelector('[data-testid="pin-badge"]')!
    expect(bold.getAttribute('data-badge')).toBe('note')
    expect(bold.classList.contains('n-badge--bold-halo')).toBe(true)
    cleanup()
    expect(renderPin({ disciplineBadge: null }).button.querySelector('[data-testid="pin-badge"]')).toBeNull()
  })

  it('a morphing pin keeps its badge inside the visual that flows out of the dot, so the dot has none', () => {
    const { button } = renderPin({ morph: 'BUBBLE' })
    expect(button.querySelector('.n-pin-morph__skin [data-testid="pin-badge"]')).not.toBeNull()
  })

  it('draws the playing badge next to the pin only while it plays', () => {
    const { rerender } = render(
      <PinMarker pin={pin()} placeName="Львів" playing={false} selected={false} skin={AvatarRing} badge={EqualizerBadge} onActivate={vi.fn()} onHoverStart={vi.fn()} onHoverEnd={vi.fn()} />,
    )
    expect(screen.queryByTestId('playing-badge')).toBeNull()
    rerender(
      <PinMarker pin={pin()} placeName="Львів" playing selected={false} skin={AvatarRing} badge={EqualizerBadge} onActivate={vi.fn()} onHoverStart={vi.fn()} onHoverEnd={vi.fn()} />,
    )
    expect(screen.getByTestId('pin').contains(screen.getByTestId('playing-badge'))).toBe(true)
  })

  it('carries the e2e contract and names the musician and the place', () => {
    const { button } = renderPin()
    expect(button).toBe(screen.getByRole('button', { name: 'Океан Ельзи, музика, Львів' }))
    expect(button.dataset.slug).toBe('okean-elzy')
    expect(button.dataset.hasAudio).toBe('true')
  })

  it('hover reaches the audio core only from a mouse: a touch pointerenter does not start playback', () => {
    const { button, ...props } = renderPin()
    fireEvent.pointerEnter(button, { pointerType: 'touch' })
    fireEvent.pointerLeave(button, { pointerType: 'touch' })
    expect(props.onHoverStart).not.toHaveBeenCalled()
    expect(props.onHoverEnd).not.toHaveBeenCalled()
    fireEvent.pointerEnter(button, { pointerType: 'mouse' })
    fireEvent.pointerLeave(button, { pointerType: 'mouse' })
    expect(props.onHoverStart).toHaveBeenCalledWith('id-1')
    expect(props.onHoverEnd).toHaveBeenCalledWith('id-1')
  })

  it('tells a mouse click from a tap by the pointer that pressed it; keyboard counts as a tap', () => {
    const { button, ...props } = renderPin()
    fireEvent.pointerDown(button, { pointerType: 'mouse' })
    fireEvent.click(button)
    fireEvent.pointerDown(button, { pointerType: 'touch' })
    fireEvent.click(button)
    fireEvent.pointerDown(button, { pointerType: 'pen' })
    fireEvent.click(button)
    fireEvent.click(button) // Enter / Space: no pointer
    expect(props.onActivate.mock.calls.map((c) => c[1])).toEqual(['mouse', 'tap', 'tap', 'tap'])
    expect(props.onActivate).toHaveBeenCalledWith(pin(), 'mouse')
  })

  it('shows initials and drops a portrait that fails to load', () => {
    renderPin({ pin: pin({ thumbUrl: 'https://example.org/a.jpg' }) })
    const button = screen.getByTestId('pin')
    // initials are drawn by CSS from the attribute, so they are not part of the button's text
    expect(button.querySelector('[data-initials]')?.getAttribute('data-initials')).toBe('ОЕ')
    fireEvent.error(button.querySelector('img')!)
    expect(button.querySelector('img')).toBeNull()
  })

  it('pops up with a delay of its own, and says when it plays (D-94, D-100)', () => {
    const { button } = renderPin()
    expect(button.classList.contains('n-marker--pop')).toBe(true)
    expect(button.style.getPropertyValue('--n-pop-delay')).toBe(`${popDelayMs('m:id-1')}ms`)
    expect(button.dataset.playing).toBeUndefined()
    cleanup()
    expect(renderPin({ playing: true }).button.dataset.playing).toBe('true')
  })

  it('with a morph it flows out of its dot: the variant’s class, a dot disc over the skin, its own stagger (D-108)', () => {
    const { button } = renderPin({ morph: 'BUBBLE' })
    expect(button.classList.contains('n-marker--morph')).toBe(true)
    expect(button.classList.contains('n-morph--bubble')).toBe(true)
    expect(button.classList.contains('n-marker--pop')).toBe(false)
    expect(button.querySelector('.n-pin-morph > .n-pin-morph__skin .n-avatar')).not.toBeNull()
    expect(button.querySelector('.n-pin-morph > .n-pin-morph__dot')?.getAttribute('aria-hidden')).toBe('true')
    expect(button.style.getPropertyValue('--n-pop-delay')).toBe(`${morphDelayMs('m:id-1')}ms`)
    expect(morphDelayMs('m:id-1')).toBeLessThanOrEqual(100)
  })

  it('carries the class of its map.pin-morph variant, and the IRIS ring element (D-113…D-116)', () => {
    for (const morph of ['BUBBLE', 'DROP', 'IRIS'] as const) {
      const { button } = renderPin({ morph })
      expect(button.classList.contains(`n-morph--${morph.toLowerCase()}`)).toBe(true)
      expect(button.querySelector('.n-pin-morph > .n-pin-morph__ring')).not.toBeNull()
      cleanup()
    }
  })

  it('leaving, it is on its way back into the dot: not pressable, out of the tab order and of the tree (D-109)', () => {
    const { button } = renderPin({ morph: 'BUBBLE', leaving: true })
    expect(button.classList.contains('n-marker--leave')).toBe(true)
    expect(button.dataset.leaving).toBe('true')
    expect(button.tabIndex).toBe(-1)
    expect(button.getAttribute('aria-hidden')).toBe('true')
  })

  it('shows the photo only once it has loaded; the initials are there before (D-94)', () => {
    renderPin({ pin: pin({ thumbUrl: 'https://example.org/a.jpg' }) })
    const img = screen.getByTestId('pin').querySelector('img')!
    expect(img.dataset.loaded).toBeUndefined()
    fireEvent.load(img)
    expect(img.dataset.loaded).toBe('true')
  })

  it('initials take the first letters of the first two words', () => {
    expect(initials('Один в каное')).toBe('Ов')
    expect(initials('  DOVI ')).toBe('D')
  })
})

describe('RegionBubble', () => {
  it('is named with cluster.ariaLabel and reports the region on tap', () => {
    const onSelect = vi.fn()
    const item = { kind: 'region' as const, code: 'LVIV' as const, name: 'Львівська область', lon: 24, lat: 49.7, count: 484 }
    render(<RegionBubble item={item} choropleth={false} skin={BubbleCount} onSelect={onSelect} />)
    const button = screen.getByRole('button', { name: 'Львівська область, митців: 484' })
    expect(button.dataset.testid).toBe('region-bubble')
    fireEvent.click(button)
    expect(onSelect).toHaveBeenCalledWith(item)
  })
})

describe('PinStackList', () => {
  it('lists the stack by name and selects a musician', () => {
    const onSelect = vi.fn()
    const b = pin({ id: 'b', slug: 'b', name: 'Бумбокс' })
    const a = pin({ id: 'a', slug: 'a', name: 'Антитіла' })
    render(<PinStackList pins={[b, a]} onSelect={onSelect} />)
    const items = screen.getAllByRole('button')
    expect(items.map((i) => i.textContent)).toEqual(['Антитіла', 'Бумбокс'])
    expect(items.map((i) => i.querySelector('[data-initials]')?.getAttribute('data-initials'))).toEqual(['А', 'Б'])
    fireEvent.pointerDown(items[1], { pointerType: 'mouse' })
    fireEvent.click(items[1])
    expect(onSelect).toHaveBeenCalledWith(b, 'mouse')
  })
})

describe('OriginNotice', () => {
  it('shows the copy as text whatever the map uses, INFO_BUTTON included (the card and profile, D-152)', () => {
    for (const variant of ['LEGEND_BAR', 'INFO_BUTTON']) {
      const design = loadDesignConfig({
        schemaVersion: 1,
        decisions: { 'map.origin-notice': { variant, status: 'APPROVED' } },
      })
      render(
        <DesignContext.Provider value={design}>
          <OriginNotice />
        </DesignContext.Provider>,
      )
      expect(screen.getByTestId('origin-notice').textContent).toBe(DEFAULT_COPY['map.originNotice'])
      expect(screen.queryByRole('button')).toBeNull()
      cleanup()
    }
  })
})

describe('OriginInfo (map.origin-notice = INFO_BUTTON, D-152)', () => {
  const info = () => screen.getByRole('button', { name: DEFAULT_COPY['map.originInfo'] })

  it('is a round 44 px map button like the sound, the hint hidden until it is tapped', () => {
    render(<OriginInfo />)
    expect(info().className).toContain('n-button--icon')
    expect(info().className).toContain('n-map-button')
    expect(info().getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByTestId('origin-hint')).toBeNull()
  })

  it('a tap shows what a pin marks under the buttons, a second tap hides it', () => {
    render(<OriginInfo />)
    fireEvent.click(info())
    const hint = screen.getByTestId('origin-hint')
    expect(screen.getByTestId('origin-hint-notice').textContent).toBe(DEFAULT_COPY['map.originNotice'])
    expect(hint.classList.contains('n-sound__hint')).toBe(true)
    expect(info().getAttribute('aria-expanded')).toBe('true')
    expect(info().getAttribute('aria-controls')).toBe(hint.id)
    fireEvent.pointerDown(info())
    fireEvent.click(info())
    expect(screen.queryByTestId('origin-hint')).toBeNull()
    expect(info().getAttribute('aria-expanded')).toBe('false')
  })

  it('says three things (D-157): what a pin marks, the types on now, the legend of the light-blue pins', () => {
    const { rerender } = render(<OriginInfo selected={['MUSIC', 'PAINTING']} />)
    fireEvent.click(info())
    const parts = [...screen.getByTestId('origin-hint').children].map((p) => p.textContent)
    expect(parts).toEqual([
      'Позначка — місце походження митця, а не те, де він зараз',
      'Вибрано: музиканти, художники',
      'Жовті піни — митці, яких запропонували самі митці або відвідувачі; профілі перевірили модератори',
      'Блакитні піни — нова хвиля митців, народжених у незалежній Україні',
    ])
    expect(screen.getByTestId('origin-hint-legend').querySelector('.n-origin-info__dot')).not.toBeNull()
    // the colour marks are decorative: the text says it (D-170)
    const yellow = screen.getByTestId('origin-hint-submitted').querySelector('.n-origin-info__dot--submitted')!
    expect(yellow.getAttribute('aria-hidden')).toBe('true')
    expect(info().getAttribute('aria-label')).toBe('Що означають позначки')
    rerender(<OriginInfo selected={[]} />)
    expect(screen.getByTestId('origin-hint-selection').textContent).toBe('Показано всіх митців')
  })

  it('with the profile form on it ends with «Запропонувати себе →», to the window over this map past the choice (D-170)', () => {
    render(
      <MemoryRouter initialEntries={['/?region=LVIV']}>
        <OriginInfo suggestSelf />
      </MemoryRouter>,
    )
    fireEvent.click(info())
    const link = within(screen.getByTestId('origin-hint')).getByRole('link', { name: DEFAULT_COPY['map.suggestSelf'] })
    expect(link.getAttribute('href')).toBe('/suggest?region=LVIV&who=self')
    cleanup()
    render(<OriginInfo />)
    fireEvent.click(info())
    expect(screen.queryByTestId('origin-hint-suggest')).toBeNull()
  })

  it('Escape or a tap anywhere else (the map) hides it; a tap on the hint keeps it', () => {
    render(
      <>
        <div data-testid="map" />
        <OriginInfo />
      </>,
    )
    fireEvent.click(info())
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByTestId('origin-hint')).toBeNull()
    fireEvent.click(info())
    fireEvent.pointerDown(screen.getByTestId('origin-hint'))
    expect(screen.getByTestId('origin-hint')).toBeTruthy()
    fireEvent.pointerDown(screen.getByTestId('map'))
    expect(screen.queryByTestId('origin-hint')).toBeNull()
  })
})

describe('DisciplineBar (map.discipline-bar, D-153)', () => {
  const names = DISCIPLINES.map((d) => DEFAULT_COPY[`discipline.${d}`])

  it('has a button for each of the 8 disciplines, named by it, with its badge glyph, in each variant', () => {
    for (const variant of DISCIPLINE_BARS) {
      render(<DisciplineBar variant={variant} selected={[]} onToggle={() => {}} />)
      const bar = screen.getByTestId('discipline-bar')
      expect(bar.classList.contains(`n-discipline-bar--${variant.toLowerCase().replace('_', '-')}`)).toBe(true)
      const group = screen.getByRole('group', { name: DEFAULT_COPY['map.disciplineBar'] })
      const buttons = within(group).getAllByRole('button')
      expect(buttons).toHaveLength(8)
      expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual(names)
      for (const name of names) expect(screen.getByRole('button', { name })).toBeTruthy()
      expect(buttons.map((b) => b.querySelector('svg')?.getAttribute('data-icon'))).toEqual(DISCIPLINES.map((d) => PIN_BADGE[d]))
      expect(buttons.every((b) => b.getAttribute('aria-pressed') === 'false')).toBe(true)
      cleanup()
    }
  })

  it('ICON_ROW shows the glyph only (the name in title), CHIPS and DOCK a short word of the name', () => {
    render(<DisciplineBar variant="ICON_ROW" selected={[]} onToggle={() => {}} />)
    const painting = screen.getByRole('button', { name: 'Живопис і графіка' })
    expect(painting.textContent).toBe('')
    expect(painting.getAttribute('title')).toBe('Живопис і графіка')
    expect(painting.className).toContain('n-map-button')
    cleanup()
    for (const variant of ['CHIPS', 'DOCK'] as const) {
      render(<DisciplineBar variant={variant} selected={[]} onToggle={() => {}} />)
      for (const d of DISCIPLINES) {
        const button = screen.getByRole('button', { name: DEFAULT_COPY[`discipline.${d}`] })
        const word = DEFAULT_COPY[`discipline.short.${d}`]
        expect(button.textContent).toBe(word)
        // what shows is in the name (WCAG 2.5.3)
        expect(DEFAULT_COPY[`discipline.${d}`].toLocaleLowerCase('uk')).toContain(word.toLocaleLowerCase('uk'))
      }
      cleanup()
    }
  })

  it('aria-pressed is the selection it is given; a tap asks to toggle that discipline, nothing more', () => {
    const onToggle = vi.fn()
    const { rerender } = render(<DisciplineBar variant="DOCK" selected={['LITERATURE']} onToggle={onToggle} />)
    const music = screen.getByRole('button', { name: 'Музика' })
    const books = screen.getByRole('button', { name: 'Література' })
    expect(music.getAttribute('aria-pressed')).toBe('false')
    expect(books.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(music)
    expect(onToggle).toHaveBeenCalledWith('MUSIC')
    // it shows what the filter holds, not its own idea of it
    expect(music.getAttribute('aria-pressed')).toBe('false')
    rerender(<DisciplineBar variant="DOCK" selected={['LITERATURE', 'MUSIC']} onToggle={onToggle} />)
    expect(music.getAttribute('aria-pressed')).toBe('true')
    expect(books.getAttribute('aria-pressed')).toBe('true')
  })
})

describe('BottomSheet', () => {
  it('closes on Escape', () => {
    const onClose = vi.fn()
    render(<BottomSheet label="Океан Ельзи" onClose={onClose}>x</BottomSheet>)
    expect(screen.getByRole('dialog', { name: 'Океан Ельзи' })).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
