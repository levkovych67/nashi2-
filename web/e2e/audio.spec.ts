import { expect, test, type Page } from '@playwright/test'
import { openLvivPins, settledPins, text, zoomInUntil } from './helpers/map'

const audioStatus = (page: Page) => page.evaluate(() => window.__nashiAudioState?.status)
const audioPin = (page: Page) => page.locator('[data-testid="pin"][data-has-audio="true"]').first()

/** Lviv at pin level; closer until a pin with a fragment has room to be an avatar. */
async function openAudioPin(page: Page) {
  await openLvivPins(page)
  await zoomInUntil(page, audioPin(page))
  await page.waitForTimeout(800) // the camera has stopped
  await settledPins(page)
}

test.describe('desktop hover', () => {
  test.beforeEach(({ isMobile }) => test.skip(isMobile, 'hover is a desktop gesture'))

  test('hovering a pin plays its fragment, leaving stops it', async ({ page }) => {
    await openAudioPin(page)
    await page.mouse.click(5, 300) // user activation opens the browser's autoplay gate
    const pin = audioPin(page)
    await pin.hover()
    await expect.poll(() => audioStatus(page), { timeout: 1_000 }).toBe('playing')
    await expect(pin.getByTestId('playing-badge')).toBeVisible()
    await page.mouse.move(700, 300)
    await expect.poll(() => audioStatus(page), { timeout: 3_000 }).toBe('idle')
    await expect(page.getByTestId('playing-badge')).toHaveCount(0)
  })

  test('before any click the browser blocks sound and the hint shows', async ({ page }) => {
    // Reaching a pin takes clicks, and a click is a user activation that opens the autoplay gate for good. So the
    // block the browser applies before any gesture is emulated: play() rejects with NotAllowedError.
    await page.addInitScript(() => {
      const play = HTMLMediaElement.prototype.play
      HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
        if ((window as unknown as { __blockAudio?: boolean }).__blockAudio) {
          return Promise.reject(new DOMException('blocked', 'NotAllowedError'))
        }
        return play.call(this)
      }
    })
    await openAudioPin(page)
    await page.evaluate(() => ((window as unknown as { __blockAudio?: boolean }).__blockAudio = true))
    await audioPin(page).hover()
    await expect.poll(() => audioStatus(page), { timeout: 2_000 }).toBe('blocked')
    await expect(page.getByText(text('map.soundBlockedHint'))).toBeVisible()
  })

  test('muted: hover does not start audio', async ({ page }) => {
    await openAudioPin(page)
    await page.mouse.click(5, 300)
    const sound = page.getByTestId('sound-toggle')
    await sound.click()
    await expect(sound).toHaveAttribute('aria-pressed', 'true')
    await expect(sound).toHaveAccessibleName(text('map.soundUnmute'))
    await audioPin(page).hover()
    await page.waitForTimeout(800)
    expect(await audioStatus(page)).toBe('idle')
    await sound.click()
    await expect(sound).toHaveAttribute('aria-pressed', 'false')
    await expect(sound).toHaveAccessibleName(text('map.soundMute'))
  })
})

test.describe('mobile tap', () => {
  test.beforeEach(({ isMobile }) => test.skip(!isMobile, 'tap is a phone gesture'))

  test('tap opens the profile window and plays, closing it stops', async ({ page }) => {
    await openAudioPin(page)
    // the controls cover the top of the map: tap the highest pin below them
    const pins = await page.locator('[data-testid="pin"][data-has-audio="true"]').all()
    const tops = await Promise.all(pins.map(async (p) => (await p.boundingBox())!.y))
    const free = tops.map((y, i) => ({ y, i })).filter(({ y }) => y > 130)
    // by its slug: the markers' order on the page is not the pin's identity
    const slug = await pins[free.sort((a, b) => a.y - b.y)[0].i].getAttribute('data-slug')
    const pin = page.locator(`[data-testid="pin"][data-slug="${slug}"]`)
    await pin.tap()
    const preview = page.getByTestId('musician-preview')
    await expect(preview).toBeVisible()
    await expect.poll(() => audioStatus(page), { timeout: 3_000 }).toBe('playing')
    await expect(pin).toHaveAttribute('aria-pressed', 'true')
    // the window covers the map, so the pin cannot be tapped again: the × closes the window and the fragment
    await preview.getByRole('button', { name: text('common.close') }).tap()
    await expect(preview).toBeHidden()
    await expect.poll(() => audioStatus(page), { timeout: 3_000 }).toBe('idle')
    await expect(pin).toHaveAttribute('aria-pressed', 'false')
  })
})
