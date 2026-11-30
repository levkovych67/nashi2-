import { expect, test, type Page } from '@playwright/test'
import pinsFile from '../../contracts/fixtures/map-pins.json' with { type: 'json' }
import { mapEl, text } from './helpers/map'

// The map's random music (D-96…D-100) with the mock API: six musicians of the fixtures have a Deezer track
// (contracts/fixtures/radio-demo.json). The Deezer widget is not loaded from the network: an empty page stands in.

const pool = pinsFile.pins.filter((p) => p.hasTrack)
const poolNames = pool.map((p) => p.name)

test.beforeEach(async ({ page }) => {
  await page.route('https://widget.deezer.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Deezer</title>' }),
  )
})

const play = (page: Page) => page.getByTestId('radio-play')
const player = (page: Page) => page.getByTestId('radio-player')
const playing = async (page: Page) => {
  await expect(player(page)).toHaveAttribute('data-status', 'playing')
  return (await page.getByTestId('radio-name').textContent())!
}

test('▶ plays a random musician of the pool in the official Deezer widget; × closes the player', async ({ page }) => {
  await page.goto('/')
  await expect(play(page)).toHaveAccessibleName(text('radio.play'))
  await play(page).click()
  const name = await playing(page)
  expect(poolNames).toContain(name)
  const widget = player(page).locator('iframe')
  await expect(widget).toHaveAttribute('src', /^https:\/\/widget\.deezer\.com\/widget\/auto\/track\/\d+\?autoplay=true$/)
  await expect(widget).toHaveAttribute('allow', /autoplay/)
  // while it is open the same button is ⏭
  await expect(play(page)).toHaveAccessibleName(text('radio.next'))

  // the controls move under the player (D-103)
  const card = (await player(page).boundingBox())!
  const sound = (await page.getByTestId('sound-toggle').boundingBox())!
  expect(sound.y).toBeGreaterThanOrEqual(card.y + card.height)

  await page.getByTestId('radio-close').click()
  await expect(player(page)).toHaveCount(0)
  await expect(play(page)).toHaveAccessibleName(text('radio.play'))
})

test('⏭ changes the musician; the region filter narrows the pool', async ({ page }) => {
  const lviv = pool.filter((p) => p.region === 'LVIV').map((p) => p.name)
  await page.goto('/?region=LVIV')
  await play(page).click()
  const first = await playing(page)
  expect(lviv).toContain(first)
  await play(page).click()
  await expect(page.getByTestId('radio-name')).not.toHaveText(first)
  const second = await playing(page)
  expect(lviv).toContain(second)
})

test('📍 brings the map to the musician’s pin, which shows as playing; the profile does not open (D-100)', async ({ page }) => {
  // the only musician with a track in Kharkiv oblast
  await page.goto('/?region=KHARKIV')
  await play(page).click()
  expect(await playing(page)).toBe('Жадан і Собаки')
  await page.getByTestId('radio-show-on-map').click()
  await expect.poll(async () => Number(await mapEl(page).getAttribute('data-zoom')), { timeout: 10_000 }).toBeGreaterThanOrEqual(14)
  const pin = page.locator('[data-testid="pin"][data-slug="zhadan-i-sobaky"]')
  await expect(pin).toHaveAttribute('data-playing', 'true')
  await expect(page.getByTestId('musician-preview')).toHaveCount(0)
})

test('muting stops and closes the player; muted, ▶ turns the sound on first (D-96, D-97)', async ({ page }) => {
  await page.goto('/')
  const sound = page.getByTestId('sound-toggle')
  await play(page).click()
  await playing(page)
  await sound.click()
  await expect(sound).toHaveAttribute('aria-pressed', 'true')
  await expect(player(page)).toHaveCount(0)

  await play(page).click()
  await expect(sound).toHaveAttribute('aria-pressed', 'false')
  await playing(page)
})

test('a filter without music says so and opens no player', async ({ page }) => {
  await page.goto('/?region=VOLYN')
  await play(page).click()
  await expect(page.getByTestId('toast')).toHaveText(text('radio.empty'))
  await expect(player(page)).toHaveCount(0)
})
