import { expect, test } from '@playwright/test'
import { activatePin, bubble, drillInto, mapEl, originNoticeText } from './helpers/map'

test('origin notice stays visible on every level', async ({ page, isMobile }) => {
  await page.goto('/')
  const notice = page.getByTestId('origin-notice')

  await expect(mapEl(page)).toHaveAttribute('data-level', 'REGION')
  await expect(notice).toBeVisible()
  await expect(notice).toHaveText(originNoticeText)

  await bubble(page, 'Львівська область').click()
  await expect(mapEl(page)).toHaveAttribute('data-level', 'PLACE')
  await expect(notice).toBeVisible()

  await drillInto(page, 'Львів', 'PIN')
  await expect(notice).toBeVisible()

  // the profile window covers the map; the origin card in it repeats the explanation
  await activatePin(page.getByTestId('pin').first(), isMobile)
  await expect(page.getByTestId('musician-preview')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(notice).toBeVisible()
  await page.goto('/?musician=okean-elzy')
  await expect(page.getByTestId('musician-preview').getByTestId('musician-origin').getByTestId('origin-notice')).toHaveText(originNoticeText)
})
