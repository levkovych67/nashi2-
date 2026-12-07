import { expect, test } from '@playwright/test'
import pinsFile from '../../contracts/fixtures/map-pins.json' with { type: 'json' }
import { dotsCount, LVIV, mapEl, tapDots, useRegionPlaceDefaults } from './helpers/map'

// What the map does with the owner's approved decisions (decisions.json: DOTS_PIN and UKRAINE since 2026-11-30, D-91,
// D-95), and, via an injected override, with the core's three levels of bubbles that DOTS_PIN replaced.

test('approved DOTS_PIN: the overview is dots without markers; a tap on a city eases in to its pins (D-91, D-93)', async ({ page }) => {
  await page.goto('/')
  const map = mapEl(page)
  await expect(map).toHaveAttribute('data-level', 'DOTS')
  // the musicians the map opens on (D-154)
  await expect.poll(() => dotsCount(page)).toBe(pinsFile.pins.filter((p) => p.disciplines.includes('MUSIC')).length)
  await expect(page.locator('.maplibregl-marker')).toHaveCount(0)

  await tapDots(page, LVIV)
  expect(Number(await map.getAttribute('data-zoom'))).toBeCloseTo(10.5, 1)
  await expect(page.getByTestId('pin').first()).toBeVisible()
  await expect(page.getByTestId('cluster-bubble')).toHaveCount(0)
  await expect(page.getByTestId('region-bubble')).toHaveCount(0)
  await expect(page.getByTestId('place-bubble')).toHaveCount(0)
})

test('approved UKRAINE: no «Біля мене», no count, no legend and no zoom buttons over the map (D-95)', async ({ page }) => {
  await page.goto('/')
  await expect(mapEl(page)).toHaveAttribute('data-level', 'DOTS')
  await expect(page.getByTestId('radio-play')).toBeVisible()
  for (const id of ['sound-toggle', 'near-me', 'near-me-hint', 'results-count', 'choropleth-legend', 'zoom']) {
    await expect(page.getByTestId(id)).toHaveCount(0)
  }
  await expect(page.locator('.maplibregl-ctrl-attrib, .maplibregl-ctrl-zoom-in')).toHaveCount(0)
})

test('the core three levels (REGION_PLACE_PIN) still work when injected: region bubbles, no dots', async ({ page }) => {
  await useRegionPlaceDefaults(page)
  await page.goto('/')
  await expect(mapEl(page)).toHaveAttribute('data-level', 'REGION')
  await expect(page.getByTestId('region-bubble').first()).toBeVisible()
  await expect(page.locator('.n-map-stage')).not.toHaveAttribute('data-dots', /./)
})
