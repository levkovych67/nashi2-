import { expect, test } from '@playwright/test'
import { activatePin, LVIV, mapEl, originNoticeText, tapDots } from './helpers/map'

test('origin notice stays visible on every level', async ({ page, isMobile }) => {
  await page.goto('/')
  const notice = page.getByTestId('origin-notice')

  await expect(mapEl(page)).toHaveAttribute('data-level', 'DOTS')
  await expect(notice).toBeVisible()
  await expect(notice).toHaveText(originNoticeText)

  await tapDots(page, LVIV)
  await expect(notice).toBeVisible()

  // the profile window covers the map; the origin card in it repeats the explanation
  await expect(async () => {
    if ((await page.getByTestId('pin').count()) === 0) await page.getByTestId('cluster-bubble').first().click({ timeout: 3_000 })
    await expect(page.getByTestId('pin').first()).toBeVisible({ timeout: 3_000 })
  }).toPass({ timeout: 20_000 })
  await activatePin(page.getByTestId('pin').first(), isMobile)
  await expect(page.getByTestId('musician-preview')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(notice).toBeVisible()
  await page.goto('/?musician=okean-elzy')
  await expect(page.getByTestId('musician-preview').getByTestId('musician-origin').getByTestId('origin-notice')).toHaveText(originNoticeText)
})
