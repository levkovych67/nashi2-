import { expect, test } from '@playwright/test'
import pinsFile from '../../contracts/fixtures/map-pins.json' with { type: 'json' }
import { dotsCount, mapEl, openFilters, text } from './helpers/map'

const pins = pinsFile.pins
// a first visit opens on the musicians (D-154): ?discipline=MUSIC, the other types come in the background
const musicians = pins.filter((p) => p.disciplines.includes('MUSIC'))
const lviv = musicians.filter((p) => p.region === 'LVIV').length
const activeName = (count: number) => text('filters.activeAria').replace('{count}', String(count))

test('region filter writes URL, survives reload, reset clears', async ({ page, isMobile }) => {
  await page.goto('/')
  await expect(mapEl(page)).toHaveAttribute('data-level', 'DOTS')
  await expect.poll(() => dotsCount(page)).toBe(musicians.length)
  await expect(page).toHaveURL(/[?&]discipline=MUSIC\b/)

  await openFilters(page, isMobile)
  await page.getByRole('checkbox', { name: /Львівська область/ }).check()
  await page.getByRole('button', { name: text('filters.apply') }).click()
  await expect(page).toHaveURL(/[?&]region=LVIV\b/)
  await expect.poll(() => dotsCount(page)).toBe(lviv)
  if (isMobile) {
    // a round button: the dot says filters are on, only its name says how many (D-101)
    const button = page.getByTestId('filters-open')
    // the region and the musicians the map opened on
    await expect(button).toHaveAccessibleName(activeName(2))
    await expect(button).toHaveAttribute('data-active', 'true')
    await expect(button).toHaveText('')
  }

  await page.reload()
  await expect(page).toHaveURL(/[?&]region=LVIV\b/)
  await expect.poll(() => dotsCount(page)).toBe(lviv)

  await openFilters(page, isMobile)
  await page.getByRole('button', { name: text('filters.reset') }).click()
  // «Скинути» clears the types too: everyone
  await expect(page).not.toHaveURL(/region=|discipline=/)
  await expect.poll(() => dotsCount(page)).toBe(pins.length)
  if (isMobile) await expect(page.getByTestId('filters-open')).toHaveAccessibleName(text('filters.title'))
})

test('?region=LVIV draws only the LVIV musicians from the fixtures', async ({ page }) => {
  await page.goto('/?region=LVIV')
  await expect.poll(() => dotsCount(page)).toBe(lviv)
})

test('the region list is searchable and several regions combine', async ({ page, isMobile }) => {
  await page.goto('/')
  await openFilters(page, isMobile)
  await page.getByRole('searchbox').fill('льв')
  await expect(page.getByRole('group', { name: text('filters.region') }).getByRole('checkbox')).toHaveCount(1)
  await page.getByRole('checkbox', { name: /Львівська область/ }).check()
  await page.getByRole('searchbox').fill('')
  await page.getByRole('checkbox', { name: /Київська область/ }).check()
  await page.getByRole('button', { name: text('filters.apply') }).click()
  await expect(page).toHaveURL(/region=LVIV(,|%2C)KYIV\b/)
  const expected = musicians.filter((p) => p.region === 'LVIV' || p.region === 'KYIV').length
  await expect.poll(() => dotsCount(page)).toBe(expected)
})

test('on a phone the filter sheet keeps close, apply and reset on screen', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'the sheet is a phone layout')
  await page.goto('/')
  await openFilters(page, true)
  const close = page.getByRole('button', { name: text('common.close') })
  const apply = page.getByRole('button', { name: text('filters.apply') })
  const reset = page.getByRole('button', { name: text('filters.reset') })
  for (const button of [close, apply, reset]) await expect(button).toBeInViewport({ ratio: 1 })

  // one scroller: the region list scrolls, the sheet does not
  const list = page.getByRole('group', { name: text('filters.region') })
  await list.evaluate((el) => el.scrollTo(0, el.scrollHeight))
  await expect(page.getByRole('checkbox').last()).toBeInViewport()
  for (const button of [close, apply, reset]) await expect(button).toBeInViewport({ ratio: 1 })
  const sheet = page.getByTestId('filters-sheet')
  expect(await sheet.evaluate((el) => el.scrollHeight <= el.clientHeight + 1)).toBe(true)
  const body = sheet.locator('.n-sheet__body')
  expect(await body.evaluate((el) => el.scrollHeight <= el.clientHeight + 1)).toBe(true)
})

test('«Тип митця» narrows the map to the artists of the disciplines, with the regions, and survives a reload (D-145)', async ({ page, isMobile }) => {
  const painters = pins.filter((p) => p.disciplines.includes('PAINTING'))
  const paintersInLviv = painters.filter((p) => p.region === 'LVIV')
  expect(painters.length).toBeGreaterThan(1)
  await page.goto('/')
  await expect.poll(() => dotsCount(page)).toBe(musicians.length)

  await openFilters(page, isMobile)
  const kinds = page.getByRole('group', { name: text('filters.discipline') })
  // the map opened on the musicians: their chip is on; the painters instead
  await expect(kinds.getByRole('checkbox', { name: new RegExp(text('discipline.MUSIC')) })).toBeChecked()
  await kinds.getByRole('checkbox', { name: new RegExp(text('discipline.MUSIC')) }).uncheck()
  // every discipline of the fixtures has artists; each chip names it and counts them
  await expect(kinds.getByRole('checkbox')).toHaveCount(8)
  await expect(kinds.locator('label').filter({ hasText: text('discipline.PAINTING') })).toContainText(String(painters.length))
  await kinds.getByRole('checkbox', { name: new RegExp(text('discipline.PAINTING')) }).check()
  await page.getByRole('button', { name: text('filters.apply') }).click()
  await expect(page).toHaveURL(/[?&]discipline=PAINTING\b/)
  await expect.poll(() => dotsCount(page)).toBe(painters.length)
  if (isMobile) await expect(page.getByTestId('filters-open')).toHaveAccessibleName(activeName(1))

  await page.reload()
  await expect.poll(() => dotsCount(page)).toBe(painters.length)
  await openFilters(page, isMobile)
  await page.getByRole('checkbox', { name: /Львівська область/ }).check()
  await page.getByRole('button', { name: text('filters.apply') }).click()
  await expect(page).toHaveURL(/discipline=PAINTING/)
  await expect(page).toHaveURL(/region=LVIV/)
  await expect.poll(() => dotsCount(page)).toBe(paintersInLviv.length)

  await openFilters(page, isMobile)
  await page.getByRole('button', { name: text('filters.reset') }).click()
  await expect(page).not.toHaveURL(/discipline=/)
  await expect.poll(() => dotsCount(page)).toBe(pins.length)
})

test('?discipline=LITERATURE,ACTING draws the writers and the actors, a pin of two counted once', async ({ page }) => {
  await page.goto('/?discipline=LITERATURE,ACTING')
  const expected = pins.filter((p) => p.disciplines.some((d) => d === 'LITERATURE' || d === 'ACTING')).length
  await expect.poll(() => dotsCount(page)).toBe(expected)
})

test('the artist types at the bottom (D-153) are «Тип митця»: the sheet lights them, a press filters and shows in the sheet', async ({ page, isMobile }) => {
  await page.goto('/?region=LVIV&discipline=PAINTING')
  const bar = page.getByTestId('discipline-bar')
  await expect(bar.getByRole('button', { name: text('discipline.PAINTING') })).toHaveAttribute('aria-pressed', 'true')
  await expect(bar.getByRole('button', { name: text('discipline.MUSIC') })).toHaveAttribute('aria-pressed', 'false')

  await bar.getByRole('button', { name: text('discipline.MUSIC') }).click()
  await expect(bar.getByRole('button', { name: text('discipline.MUSIC') })).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => new URL(page.url()).searchParams.get('discipline')).toBe('PAINTING,MUSIC')
  // the region chosen in the sheet stays
  expect(new URL(page.url()).searchParams.get('region')).toBe('LVIV')
  const expected = pins.filter((p) => p.region === 'LVIV' && p.disciplines.some((d) => d === 'PAINTING' || d === 'MUSIC')).length
  await expect.poll(() => dotsCount(page)).toBe(expected)
  if (isMobile) await expect(page.getByTestId('filters-open')).toHaveAccessibleName(activeName(3))

  await openFilters(page, isMobile)
  const kinds = page.getByRole('group', { name: text('filters.discipline') })
  await expect(kinds.getByRole('checkbox', { name: new RegExp(text('discipline.MUSIC')) })).toBeChecked()
  await expect(kinds.getByRole('checkbox', { name: new RegExp(text('discipline.PAINTING')) })).toBeChecked()
})
