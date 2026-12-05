import { expect, test } from '@playwright/test'
import { activatePin, LVIV, mapEl, originNoticeText, tapDots } from './helpers/map'

// D-152 (map.origin-notice = INFO_BUTTON): no bar under the map; the «i» beside the sound shows what a pin marks in a
// hint under the buttons, on every level. The musician's card and profile keep the text always in view.
test('the «i» beside the sound explains the pin on every level; the card keeps the text', async ({ page, isMobile }) => {
  await page.goto('/')
  await expect(mapEl(page)).toHaveAttribute('data-level', 'DOTS')
  await expect(page.getByTestId('origin-notice')).toHaveCount(0)
  const info = page.getByRole('button', { name: 'Що означає позначка' })
  const hint = page.getByTestId('origin-hint')
  await expect(info).toBeVisible()
  await expect(hint).toHaveCount(0)

  await info.click()
  await expect(hint).toHaveText(originNoticeText)
  await expect(info).toHaveAttribute('aria-expanded', 'true')
  await info.click()
  await expect(hint).toHaveCount(0)
  await info.click()
  await page.keyboard.press('Escape')
  await expect(hint).toHaveCount(0)

  await tapDots(page, LVIV)
  await expect(info).toBeVisible()
  await info.click()
  await expect(hint).toBeVisible()
  // a touch of the map hides it (on the map itself, not on a pin)
  await mapEl(page).dispatchEvent('pointerdown')
  await expect(hint).toHaveCount(0)

  // the profile window covers the map; the origin card in it repeats the explanation as text
  await expect(page.getByTestId('pin').first()).toBeVisible()
  await activatePin(page.getByTestId('pin').first(), isMobile)
  const preview = page.getByTestId('musician-preview')
  await expect(preview).toBeVisible()
  await expect(preview.getByTestId('musician-origin').getByTestId('origin-notice')).toHaveText(originNoticeText)
  await page.keyboard.press('Escape')
  await expect(preview).toBeHidden()
  await page.goto('/?musician=okean-elzy')
  await expect(page.getByTestId('musician-preview').getByTestId('musician-origin').getByTestId('origin-notice')).toHaveText(originNoticeText)
})
