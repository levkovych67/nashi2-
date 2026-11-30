import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { UnsavedSuggestion } from './SuggestForm'
import { requestSuggestClose } from './suggestClose'
import { SuggestWindow } from './SuggestWindow'

// The form itself is covered by SuggestForm.test; here a stand-in reports what closing would lose.
vi.mock('../variants', () => ({
  resolveVariant: () =>
    function FakeForm({ onUnsavedChange }: { onUnsavedChange(u: UnsavedSuggestion): void }) {
      return (
        <div data-testid="fake-form">
          <button type="button" onClick={() => onUnsavedChange('photos')}>add a photo</button>
          <button type="button" onClick={() => onUnsavedChange('sending')}>send</button>
          <button type="button" onClick={() => onUnsavedChange(null)}>clear</button>
        </div>
      )
    },
}))

function setup() {
  const onClose = vi.fn()
  const plus = document.createElement('a')
  plus.dataset.testid = 'suggest-open'
  plus.href = '#'
  document.body.appendChild(plus)
  const main = document.createElement('main')
  main.className = 'n-main'
  document.body.appendChild(main)
  const view = render(<SuggestWindow onClose={onClose} />)
  return { ...view, onClose, plus, main }
}

afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
})

describe('SuggestWindow (D-122)', () => {
  it('a modal window named by its title, the form inside; the map under the bar inert, the bar not', () => {
    const { main } = setup()
    const dialog = screen.getByRole('dialog', { name: 'Запропонувати музиканта' })
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(dialog.id).toBe('suggest-window')
    expect(screen.getByTestId('fake-form')).toBeTruthy()
    expect(document.activeElement).toBe(dialog)
    expect(main.hasAttribute('inert')).toBe(true)
  })

  it('a click on the backdrop does not close it; ×, Escape and the bar’s «−» do', () => {
    const { onClose } = setup()
    fireEvent.click(screen.getByTestId('dialog-backdrop'))
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Закрити' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    cleanup()
    const again = setup()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(again.onClose).toHaveBeenCalledTimes(1)
    cleanup()
    const third = setup()
    act(() => void requestSuggestClose())
    expect(third.onClose).toHaveBeenCalledTimes(1)
  })

  it('with photos added it asks first; «Повернутися до форми» keeps it, «Закрити» closes', () => {
    const { onClose } = setup()
    fireEvent.click(screen.getByText('add a photo'))
    fireEvent.click(screen.getByRole('button', { name: 'Закрити' }))
    const ask = screen.getByRole('alertdialog', { name: 'Закрити пропозицію?' })
    expect(ask.textContent).toContain('Додані фото не збережуться')
    expect(onClose).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Повернутися до форми' }))
    fireEvent.click(screen.getByRole('button', { name: 'Повернутися до форми' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
    // Escape asks too, and Escape again only dismisses the question
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.getByRole('alertdialog')).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Закрити' }))
    // the × behind the question is inert meanwhile
    expect(document.querySelector('.n-dialog__close')?.hasAttribute('inert')).toBe(true)
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Закрити' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('an Escape an inner control already used (a list closing) does not close the window', () => {
    const { onClose } = setup()
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    event.preventDefault()
    document.dispatchEvent(event)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('a sending in progress: the question says it would not be sent', () => {
    setup()
    fireEvent.click(screen.getByText('send'))
    act(() => void requestSuggestClose())
    expect(screen.getByRole('alertdialog').textContent).toContain('її не буде надіслано')
  })

  it('nothing left to lose (the text is in the draft): no question', () => {
    const { onClose } = setup()
    fireEvent.click(screen.getByText('add a photo'))
    fireEvent.click(screen.getByText('clear'))
    fireEvent.click(screen.getByRole('button', { name: 'Закрити' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('on close the focus goes back to the «+», the map is usable again, and «−» has nothing to ask', () => {
    const { plus, main, unmount } = setup()
    unmount()
    expect(document.activeElement).toBe(plus)
    expect(main.hasAttribute('inert')).toBe(false)
    expect(requestSuggestClose()).toBe(false)
  })
})
