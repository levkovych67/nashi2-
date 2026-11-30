import { expect, test } from '@playwright/test'
import pinsFile from '../../contracts/fixtures/map-pins.json' with { type: 'json' }
import { activatePin, bubble, dotsCount, drillInto, LVIV, mapEl, openLvivPins, tapDots, useRegionPlaceDefaults } from './helpers/map'

const lviv = pinsFile.pins.filter((p) => p.region === 'LVIV').length

test('opens on all of Ukraine as dots, with the origin notice and the map credits (D-91, D-102)', async ({ page }) => {
  await page.goto('/')
  await expect(mapEl(page)).toHaveAttribute('data-level', 'DOTS')
  await expect.poll(() => dotsCount(page)).toBe(pinsFile.pins.length)
  await expect(page.locator('.maplibregl-marker')).toHaveCount(0)
  await expect(page.getByTestId('origin-notice')).toBeVisible()
  // the credits show with links, then fade out completely after five seconds: no (i) is left
  const credits = page.getByTestId('map-credits')
  await expect(credits).toBeVisible()
  await expect(credits.getByRole('link', { name: 'OpenStreetMap' })).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright')
  await expect(credits).toBeHidden({ timeout: 8_000 })
  await expect(page.locator('.maplibregl-ctrl-attrib')).toHaveCount(0)
})

test('the credits go at the first touch of the map, before their five seconds (D-102)', async ({ page }) => {
  await page.goto('/')
  await expect(mapEl(page)).toHaveAttribute('data-level', 'DOTS')
  const credits = page.getByTestId('map-credits')
  await expect(credits).toBeVisible()
  const box = (await mapEl(page).boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 40)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 30, box.y + box.height - 60, { steps: 4 })
  await page.mouse.up()
  await expect(credits).toBeHidden({ timeout: 2_000 })
})

test('a tap on the dots of a city brings its pins; «До всієї України» goes back to the dots', async ({ page }) => {
  await page.goto('/')
  await tapDots(page, LVIV)
  const marker = page.getByTestId('pin').or(page.getByTestId('cluster-bubble')).first()
  await expect(marker).toBeVisible()
  await page.getByTestId('back-to-ukraine').click()
  await expect(mapEl(page)).toHaveAttribute('data-level', 'DOTS')
  await expect(page.locator('.maplibregl-marker')).toHaveCount(0)
  await expect(page.getByTestId('back-to-ukraine')).toHaveCount(0)
})

test('the pins pop up as they appear (D-94)', async ({ page }) => {
  await page.goto('/')
  await tapDots(page, LVIV)
  const marker = page.locator('.n-marker--pop').first()
  await expect(marker).toBeVisible()
  const pop = await marker.evaluate((el) => {
    const s = getComputedStyle(el)
    return { name: s.animationName, fill: s.animationFillMode, delay: parseFloat(s.animationDelay) * 1000 }
  })
  expect(pop.name).toBe('n-pin-pop')
  expect(pop.fill).toBe('backwards')
  expect(pop.delay).toBeGreaterThanOrEqual(0)
  expect(pop.delay).toBeLessThanOrEqual(180)
})

test('the core three levels (injected REGION_PLACE_PIN) still drill down region → place → pins', async ({ page }) => {
  await useRegionPlaceDefaults(page)
  await page.goto('/')
  await expect(mapEl(page)).toHaveAttribute('data-level', 'REGION')
  await bubble(page, 'Львівська область').click()
  await expect(mapEl(page)).toHaveAttribute('data-level', 'PLACE')
  await expect(page.getByTestId('region-bubble')).toHaveCount(0)
  await drillInto(page, 'Львів', 'PIN')
  const pin = page.getByTestId('pin').first()
  await expect(pin).toBeVisible()
  await expect(pin).toHaveAttribute('data-slug', /.+/)
  await expect(pin).toHaveAttribute('data-has-audio', /^(true|false)$/)
  await expect(pin).toHaveAccessibleName(/.+, .+/)

  await page.getByTestId('back-to-ukraine').click()
  await expect(mapEl(page)).toHaveAttribute('data-level', 'REGION')
  await expect.poll(() => page.getByTestId('region-bubble').count()).toBeGreaterThanOrEqual(20)
})

test('deep link ?region=LVIV opens the region with only its dots', async ({ page }) => {
  await page.goto('/?region=LVIV')
  await expect(mapEl(page)).toHaveAttribute('data-level', 'DOTS')
  await expect.poll(async () => Number(await mapEl(page).getAttribute('data-zoom'))).toBeGreaterThanOrEqual(7)
  await expect.poll(() => dotsCount(page)).toBe(lviv)
  await expect(page).toHaveURL(/[?&]region=LVIV\b/)
  await tapDots(page, LVIV)
})

test('tapping a pin opens the musician preview', async ({ page, isMobile }) => {
  await openLvivPins(page)
  const pin = page.getByTestId('pin').first()
  const name = (await pin.getAttribute('aria-label'))!.split(', ')[0]
  await activatePin(pin, isMobile)
  await expect(pin).toHaveAttribute('aria-pressed', 'true')
  const preview = page.getByTestId('musician-preview')
  await expect(preview).toBeVisible()
  await expect(preview).toContainText(name)
  await page.keyboard.press('Escape')
  await expect(preview).toBeHidden()
})

test('touch targets are at least 44px on mobile', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'touch targets are a phone requirement')
  await page.goto('/')
  await expect(mapEl(page)).toHaveAttribute('data-level', 'DOTS')
  for (const id of ['filters-open', 'sound-toggle', 'radio-play']) {
    const box = (await page.getByTestId(id).boundingBox())!
    expect(box.width, id).toBeGreaterThanOrEqual(44)
    expect(box.height, id).toBeGreaterThanOrEqual(44)
  }

  await openLvivPins(page)
  for (const marker of [page.getByTestId('pin').first(), page.getByTestId('cluster-bubble').first()]) {
    if ((await marker.count()) === 0) continue
    // measured at rest: the pop-up animation scales the button while it runs (D-94)
    await marker.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
    const box = (await marker.boundingBox())!
    expect(box.width).toBeGreaterThanOrEqual(44)
    expect(box.height).toBeGreaterThanOrEqual(44)
  }
})
