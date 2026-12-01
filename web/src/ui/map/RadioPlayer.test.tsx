import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { components } from '../../api/types.gen'
import { RadioButton } from './RadioButton'
import { PLAYER_HEIGHT_VAR, radioEmbedSrc, RadioPlayer } from './RadioPlayer'

type MapPin = components['schemas']['MapPin']
type MusicEmbed = components['schemas']['MusicEmbed']

const pin: MapPin = {
  id: 'p1', slug: 'dakhabrakha', name: 'ДахаБраха', kind: 'BAND', lon: 30.52, lat: 50.45, region: 'KYIV_CITY', placeId: 'Q1899',
  hasAudio: true, hasTrack: true, thumbUrl: 'https://img.example/d.jpg', disciplines: ['MUSIC'],
}
const track: MusicEmbed = { provider: 'DEEZER', kind: 'TRACK', externalId: '78453200', title: 'Шо з-под дуба', url: 'https://www.deezer.com/track/78453200' }

afterEach(cleanup)

describe('RadioButton (D-97)', () => {
  it('▶ plays random music; while the player is open it is ⏭, the next one', () => {
    const onPlay = vi.fn()
    const { rerender } = render(<RadioButton open={false} disabled={false} onPlay={onPlay} />)
    fireEvent.click(screen.getByRole('button', { name: 'Грати випадкову музику' }))
    expect(onPlay).toHaveBeenCalledTimes(1)
    rerender(<RadioButton open disabled={false} onPlay={onPlay} />)
    expect(screen.getByTestId('radio-play')).toBe(screen.getByRole('button', { name: 'Наступний випадковий' }))
  })

  it('is off until the pins have loaded', () => {
    render(<RadioButton open={false} disabled onPlay={() => {}} />)
    expect((screen.getByTestId('radio-play') as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('RadioPlayer (D-99, D-100)', () => {
  it('🔀 in the player takes another random musician and song (D-119)', () => {
    const onShuffle = vi.fn()
    render(<RadioPlayer radio={{ status: 'playing', pin, track }} placeName="Київ" onShowOnMap={() => {}} onShuffle={onShuffle} onClose={() => {}} />)
    const shuffle = screen.getByRole('button', { name: 'Інший виконавець, інша пісня' })
    expect(shuffle.getAttribute('title')).toBe('Інший виконавець, інша пісня')
    expect(shuffle.getAttribute('data-testid')).toBe('radio-shuffle')
    fireEvent.click(shuffle)
    expect(onShuffle).toHaveBeenCalledTimes(1)
  })

  it('names the musician and the place, and plays the official Deezer widget at once', () => {
    render(<RadioPlayer radio={{ status: 'playing', pin, track }} placeName="Київ" onShowOnMap={() => {}} onShuffle={() => {}} onClose={() => {}} />)
    const player = screen.getByRole('region', { name: 'Випадкова музика' })
    expect(screen.getByTestId('radio-name').textContent).toBe('ДахаБраха')
    expect(player.textContent).toContain('Київ')
    const frame = player.querySelector('iframe')!
    expect(frame.getAttribute('src')).toBe('https://widget.deezer.com/widget/auto/track/78453200?autoplay=true')
    expect(frame.getAttribute('allow')).toBe('autoplay; encrypted-media; clipboard-write')
    expect(frame.getAttribute('height')).toBe('150')
    expect(frame.getAttribute('title')).toBe('Deezer: Шо з-под дуба')
  })

  it('while the track loads: the name at once, the widget space held', () => {
    render(<RadioPlayer radio={{ status: 'loading', pin }} placeName="Київ" onShowOnMap={() => {}} onShuffle={() => {}} onClose={() => {}} />)
    expect(screen.getByTestId('radio-name').textContent).toBe('ДахаБраха')
    expect(screen.getByRole('status').textContent).toBe('Завантаження…')
    expect(document.querySelector('iframe')).toBeNull()
  })

  it('📍 shows the pin on the map, × closes', () => {
    const onShowOnMap = vi.fn()
    const onClose = vi.fn()
    render(<RadioPlayer radio={{ status: 'playing', pin, track }} placeName="" onShowOnMap={onShowOnMap} onShuffle={() => {}} onClose={onClose} />)
    fireEvent.click(screen.getByRole('button', { name: 'Показати на карті' }))
    expect(onShowOnMap).toHaveBeenCalledWith(pin)
    fireEvent.click(screen.getByRole('button', { name: 'Закрити плеєр' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('sets the player height on the map stage for the controls under it, and clears it when it closes (D-103)', () => {
    const stage = document.createElement('div')
    document.body.appendChild(stage)
    const { unmount } = render(<RadioPlayer radio={{ status: 'loading', pin }} placeName="" onShowOnMap={() => {}} onShuffle={() => {}} onClose={() => {}} />, {
      container: stage,
    })
    expect(stage.style.getPropertyValue(PLAYER_HEIGHT_VAR)).toMatch(/^\d+px$/)
    unmount()
    expect(stage.style.getPropertyValue(PLAYER_HEIGHT_VAR)).toBe('')
    stage.remove()
  })

  it('radioEmbedSrc adds autoplay to the widget address', () => {
    expect(radioEmbedSrc(track)).toBe('https://widget.deezer.com/widget/auto/track/78453200?autoplay=true')
    expect(radioEmbedSrc({ ...track, externalId: 'x' })).toBeNull()
  })
})
