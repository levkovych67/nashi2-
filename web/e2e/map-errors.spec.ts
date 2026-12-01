import { expect, test, type Page } from '@playwright/test'
import { dotsCount, mapEl, text } from './helpers/map'

// The mock API answers the map endpoints with an error while window.__nashiMockFail names them (see mocks/handlers.ts).
const failWith = (page: Page, fail: Record<string, number | 'network'>) =>
  page.addInitScript((f) => (window.__nashiMockFail = f), fail)
const recover = (page: Page) => page.evaluate(() => delete window.__nashiMockFail)

test('API down: the map says so instead of staying empty, and retry loads it', async ({ page }) => {
  await failWith(page, { '/map/dots': 'network', '/map/regions': 'network', '/map/places': 'network', '/filters': 'network', '/config/public': 'network' })
  await page.goto('/')
  const alert = page.getByTestId('map-error')
  await expect(alert).toContainText(text('errors.network'), { timeout: 15_000 })

  await recover(page)
  await alert.getByRole('button', { name: text('errors.retry') }).click()
  await expect(alert).toBeHidden()
  await expect(mapEl(page)).toHaveAttribute('data-level', 'DOTS')
  await expect.poll(() => dotsCount(page)).toBeGreaterThan(3000)
})

test('a server error on the pins: no dots and a retry, which brings them (D-104)', async ({ page }) => {
  await failWith(page, { '/map/dots': 500 })
  await page.goto('/')
  const alert = page.getByTestId('map-error')
  await expect(alert).toContainText(text('errors.generic'), { timeout: 15_000 })
  expect(await dotsCount(page)).toBe(0)

  await recover(page)
  await page.getByTestId('map-retry').click()
  await expect(alert).toBeHidden()
  await expect.poll(() => dotsCount(page)).toBeGreaterThan(3000)
})
