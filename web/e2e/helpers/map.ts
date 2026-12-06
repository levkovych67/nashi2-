import { expect, type Locator, type Page } from '@playwright/test'
import copy from '../../src/design/copy.uk.json' with { type: 'json' }
import { DEFAULT_COPY as defaults } from '../../src/core/i18n/defaults.uk'
import { PROFILE_COPY } from '../../src/ui/suggest/profile/copy.uk'

export const originNoticeText = copy['map.originNotice']

export const mapEl = (page: Page) => page.getByTestId('map')

/** The centre of the city of Lviv, where its dots (DOTS_PIN) gather. */
export const LVIV: [lon: number, lat: number] = [24.03, 49.84]
/** The centre of Kyiv. */
export const KYIV: [lon: number, lat: number] = [30.52, 50.45]

/** Accessible name of a bubble is `cluster.ariaLabel`: "<name>, музикантів: <count>". */
export const bubble = (page: Page, name: string) =>
  page.getByRole('button', { name: new RegExp(`^${name}, `) }).first()

/**
 * Taps the bubble named `name` until the map reaches `level`. With the fixtures a city first sits inside a cluster
 * named after it, and each tap on a cluster zooms one expansion step closer (REGION_PLACE_PIN, see useRegionPlaceDefaults).
 */
export async function drillInto(page: Page, name: string, level: 'PLACE' | 'PIN') {
  const map = mapEl(page)
  await expect(async () => {
    if ((await map.getAttribute('data-level')) !== level) await bubble(page, name).click({ timeout: 3_000 })
    await expect(map).toHaveAttribute('data-level', level, { timeout: 3_000 })
  }).toPass({ timeout: 20_000 })
}

/**
 * Where [lon, lat] is on the page now: Web Mercator from the map's `data-center` and `data-zoom` (512 px tiles, like
 * MapLibre), relative to the map element.
 */
export async function screenPoint(page: Page, [lon, lat]: [number, number]): Promise<{ x: number; y: number }> {
  const map = mapEl(page)
  const [cLon, cLat] = (await map.getAttribute('data-center'))!.split(',').map(Number)
  const zoom = Number(await map.getAttribute('data-zoom'))
  const box = (await map.boundingBox())!
  const world = 512 * 2 ** zoom
  const x = (l: number) => ((l + 180) / 360) * world
  const y = (l: number) => ((1 - Math.log(Math.tan(Math.PI / 4 + (l * Math.PI) / 360)) / Math.PI) / 2) * world
  return { x: box.x + box.width / 2 + x(lon) - x(cLon), y: box.y + box.height / 2 + y(lat) - y(cLat) }
}

/**
 * DOTS_PIN: taps the dots at [lon, lat] until the map eases in to the pins there (D-93). The dots are drawn by WebGL
 * once their source has loaded, so the first taps may find none yet.
 */
export async function tapDots(page: Page, at: [number, number]) {
  const map = mapEl(page)
  await expect(map).toHaveAttribute('data-level', 'DOTS')
  await expect(page.locator('.n-map-stage')).toHaveAttribute('data-dots', /^[1-9]/)
  await expect(async () => {
    if ((await map.getAttribute('data-level')) === 'DOTS') {
      const { x, y } = await screenPoint(page, at)
      await page.mouse.click(x, y)
    }
    await expect(map).toHaveAttribute('data-level', 'PIN', { timeout: 3_000 })
  }).toPass({ timeout: 20_000 })
}

/** Ukraine → a tap on the dots of Lviv → the pins that have room flow out of their dots (D-106). */
export async function openLvivPins(page: Page) {
  await page.goto('/')
  await tapDots(page, LVIV)
  await expect(page.getByTestId('pin').first()).toBeVisible()
  await settledPins(page)
}

/**
 * The pins at rest: their morphs (and pop-ups) have finished, the leaving ones are gone. Endless animations (the
 * equalizer of a pin whose fragment plays under a resting mouse) do not count.
 */
export async function settledPins(page: Page) {
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            document.getAnimations().filter((a) => {
              const effect = a.effect as KeyframeEffect
              return effect.getTiming().iterations !== Infinity && (effect.target as Element | null)?.closest('.n-marker')
            }).length,
        ),
      { timeout: 10_000 },
    )
    .toBe(0)
  await expect(page.locator('[data-testid="pin"][data-leaving]')).toHaveCount(0)
}

/** Zooms the map in a step at a time with its own keyboard zoom (there are no buttons, D-95) until `target` shows. */
export async function zoomInUntil(page: Page, target: Locator) {
  const map = mapEl(page)
  await page.locator('canvas.maplibregl-canvas').focus()
  while ((await target.count()) === 0) {
    const zoom = (await map.getAttribute('data-zoom'))!
    if (Number(zoom) >= 16.99) break
    await page.keyboard.press('Equal')
    await expect(map).not.toHaveAttribute('data-zoom', zoom)
  }
  await expect(target.first()).toBeVisible()
}

/** Phones tap (touch → audio gesture), desktops click with the mouse (hover plays, click opens the preview). */
export async function activatePin(pin: Locator, isMobile: boolean) {
  if (isMobile) await pin.tap()
  else await pin.click()
}

/** UI copy as the app shows it: studio overrides over the defaults. */
export const text = (key: keyof typeof defaults) => ({ ...defaults, ...copy })[key as keyof typeof copy] ?? defaults[key]

/** A text of the profile form (its own chunk's copy, D-159), `{name}` filled. */
export const ptext = (key: keyof typeof PROFILE_COPY, vars: Record<string, string | number> = {}) =>
  PROFILE_COPY[key].replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? `{${k}}`))

/** The mock config with submission.profileFlow off: the old suggestion form (D-171), set before the app loads. */
export const withOldForm = (page: Page) =>
  page.addInitScript(() => {
    ;(globalThis as { __nashiMockProfileFlow?: boolean }).__nashiMockProfileFlow = false
  })

/** How many dots the map draws (the musicians matching the filters, DOTS_PIN); there is no count on screen (D-95). */
export async function dotsCount(page: Page): Promise<number> {
  return Number(await page.locator('.n-map-stage').getAttribute('data-dots'))
}

/** Phones open the filters in a sheet; desktops show them in a left panel. */
export async function openFilters(page: Page, isMobile: boolean) {
  if (isMobile) await page.getByTestId('filters-open').click()
  await expect(page.getByRole('button', { name: text('filters.apply') })).toBeVisible()
}

/** Waits until the element stops moving (the camera has come to rest), instead of sleeping a fixed time. */
export async function settled(locator: Locator) {
  let previous = ''
  await expect
    .poll(async () => {
      const now = JSON.stringify(await locator.boundingBox())
      const same = now === previous
      previous = now
      return same
    }, { intervals: [150], timeout: 10_000 })
    .toBe(true)
}

/**
 * Test-only: the core's plain three levels (REGION_PLACE_PIN: region and city bubbles with numbers), injected as
 * APPROVED. The approved decisions.json selects DOTS_PIN (D-91), but the core still supports the bubbles, so the
 * drill-down through them stays covered. The app reads window.__nashiDecisions in mock / dev mode only.
 */
export async function useRegionPlaceDefaults(page: Page) {
  await page.addInitScript(() => {
    window.__nashiDecisions = {
      'map.aggregation': { variant: 'REGION_PLACE_PIN', status: 'APPROVED' },
      'map.initial-view': { variant: 'UKRAINE', status: 'APPROVED' },
    }
  })
}
