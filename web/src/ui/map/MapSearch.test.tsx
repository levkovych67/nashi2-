import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { API_BASE } from '../../api/client'
import { server } from '../../api/mocks/node'
import { MapSearch } from './MapSearch'

function Where() {
  const { pathname, search } = useLocation()
  return <output data-testid="where">{pathname + search}</output>
}

function renderSearch(path = '/') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <MapSearch />
        <button type="button" data-testid="elsewhere">
          ▶
        </button>
        <Routes>
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const toggle = () => screen.getByTestId('search-toggle')
const field = () => screen.getByRole('combobox', { name: 'Пошук митця за ім\'ям' }) as HTMLInputElement
const type = (value: string) => fireEvent.change(field(), { target: { value } })
const options = () => screen.findAllByRole('option')
const names = (found: HTMLElement[]) => found.map((o) => o.querySelector('.n-search__name')!.textContent)
const marked = (option: HTMLElement) => [...option.querySelectorAll('mark')].map((m) => m.textContent)
const status = () => screen.getByTestId('search-status').textContent

/** Every search the page sends, answered with nobody (the fixtures are not asked). */
function recordSearches(): string[] {
  const sent: string[] = []
  server.use(
    http.get(API_BASE + '/musicians', ({ request }) => {
      sent.push(new URL(request.url).search)
      return HttpResponse.json({ items: [], page: 0, size: 20, totalItems: 0, totalPages: 0 })
    }),
  )
  return sent
}

afterEach(cleanup)

describe('MapSearch (D-175)', () => {
  it('closed, it is a round button «Пошук митця» with no field', () => {
    renderSearch()
    expect(toggle().getAttribute('aria-label')).toBe('Пошук митця')
    expect(toggle().getAttribute('title')).toBe('Пошук митця')
    expect(toggle().getAttribute('aria-expanded')).toBe('false')
    expect(toggle().classList.contains('n-button--icon')).toBe(true)
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(screen.getByTestId('map-search').dataset.open).toBeUndefined()
  })

  it('a press opens the field with the cursor in it; the button is now «Закрити пошук»', () => {
    renderSearch()
    fireEvent.click(toggle())
    expect(document.activeElement).toBe(field())
    expect(field().getAttribute('placeholder')).toBe('Ім\'я митця або гурту')
    expect(toggle().getAttribute('aria-label')).toBe('Закрити пошук')
    expect(toggle().getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByTestId('map-search').dataset.open).toBe('true')
    // nothing typed: no card under the field
    expect(screen.queryByTestId('search-panel')).toBeNull()
  })

  it('one letter asks for a second one and searches nothing', async () => {
    const sent = recordSearches()
    renderSearch()
    fireEvent.click(toggle())
    type('а')
    expect(status()).toBe('Введіть щонайменше дві літери')
    type('’а ')
    await new Promise((done) => setTimeout(done, 350))
    expect(status()).toBe('Введіть щонайменше дві літери')
    expect(sent).toEqual([])
  })

  it('from two letters it asks the API for the normalized query, the most relevant first', async () => {
    const sent = recordSearches()
    renderSearch()
    fireEvent.click(toggle())
    type('  Кам’янець   БЕНД ')
    await waitFor(() => expect(sent).toHaveLength(1))
    const params = new URLSearchParams(sent[0])
    expect(params.get('q')).toBe('камянець бенд')
    expect(params.get('sort')).toBe('RELEVANCE')
    expect(params.get('size')).toBe('20')
  })

  it('lists the found artists: the name with the found letters stronger, what they are and where from', async () => {
    renderSearch()
    fireEvent.click(toggle())
    type('дахаб')
    const found = await options()
    expect(names(found)).toEqual(['ДахаБраха'])
    expect(marked(found[0]!)).toEqual(['ДахаБ'])
    expect(found[0]!.querySelector('.n-search__text')!.textContent).toBe('Гурт · Київ')
    // the pin's own portrait beside the name
    expect(found[0]!.querySelector('.n-avatar')).not.toBeNull()
    const list = screen.getByRole('listbox', { name: 'Знайдені митці' })
    expect(field().getAttribute('aria-expanded')).toBe('true')
    expect(field().getAttribute('aria-controls')).toBe(list.id)
    // the count is spoken, not shown
    await waitFor(() => expect(status()).toBe('Знайдено: 1'))
    expect(screen.getByTestId('search-status').dataset.quiet).toBe('true')
  })

  it('finds the words of the query in any order', async () => {
    renderSearch()
    fireEvent.click(toggle())
    type('ткачук анат')
    const found = await options()
    expect(names(found)).toEqual(['Анатолій Ткачук'])
    expect(marked(found[0]!)).toEqual(['Анат', 'Ткачук'])
  })

  it('says when there are more names than it shows', async () => {
    renderSearch()
    fireEvent.click(toggle())
    type('ан')
    expect(await options()).toHaveLength(20)
    expect(screen.getByTestId('search-more').textContent).toBe('Показано перших 20 із 24. Уточніть запит')
    // names that start with the query come before those with it inside a word
    const all = names(await options())
    const firstInside = all.findIndex((n) => !/(^|[ -])ан/i.test(n!))
    expect(firstInside).toBeGreaterThan(0)
    expect(all.slice(firstInside).every((n) => !/^ан/i.test(n!))).toBe(true)
  })

  it('a press on a name opens the artist by the map’s ?musician= and closes the search', async () => {
    renderSearch('/?region=LVIV')
    fireEvent.click(toggle())
    type('дахаб')
    fireEvent.click((await options())[0]!)
    expect(screen.getByTestId('where').textContent).toBe('/?region=LVIV&musician=dakhabrakha')
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(screen.queryByTestId('search-panel')).toBeNull()
    expect(toggle().getAttribute('aria-label')).toBe('Пошук митця')
  })

  it('Enter takes the first name; ↓ and ↑ choose another, which the field names to a screen reader', async () => {
    renderSearch()
    fireEvent.click(toggle())
    type('анд')
    const found = await options()
    expect(found.length).toBeGreaterThan(2)
    expect(field().getAttribute('aria-activedescendant')).toBeNull()
    fireEvent.keyDown(field(), { key: 'ArrowDown' })
    fireEvent.keyDown(field(), { key: 'ArrowDown' })
    expect(field().getAttribute('aria-activedescendant')).toBe(found[1]!.id)
    expect(found[1]!.getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(field(), { key: 'ArrowUp' })
    expect(found[0]!.getAttribute('aria-selected')).toBe('true')
    // from the first, ↑ goes round to the last
    fireEvent.keyDown(field(), { key: 'ArrowUp' })
    expect(found[found.length - 1]!.getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(field(), { key: 'ArrowDown' })
    fireEvent.keyDown(field(), { key: 'ArrowDown' })
    fireEvent.keyDown(field(), { key: 'Enter' })
    expect(screen.getByTestId('where').textContent).toBe(`/?musician=${found[1]!.dataset.slug}`)
  })

  it('Enter with no name chosen takes the first', async () => {
    renderSearch()
    fireEvent.click(toggle())
    type('анд')
    const first = (await options())[0]!
    await waitFor(() => expect(status()).not.toBe(''))
    fireEvent.keyDown(field(), { key: 'Enter' })
    expect(screen.getByTestId('where').textContent).toBe(`/?musician=${first.dataset.slug}`)
  })

  it('keeps the names on screen while the next ones load, and Enter does not open what the query no longer asks for', async () => {
    renderSearch()
    fireEvent.click(toggle())
    type('ан')
    const before = names(await options())
    type('дахаб')
    // at once, before the pause and the answer: the same names, marked busy
    expect(names(screen.getAllByRole('option'))).toEqual(before)
    expect(screen.getByRole('listbox').getAttribute('aria-busy')).toBe('true')
    fireEvent.keyDown(field(), { key: 'Enter' })
    expect(screen.getByTestId('where').textContent).toBe('/')
    await waitFor(() => expect(names(screen.getAllByRole('option'))).toEqual(['ДахаБраха']))
    expect(screen.getByRole('listbox').getAttribute('aria-busy')).toBeNull()
  })

  it('forgets the names when the field is emptied: the next search does not start from the old list', async () => {
    renderSearch()
    fireEvent.click(toggle())
    type('ан')
    await options()
    type('')
    expect(screen.queryByTestId('search-panel')).toBeNull()
    type('да')
    expect(screen.queryAllByRole('option')).toHaveLength(0)
    expect(status()).toBe('Шукаємо…')
  })

  it('Escape closes the search and gives the focus back to its button, and stops there', async () => {
    renderSearch()
    let escapes = 0
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) escapes++
    }
    document.addEventListener('keydown', onKey)
    fireEvent.click(toggle())
    type('дахаб')
    await options()
    fireEvent.keyDown(field(), { key: 'Escape' })
    document.removeEventListener('keydown', onKey)
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(document.activeElement).toBe(toggle())
    expect(escapes).toBe(0)
    // opened again, it is empty
    fireEvent.click(toggle())
    expect(field().value).toBe('')
  })

  it('× closes it; a press anywhere else closes it; a press inside does not', async () => {
    renderSearch()
    fireEvent.click(toggle())
    type('дахаб')
    await options()
    fireEvent.pointerDown(screen.getByTestId('search-panel'))
    fireEvent.pointerDown(field())
    expect(screen.getByRole('combobox')).toBeTruthy()
    fireEvent.pointerDown(screen.getByTestId('elsewhere'))
    expect(screen.queryByRole('combobox')).toBeNull()
    fireEvent.click(toggle())
    fireEvent.click(toggle())
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(document.activeElement).toBe(toggle())
  })

  it('closes when Tab takes the focus to another control, not when the field only loses it (a keyboard put away)', () => {
    renderSearch()
    fireEvent.click(toggle())
    fireEvent.blur(field(), { relatedTarget: null })
    expect(screen.getByRole('combobox')).toBeTruthy()
    fireEvent.blur(field(), { relatedTarget: toggle() })
    expect(screen.getByRole('combobox')).toBeTruthy()
    fireEvent.blur(field(), { relatedTarget: screen.getByTestId('elsewhere') })
    expect(screen.queryByRole('combobox')).toBeNull()
  })

  it('nobody found: it says so and offers to suggest the artist, keeping the map’s filters', async () => {
    renderSearch('/?region=LVIV')
    fireEvent.click(toggle())
    type('  Qqqq ')
    await waitFor(() => expect(status()).toBe('Нікого не знайшли за запитом «Qqqq».'))
    expect(screen.getByTestId('search-status').dataset.quiet).toBeUndefined()
    expect(screen.queryByRole('listbox')).toBeNull()
    const suggest = screen.getByRole('link', { name: 'Запропонувати митця' })
    expect(suggest.getAttribute('href')).toBe('/suggest?region=LVIV')
    fireEvent.click(suggest)
    expect(screen.getByTestId('where').textContent).toBe('/suggest?region=LVIV')
    expect(screen.queryByRole('combobox')).toBeNull()
  })

  it('a search that fails after one that worked shows the failure, not the earlier names', async () => {
    renderSearch()
    fireEvent.click(toggle())
    type('ан')
    await options()
    server.use(http.get(API_BASE + '/musicians', () => HttpResponse.json({ title: 'x', status: 500 }, { status: 500 })))
    type('дахаб')
    await waitFor(() => expect(status()).toBe('Не вдалося виконати пошук.'))
    expect(screen.queryAllByRole('option')).toHaveLength(0)
    expect(within(screen.getByTestId('search-panel')).getByRole('button', { name: 'Спробувати ще' })).toBeTruthy()
  })

  it('a failed search says so and can be tried again', async () => {
    server.use(http.get(API_BASE + '/musicians', () => HttpResponse.json({ title: 'x', status: 500 }, { status: 500 })))
    renderSearch()
    fireEvent.click(toggle())
    type('дахаб')
    await waitFor(() => expect(status()).toBe('Не вдалося виконати пошук.'))
    server.resetHandlers()
    fireEvent.click(within(screen.getByTestId('search-panel')).getByRole('button', { name: 'Спробувати ще' }))
    expect(names(await options())).toEqual(['ДахаБраха'])
  })
})
