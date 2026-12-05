import { expect, test } from '@playwright/test'
import pinsFile from '../../contracts/fixtures/map-pins.json' with { type: 'json' }
import { activatePin, bubble, dotsCount, drillInto, LVIV, mapEl, openLvivPins, tapDots, useRegionPlaceDefaults } from './helpers/map'

// a first visit opens on the musicians (D-154)
const musicians = pinsFile.pins.filter((p) => p.disciplines.includes('MUSIC'))
const lviv = musicians.filter((p) => p.region === 'LVIV').length

test('opens on all of Ukraine as dots, with the «i» of the origin, the artist types and the map credits (D-91, D-102, D-152, D-153)', async ({ page }) => {
  await page.goto('/')
  await expect(mapEl(page)).toHaveAttribute('data-level', 'DOTS')
  await expect.poll(() => dotsCount(page)).toBe(musicians.length)
  await expect(page.locator('.maplibregl-marker')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Що означають позначки' })).toBeVisible()
  await expect(page.getByTestId('discipline-bar').getByRole('button')).toHaveCount(8)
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
  // over the middle of the map: the bottom edge has the artist types' buttons (D-153)
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 30, box.y + box.height / 2 - 20, { steps: 4 })
  await page.mouse.up()
  await expect(credits).toBeHidden({ timeout: 2_000 })
})

test('a tap on the dots of a city brings its pins; «До всієї України» goes back to the dots', async ({ page }) => {
  await page.goto('/')
  await tapDots(page, LVIV)
  const marker = page.getByTestId('pin').first()
  await expect(marker).toBeVisible()
  await page.getByTestId('back-to-ukraine').click()
  await expect(mapEl(page)).toHaveAttribute('data-level', 'DOTS')
  await expect(page.locator('.maplibregl-marker')).toHaveCount(0)
  await expect(page.getByTestId('back-to-ukraine')).toHaveCount(0)
})

test('the pins flow out of their dots: the BUBBLE morph, 0–100 ms apart (D-108)', async ({ page }) => {
  await page.goto('/')
  await tapDots(page, LVIV)
  const pin = page.locator('[data-testid="pin"].n-morph--bubble').first()
  await expect(pin).toBeAttached()
  const morph = await pin.evaluate((el) => {
    const visual = getComputedStyle(el.querySelector('.n-pin-morph')!)
    return {
      button: getComputedStyle(el).animationName,
      name: visual.animationName,
      fill: visual.animationFillMode,
      delay: parseFloat(visual.animationDelay) * 1000,
      dot: getComputedStyle(el.querySelector('.n-pin-morph__dot')!).animationName,
      skin: getComputedStyle(el.querySelector('.n-pin-morph__skin')!).animationName,
    }
  })
  // the marker's own button does not move: MapLibre owns the marker element's transform
  expect(morph.button).toBe('none')
  expect(morph).toMatchObject({ name: 'n-bubble-in', fill: 'backwards', dot: 'n-bubble-dot-in', skin: 'n-bubble-skin-in' })
  expect(morph.delay).toBeGreaterThanOrEqual(0)
  expect(morph.delay).toBeLessThanOrEqual(100)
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
  // the button is the touch target; only the visual inside it flows out of the dot (D-108)
  const box = (await page.getByTestId('pin').first().boundingBox())!
  expect(box.width).toBeGreaterThanOrEqual(44)
  expect(box.height).toBeGreaterThanOrEqual(44)
})
