import { expect, test, type Page } from '@playwright/test'
import { UPDATES } from '../src/content/updates'
import { text } from './helpers/map'

const panel = (page: Page) => page.getByRole('dialog', { name: text('recent.title') })

// the day the curated entries are dated: the panel keeps 90 days of them (Date only, the timers run as usual)
test.beforeEach(({ page }) => page.clock.setFixedTime(new Date('2026-11-30T12:00:00+02:00')))

test('«Останні» shows the news and the new musicians; a musician opens the profile window over the map', async ({ page }) => {
  await page.goto('/about')
  const open = page.getByTestId('recent-open')
  await expect(open).toHaveAttribute('aria-label', text('nav.recentUnread'))
  await open.click()
  await expect(panel(page).getByRole('heading', { name: text('recent.title') })).toBeVisible()
  for (const u of UPDATES) await expect(panel(page).getByText(u.title)).toBeVisible()
  const musicians = panel(page).getByTestId('recent-musician')
  await expect(musicians).toHaveCount(10)
  // opened: everything is read
  await expect(open).toHaveAttribute('aria-label', text('nav.recent'))

  const name = (await musicians.first().locator('.n-recent__name').textContent())!
  await musicians.first().click()
  await expect(page.getByRole('dialog', { name })).toBeVisible({ timeout: 15_000 })
  await expect(page).toHaveURL(/\/$/)
  // the next visit remembers the opening
  await page.reload()
  await expect(page.getByTestId('recent-open')).toHaveAttribute('aria-label', text('nav.recent'))
})

test('on the map a musician row opens the window directly; Esc on the panel gives the focus back', async ({ page }) => {
  await page.goto('/')
  const open = page.getByTestId('recent-open')
  await open.click()
  await expect(panel(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(panel(page)).toBeHidden()
  await expect(open).toBeFocused()
  await open.click()
  const row = panel(page).getByTestId('recent-musician').first()
  const name = (await row.locator('.n-recent__name').textContent())!
  await row.click()
  await expect(page.getByRole('dialog', { name })).toBeVisible({ timeout: 15_000 })
})

test('a musician without a pin (the newest, Kalush) opens the window by its slug, without a toast', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByTestId('map')).toHaveAttribute('data-level', 'REGION')
  const open = page.getByTestId('recent-open')
  await open.click()
  const row = panel(page).getByTestId('recent-musician').filter({ hasText: 'Kalush' })
  await expect(row).toBeVisible()
  await row.click()
  const dialog = page.getByRole('dialog', { name: 'Kalush' })
  await expect(dialog).toBeVisible({ timeout: 15_000 })
  await expect(dialog.getByTestId('musician-name')).toHaveText('Kalush')
  await expect(dialog.getByText(text('musician.showOnMap'))).toHaveCount(0)
  await expect(page.getByTestId('toast')).toHaveCount(0)
  await expect(page).not.toHaveURL(/musician=/)
  // the camera stays on the overview
  await expect(page.getByTestId('map')).toHaveAttribute('data-level', 'REGION')
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(open).toBeFocused()
})

test('musicians that fail to load leave the news and a retry', async ({ page }) => {
  await page.addInitScript(() => (window.__nashiMockFail = { '/musicians': 500 }))
  await page.goto('/about')
  await page.getByTestId('recent-open').click()
  const error = panel(page).getByTestId('recent-error')
  await expect(error).toContainText(text('recent.musiciansError'), { timeout: 10_000 })
  await expect(panel(page).getByText(UPDATES[0].title)).toBeVisible()
  await page.evaluate(() => delete window.__nashiMockFail)
  await error.getByRole('button', { name: text('errors.retry') }).click()
  await expect(panel(page).getByTestId('recent-musician')).toHaveCount(10)
  await expect(error).toBeHidden()
})

test('the slot turns from the menu to Цибуля, and only its active action takes focus', async ({ page }) => {
  await page.goto('/about')
  const slot = page.getByTestId('nav-slot')
  await expect(slot).toHaveAttribute('data-phase', 'menu')
  await expect(slot).toHaveAttribute('data-phase', 'tsybulia', { timeout: 3_000 })
  await expect(slot.locator('a, button').and(page.locator(':not([inert])'))).toHaveCount(1)
  // the bar stays within a 320 px phone without a horizontal scroll
  await page.setViewportSize({ width: 320, height: 640 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})
