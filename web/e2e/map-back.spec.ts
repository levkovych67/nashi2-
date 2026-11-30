import { expect, test } from '@playwright/test'
import { mapEl, openLvivPins, settled } from './helpers/map'

test('Back from a page opened in the profile window returns to the same place on the map, with the window open', async ({ page }) => {
  // the fixtures hold details (and so a link to another page) for this musician; the deep link opens its window
  await page.goto('/?musician=okean-elzy')
  const map = mapEl(page)
  await expect(map).toHaveAttribute('data-level', 'PIN', { timeout: 15_000 })
  const preview = page.getByTestId('musician-preview')
  await expect(preview.getByTestId('musician-name')).toHaveText('Океан Ельзи')
  const selected = page.locator('[data-testid="pin"][data-slug="okean-elzy"]')
  await settled(selected)
  const zoom = (await map.getAttribute('data-zoom'))!
  const where = (await selected.boundingBox())!

  // a project with its own page is a link out of the window
  await preview.getByTestId('musician-projects').getByRole('link', { name: 'Вакарчук' }).click()
  await expect(page).toHaveURL(/\/m\/sviatoslav-vakarchuk$/)
  await expect(map).toHaveCount(0)

  await page.goBack()
  await expect(map).toHaveAttribute('data-level', 'PIN')
  await expect(map).toHaveAttribute('data-zoom', zoom)
  await expect(page.getByTestId('musician-preview').getByTestId('musician-name')).toHaveText('Океан Ельзи')
  await expect(selected).toHaveAttribute('aria-pressed', 'true')
  await settled(selected)
  const back = (await selected.boundingBox())!
  expect(Math.abs(back.x - where.x)).toBeLessThan(2)
  expect(Math.abs(back.y - where.y)).toBeLessThan(2)
})

test('a reload keeps the camera; a fresh visit (new tab) still opens on the whole of Ukraine', async ({ page }) => {
  await openLvivPins(page)
  await page.reload()
  await expect(mapEl(page)).toHaveAttribute('data-level', 'PIN')
  const fresh = await page.context().newPage()
  await fresh.goto('/')
  await expect(mapEl(fresh)).toHaveAttribute('data-level', 'REGION')
})
