import { expect, test } from '@playwright/test'
import { mapEl } from './helpers/map'

// D-154…D-157 on the map: the light-blue pins of the artists born in independent Ukraine, and where the notes stand.

test('an artist born in independent Ukraine has a light-blue pin (D-156)', async ({ page }) => {
  // Дові, born 1992-07-19 (the fixtures' profile): the deep link flies to the pin
  await page.goto('/?musician=dovi')
  const pin = page.locator('[data-testid="pin"][data-slug="dovi"]')
  await expect(pin).toBeVisible()
  await expect(pin).toHaveClass(/n-marker--independence/)
  const ring = await pin.locator('.n-avatar__face').evaluate((el) => getComputedStyle(el).borderTopColor)
  // the light blue of the theme (light #12a8e0, dark #87d7ff), not the pin's usual ring
  expect(ring).toMatch(/^rgb\(\s*(18, 168, 224|135, 215, 255)\s*\)$/)
})

test('an artist added by people has a yellow pin, over light blue, and so has the dot it flows from (D-169)', async ({ page }) => {
  // Артур Логай stands in the fixtures for the artists added through the form of V1; born 1993, still yellow
  await page.goto('/?musician=artur-lohai')
  const pin = page.locator('[data-testid="pin"][data-slug="artur-lohai"]')
  await expect(pin).toBeVisible()
  await expect(pin).toHaveAttribute('data-tone', 'submitted')
  await expect(pin).toHaveAccessibleName(/, запропоновано$/)
  const ring = await pin.locator('.n-avatar__face').evaluate((el) => getComputedStyle(el).borderTopColor)
  const dot = await pin.locator('.n-pin-morph__dot').evaluate((el) => getComputedStyle(el).backgroundColor)
  // the yellow of the theme (light #ffc107, dark #ffd54a), the same on the ring and the dot of the morph
  expect(ring).toMatch(/^rgb\(\s*(255, 193, 7|255, 213, 74)\s*\)$/)
  expect(dot).toBe(ring)
})

test('the message of a type and the notes stand just above the artist types, clear of the top controls and the credits (D-155)', async ({ page }) => {
  await page.goto('/')
  await expect(mapEl(page)).toHaveAttribute('data-level', 'DOTS')
  const bar = page.getByTestId('discipline-bar')
  await bar.getByRole('button', { name: 'Живопис і графіка' }).click()
  const toast = page.getByTestId('toast')
  await expect(toast).toHaveText('Вибрано: художники')
  const t = (await toast.boundingBox())!
  const row = (await bar.getByRole('group').boundingBox())!
  const sound = (await page.getByTestId('sound-toggle').boundingBox())!
  expect(t.y + t.height).toBeLessThanOrEqual(row.y)
  expect(t.y).toBeGreaterThan(sound.y + sound.height)
  const credits = page.getByTestId('map-credits')
  if (await credits.isVisible()) {
    const c = (await credits.boundingBox())!
    expect(t.y + t.height).toBeLessThanOrEqual(c.y)
    expect(c.y + c.height).toBeLessThanOrEqual(row.y)
  }
  // centred over the map
  const stage = (await page.locator('.n-map-stage').boundingBox())!
  expect(Math.abs(t.x + t.width / 2 - (stage.x + stage.width / 2))).toBeLessThan(2)

  await bar.getByRole('button', { name: 'Акторство' }).click()
  await expect(toast).toHaveText('Вибрано також: актори')
  await bar.getByRole('button', { name: 'Живопис і графіка' }).click()
  await expect(toast).toHaveText('Прибрано: художники')
})
