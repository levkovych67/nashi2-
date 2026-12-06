import { expect, test } from '@playwright/test'
import { activatePin, LVIV, mapEl, originNoticeText, ptext, tapDots, text } from './helpers/map'

// D-152 (map.origin-notice = INFO_BUTTON): no bar under the map; the «i» beside the sound shows what a pin marks in a
// hint under the buttons, on every level. The musician's card and profile keep the text always in view.
test('the «i» beside the sound explains the pin on every level; the card keeps the text', async ({ page, isMobile }) => {
  await page.goto('/')
  await expect(mapEl(page)).toHaveAttribute('data-level', 'DOTS')
  await expect(page.getByTestId('origin-notice')).toHaveCount(0)
  const info = page.getByRole('button', { name: 'Що означають позначки' })
  const hint = page.getByTestId('origin-hint')
  await expect(info).toBeVisible()
  await expect(hint).toHaveCount(0)

  await info.click()
  // what a pin marks, the types on now (the musicians a first visit opens on), the yellow and the light-blue pins (D-157, D-170)
  await expect(page.getByTestId('origin-hint-notice')).toHaveText(originNoticeText)
  await expect(page.getByTestId('origin-hint-selection')).toHaveText('Вибрано: музиканти')
  await expect(page.getByTestId('origin-hint-submitted')).toHaveText('Жовті піни — митці, яких запропонували самі митці або відвідувачі; профілі перевірили модератори')
  await expect(page.getByTestId('origin-hint-legend')).toHaveText('Блакитні піни — нова хвиля митців, народжених у незалежній Україні')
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

// D-170: with the profile form on (D-171; the mock turns it on), the hint ends with «Запропонувати себе →».
test('the «i» hint links «Запропонувати себе →» to the window over the same map, past the choice', async ({ page }) => {
  await page.goto('/?region=LVIV')
  await expect(page.locator('.n-map-stage')).toHaveAttribute('data-dots', /^[1-9]/)
  await page.getByRole('button', { name: text('map.originInfo') }).click()
  await page.getByTestId('origin-hint').getByRole('link', { name: text('map.suggestSelf') }).click()
  await expect(page).toHaveURL(/\/suggest\?region=LVIV&discipline=MUSIC&who=self$/)
  await expect(page.getByTestId('suggest-choice')).toHaveCount(0)
  await expect(page.getByRole('radio', { name: ptext('profile.relation.SELF') })).toBeChecked()
  // closing goes Back to that map
  await page.keyboard.press('Escape')
  await expect(page).toHaveURL(/\/\?region=LVIV&discipline=MUSIC$/)
})
