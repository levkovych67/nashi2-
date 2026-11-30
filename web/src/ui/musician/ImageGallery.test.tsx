import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { components } from '../../api/types.gen'
import { CopyContext, createCopy } from '../../core/i18n/copy'
import { ImageGallery } from './ImageGallery'

type Image = components['schemas']['Image']

const t = createCopy({})
const image = (n: number): Image => ({ url: `https://img.example/${n}.jpg`, thumbUrl: `https://img.example/${n}-t.jpg`, alt: `Фото ${n}`, credit: null })

function renderGallery(images: Image[]) {
  return render(
    <CopyContext.Provider value={t}>
      <ImageGallery images={images} name="Океан Ельзи" />
    </CopyContext.Provider>,
  )
}

const portrait = () => screen.getByTestId('musician-image').querySelector('img')
const thumbs = () => screen.queryAllByRole('button', { name: /^Фото \d$/ })

afterEach(cleanup)

describe('ImageGallery', () => {
  it('drops a thumbnail that fails to load from the strip', () => {
    renderGallery([image(1), image(2), image(3)])
    expect(thumbs()).toHaveLength(3)
    fireEvent.error(thumbs()[1].querySelector('img')!)
    expect(thumbs()).toHaveLength(2)
    expect(document.querySelector('img[src$="2-t.jpg"]')).toBeNull()
    // numbered by what is left, no gap
    expect(thumbs().map((b) => b.getAttribute('aria-label'))).toEqual(['Фото 1', 'Фото 2'])
  })

  it('a portrait that fails gives way to the next photo, and its thumbnail leaves the strip', () => {
    renderGallery([image(1), image(2), image(3)])
    expect(portrait()?.getAttribute('src')).toBe(image(1).url)
    fireEvent.error(portrait()!)
    expect(portrait()?.getAttribute('src')).toBe(image(2).url)
    expect(thumbs()).toHaveLength(2)
    expect(thumbs()[0].getAttribute('aria-pressed')).toBe('true')
  })

  it('a chosen photo that fails moves on to the one after it', () => {
    renderGallery([image(1), image(2), image(3)])
    fireEvent.click(thumbs()[1])
    expect(portrait()?.getAttribute('src')).toBe(image(2).url)
    fireEvent.error(portrait()!)
    expect(portrait()?.getAttribute('src')).toBe(image(3).url)
  })

  it('shows the initials when every photo fails, and no strip of one', () => {
    renderGallery([image(1), image(2)])
    fireEvent.error(portrait()!)
    expect(thumbs()).toHaveLength(0) // one photo left: no strip
    fireEvent.error(portrait()!)
    expect(portrait()).toBeNull()
    expect(screen.getByTestId('musician-image').textContent).toBe('ОЕ')
  })
})
