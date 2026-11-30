import { expect, test, type Page } from '@playwright/test'
import { text } from './helpers/map'

// Phone viewport 390x664 (the iPhone 13 profile, shorter than 844 because of the browser bars): the profile window
// sits 8 px in from the screen edges below the top bar, its × always in reach; the profile scrolls inside the window,
// the page behind does not.
test.beforeEach(({ isMobile }) => test.skip(!isMobile, 'phone layout'))

async function expectWindowFits(page: Page) {
  const panel = page.getByTestId('musician-preview')
  const box = (await panel.boundingBox())!
  const bar = (await page.locator('.n-topbar').boundingBox())!
  const view = page.viewportSize()!
  expect(Math.round(box.x)).toBe(8)
  expect(Math.round(view.width - box.x - box.width)).toBe(8)
  expect(Math.round(view.height - box.y - box.height)).toBe(8)
  expect(Math.round(box.y - (bar.y + bar.height))).toBe(8)
  await expect(panel.getByRole('button', { name: text('common.close') })).toBeInViewport({ ratio: 1 })
}

test('with a fragment playing: the window fits the phone, the × and the stop button are in reach', async ({ page }) => {
  await page.goto('/?musician=okean-elzy')
  const card = page.getByTestId('musician-preview')
  await expect(card.getByTestId('musician-name')).toBeVisible({ timeout: 15_000 })
  const play = card.getByRole('button', { name: text('preview.play') })
  await play.scrollIntoViewIfNeeded()
  await play.tap()
  await expect(card.getByTestId('audio-caption')).toBeVisible()
  await expect(card.getByRole('button', { name: text('preview.stop') })).toBeInViewport({ ratio: 1 })
  await expectWindowFits(page)
})

test('the profile scrolls inside the window down to its last card; the page stays put', async ({ page }) => {
  await page.goto('/?musician=okean-elzy')
  const card = page.getByTestId('musician-preview')
  await expect(card.getByTestId('musician-biography')).toBeVisible({ timeout: 15_000 })
  const body = card.locator('.n-dialog__body')
  expect(await body.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)
  expect(await body.evaluate((el) => getComputedStyle(el).overscrollBehaviorY)).toBe('contain')
  await body.evaluate((el) => el.scrollTo(0, el.scrollHeight))
  await expect(card.getByTestId('musician-music-links')).toBeInViewport()
  await expectWindowFits(page)
  expect(await page.evaluate(() => [window.scrollY, document.scrollingElement!.scrollTop])).toEqual([0, 0])
})

test('a musician without works: the notice and its link to the suggestion form', async ({ page }) => {
  await page.goto('/?musician=999')
  const card = page.getByTestId('musician-preview')
  const notice = card.getByTestId('musician-no-works')
  await expect(notice).toBeVisible({ timeout: 15_000 })
  await expect(notice.getByRole('heading', { name: text('musician.noWorks.title') })).toBeVisible()
  await expect(card.getByTestId('musician-materials')).toHaveCount(0)
  await notice.getByRole('link', { name: text('musician.noWorks.cta') }).tap()
  await expect(page).toHaveURL(/\/suggest$/)
})
