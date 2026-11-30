import { expect, test, type Page } from '@playwright/test'
import pinsFile from '../../contracts/fixtures/map-pins.json' with { type: 'json' }
import { KYIV, mapEl, screenPoint, settledPins, tapDots } from './helpers/map'

// DOTS_PIN after the owner's addition (D-105…D-109): a pin is a dot or an avatar, never a number. The avatars are the
// pins that have room on the screen; the rest stay dots under and between them.

/** Centres of the avatars at rest (not those on their way back into a dot). */
async function avatarCentres(page: Page) {
  const boxes = await page.locator('[data-testid="pin"]:not([data-leaving])').evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect()
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
    }),
  )
  return boxes
}

test('over the densest city of the mock: no clusters or counts, and no two avatars overlap', async ({ page }) => {
  await page.goto('/')
  await tapDots(page, KYIV)
  await settledPins(page)
  await expect(page.getByTestId('cluster-bubble')).toHaveCount(0)
  await expect(page.locator('.n-bubble')).toHaveCount(0)
  const centres = await avatarCentres(page)
  expect(centres.length).toBeGreaterThan(5)
  let closest = Infinity
  for (let i = 0; i < centres.length; i++)
    for (let j = i + 1; j < centres.length; j++)
      closest = Math.min(closest, Math.hypot(centres[i].x - centres[j].x, centres[i].y - centres[j].y))
  // the footprint is the 44 px touch target: the targets never overlap (a pixel of rounding)
  expect(closest).toBeGreaterThanOrEqual(43)
  // and every avatar's face is the whole pin, not a cluster's number
  await expect(page.locator('[data-testid="pin"] .n-avatar__face')).toHaveCount(centres.length)
})

test('zooming in gives more pins room: more avatars, fewer dots between them', async ({ page }) => {
  await page.goto('/')
  await tapDots(page, KYIV)
  await settledPins(page)
  const before = (await avatarCentres(page)).length
  const map = mapEl(page)
  await page.locator('canvas.maplibregl-canvas').focus()
  for (let i = 0; i < 2; i++) {
    const zoom = (await map.getAttribute('data-zoom'))!
    await page.keyboard.press('Equal')
    await expect(map).not.toHaveAttribute('data-zoom', zoom)
  }
  await settledPins(page)
  // the screen now shows a smaller part of the city, yet more of its pins are avatars
  expect((await avatarCentres(page)).length).toBeGreaterThan(before)
})

test('zooming out, the pins that lose their room flow back into their dots and go (D-109)', async ({ page }) => {
  await page.goto('/')
  await tapDots(page, KYIV)
  const map = mapEl(page)
  await page.locator('canvas.maplibregl-canvas').focus()
  const zoom = (await map.getAttribute('data-zoom'))!
  await page.keyboard.press('Equal')
  await expect(map).not.toHaveAttribute('data-zoom', zoom)
  await settledPins(page)
  const close = (await avatarCentres(page)).length
  // the leaving phase lasts 240 ms: record it as it happens instead of sampling for it
  await page.evaluate(() => {
    const seen: { leaving: number; pressable: number } = { leaving: 0, pressable: 0 }
    ;(window as unknown as { __leaving: typeof seen }).__leaving = seen
    new MutationObserver((records) => {
      for (const r of records) {
        const el = r.target as HTMLElement
        if (r.attributeName !== 'data-leaving' || !el.dataset.leaving) continue
        seen.leaving++
        if (getComputedStyle(el).pointerEvents !== 'none') seen.pressable++
      }
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-leaving'] })
  })
  const back = (await map.getAttribute('data-zoom'))!
  await page.keyboard.press('Minus')
  await expect(map).not.toHaveAttribute('data-zoom', back)
  await settledPins(page)
  const seen = await page.evaluate(() => (window as unknown as { __leaving: { leaving: number; pressable: number } }).__leaving)
  // some left: on their way back into the dot they were not pressable, and now they are gone
  expect(seen.leaving).toBeGreaterThan(0)
  expect(seen.pressable).toBe(0)
  expect((await avatarCentres(page)).length).toBeLessThan(close)
})

test('a tap on a dot between the avatars brings it closer (D-106)', async ({ page }) => {
  await page.goto('/')
  await tapDots(page, KYIV)
  await settledPins(page)
  const map = mapEl(page)
  const zoom = Number(await map.getAttribute('data-zoom'))
  const box = (await map.boundingBox())!
  const avatars = new Set(await page.locator('[data-testid="pin"]').evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.slug)))
  // a pin of the city that stayed a dot, in the middle of the map and clear of every marker
  let dot: { x: number; y: number } | null = null
  for (const pin of pinsFile.pins.filter((p) => p.region === 'KYIV_CITY' && !avatars.has(p.slug))) {
    const at = await screenPoint(page, [pin.lon, pin.lat])
    if (at.x < box.x + 60 || at.x > box.x + box.width - 60 || at.y < box.y + 120 || at.y > box.y + box.height - 60) continue
    const free = await page.evaluate(({ x, y }) => !document.elementsFromPoint(x, y).some((e) => e.closest('.maplibregl-marker, .n-map-ui button, .n-map-credits')), at)
    if (free) {
      dot = at
      break
    }
  }
  expect(dot).not.toBeNull()
  await page.mouse.click(dot!.x, dot!.y)
  await expect.poll(async () => Number(await map.getAttribute('data-zoom')), { timeout: 5_000 }).toBeGreaterThan(zoom + 1.5)
  await expect(page.getByTestId('musician-preview')).toHaveCount(0)
})
