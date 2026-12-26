import { expect, test, type Page } from '@playwright/test'
import { text } from './helpers/map'

const toggle = (page: Page) => page.getByTestId('search-toggle')
const field = (page: Page) => page.getByRole('combobox', { name: text('search.label') })
const options = (page: Page) => page.getByRole('option')
const box = async (page: Page, testId: string) => (await page.getByTestId(testId).boundingBox())!

// the field's width follows the button's press over 250 ms; measure it once it has settled
const settled = (page: Page) =>
  page.evaluate(() => Promise.all(document.querySelector('.n-search__pill')!.getAnimations().map((a) => a.finished)))

test('the search is a round button left of ▶; a press draws it out into a field and no other button moves (D-175)', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByTestId('radio-play')).toBeVisible()
  const closed = await box(page, 'search-toggle')
  const play = await box(page, 'radio-play')
  const info = await box(page, 'origin-info')
  // the same 44 px circle as its neighbours, on their line, 8 px left of ▶
  expect([closed.width, closed.height]).toEqual([44, 44])
  expect(closed.y).toBe(play.y)
  expect(play.x - (closed.x + closed.width)).toBe(8)
  await expect(toggle(page)).toHaveAttribute('aria-label', text('search.open'))

  await toggle(page).click()
  await expect(field(page)).toBeFocused()
  await settled(page)
  const pill = (await page.locator('.n-search__pill').boundingBox())!
  const stage = (await page.locator('.n-map-stage').boundingBox())!
  // the field grew to the left: its right end is where the round button was, and the × is at that end
  expect(pill.x + pill.width).toBe(closed.x + closed.width)
  expect(pill.height).toBe(44)
  expect(await box(page, 'search-toggle')).toEqual(closed)
  await expect(toggle(page)).toHaveAttribute('aria-label', text('search.close'))
  // 360 px where there is room; on a phone from the row's left edge to ▶
  const phone = stage.width < 640
  expect(pill.width).toBe(phone ? stage.width - 2 * 12 - 2 * (44 + 8) : 360)
  if (phone) expect(pill.x).toBe(stage.x + 12)
  // ▶ and the «i» stay where they were
  expect(await box(page, 'radio-play')).toEqual(play)
  expect(await box(page, 'origin-info')).toEqual(info)
  // nothing scrolls sideways
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

  await toggle(page).click()
  await expect(field(page)).toHaveCount(0)
  await settled(page)
  expect((await page.locator('.n-search__pill').boundingBox())!.width).toBe(44)
})

test('typing a name lists the artists; choosing one flies to the pin and opens the profile window', async ({ page }) => {
  await page.goto('/')
  await toggle(page).click()
  await field(page).fill('океан')
  await expect(options(page).first()).toContainText('Океан Ельзи')
  await expect(options(page).first().locator('mark')).toHaveText('Океан')
  // the names are a card under the field, inside the map, and the field keeps the cursor
  const panel = await box(page, 'search-panel')
  const pill = (await page.locator('.n-search__pill').boundingBox())!
  const stage = (await page.locator('.n-map-stage').boundingBox())!
  expect(panel.y).toBe(pill.y + pill.height + 8)
  expect(panel.x).toBeGreaterThanOrEqual(stage.x)
  expect(panel.x + panel.width).toBeLessThanOrEqual(stage.x + stage.width)
  expect(panel.y + panel.height).toBeLessThanOrEqual(stage.y + stage.height)
  await expect(field(page)).toBeFocused()

  await options(page).first().click()
  await expect(page.getByRole('dialog', { name: 'Океан Ельзи' })).toBeVisible({ timeout: 15_000 })
  await expect(page).not.toHaveURL(/musician=/)
  // the search is closed and empty again
  await expect(field(page)).toHaveCount(0)
  await expect(toggle(page)).toHaveAttribute('aria-label', text('search.open'))
})

test('the keyboard works the search: words in any order, ↓ and Enter choose, Escape closes', async ({ page }) => {
  await page.goto('/')
  await toggle(page).click()
  await page.keyboard.type('ельзи океан')
  await expect(options(page)).toHaveCount(1)
  await expect(options(page).first().locator('mark')).toHaveText(['Океан', 'Ельзи'])
  await page.keyboard.press('Escape')
  await expect(field(page)).toHaveCount(0)
  await expect(toggle(page)).toBeFocused()

  await page.keyboard.press('Enter')
  await page.keyboard.type('ан')
  await expect(options(page)).toHaveCount(20)
  await expect(page.getByTestId('search-more')).toBeVisible()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  const second = options(page).nth(1)
  await expect(second).toHaveAttribute('aria-selected', 'true')
  const name = (await second.locator('.n-search__name').textContent())!
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog', { name })).toBeVisible({ timeout: 15_000 })
})

test('a press on the map closes the search; nobody found offers to suggest the artist', async ({ page }) => {
  await page.goto('/')
  await toggle(page).click()
  await field(page).fill('qqqq')
  await expect(page.getByTestId('search-status')).toHaveText(text('search.empty').replace('{query}', 'qqqq'))
  const stage = (await page.locator('.n-map-stage').boundingBox())!
  await page.mouse.click(stage.x + stage.width / 2, stage.y + stage.height * 0.7)
  await expect(field(page)).toHaveCount(0)

  await toggle(page).click()
  await field(page).fill('qqqq')
  await page.getByTestId('search-suggest').click()
  await expect(page).toHaveURL(/\/suggest/)
})
