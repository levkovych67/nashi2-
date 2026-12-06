import { expect, test } from '@playwright/test'
import { activatePin, mapEl, settled, text } from './helpers/map'

test('unknown slug shows not found with a link to the map', async ({ page }) => {
  await page.goto('/m/no-such-musician')
  await expect(page.getByRole('heading', { name: text('errors.notFound') })).toBeVisible()
  await page.getByRole('link', { name: text('errors.backToMap') }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByTestId('map')).toBeVisible()
})

test('youtube iframe loads only after click', async ({ page }) => {
  // The mock fixtures have no videos: add one to the musician response the page receives.
  await page.addInitScript(() => {
    const original = window.fetch.bind(window)
    window.fetch = async (...args) => {
      const res = await original(...args)
      const url = args[0] instanceof Request ? args[0].url : String(args[0])
      if (!/\/musicians\/okean-elzy$/.test(url)) return res
      const body = await res.json()
      body.materials.videos = [{ youtubeId: 'dQw4w9WgXcQ', title: 'Тестове відео' }]
      return new Response(JSON.stringify(body), { status: res.status, headers: res.headers })
    }
  })
  const youtubeRequests: string[] = []
  await page.route(/youtube/, (route) => {
    youtubeRequests.push(route.request().url())
    return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>player</title>' })
  })
  await page.goto('/m/okean-elzy')
  const block = page.getByTestId('musician-youtube')
  await expect(block).toBeVisible()
  await page.waitForTimeout(500)
  await expect(block.locator('iframe')).toHaveCount(0)
  expect(youtubeRequests).toEqual([])
  await block.getByRole('button', { name: text('musician.playVideo').replace('{title}', 'Тестове відео') }).click()
  await expect(block.locator('iframe')).toHaveAttribute('src', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ')
  await expect.poll(() => youtubeRequests.length).toBeGreaterThan(0)
})

test('page shows all blocks and «Показати на карті» goes to the map with ?musician=<slug>', async ({ page }) => {
  await page.goto('/m/okean-elzy')
  await expect(page.getByTestId('musician-name')).toHaveText('Океан Ельзи')
  await expect(page.getByTestId('musician-origin').getByTestId('origin-notice')).toBeVisible()
  // the fixture carries a biography: its licence stands under it, in place of the plain text's source note
  await expect(page.getByTestId('musician-biography')).toContainText('CC BY-SA')
  await expect(page.getByTestId('text-source')).toHaveCount(0)
  // the top (D-170): kind, name, portrait, then «Показати на карті» beside the round heart, the social and platform icons
  await expect(page.getByTestId('musician-kind')).toHaveText('Гурт · з 1994')
  const like = page.getByRole('button', { name: /^Подобається, \d/ })
  await expect(like).toBeVisible()
  await expect(like.getByTestId('likes-count')).toHaveText(/\d/)
  await expect(page.getByText(text('musician.likeLabel'), { exact: true })).toHaveCount(0)
  await expect(page.getByTestId('musician-social-links').getByRole('link', { name: 'Instagram' })).toBeVisible()
  await expect(page.getByTestId('musician-platform-links').getByRole('link', { name: 'Spotify' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Увімкнути плеєр/ })).toHaveCount(0)
  const [show, heart, image, name] = await Promise.all(
    [page.getByRole('link', { name: text('musician.showOnMap') }), like, page.getByTestId('musician-image'), page.getByTestId('musician-name')].map((l) => l.boundingBox()),
  )
  expect(name!.y + name!.height).toBeLessThanOrEqual(image!.y)
  expect(image!.y + image!.height).toBeLessThanOrEqual(show!.y)
  expect(Math.abs(show!.y + show!.height / 2 - (heart!.y + heart!.height / 2))).toBeLessThan(2) // one row
  expect(heart!.x).toBeGreaterThan(show!.x)
  expect(Math.round(heart!.width)).toBe(Math.round(heart!.height)) // round
  await page.getByRole('link', { name: text('musician.showOnMap') }).click()
  await expect(page).toHaveURL(/\/\?musician=okean-elzy$/)
})

test('a pin opens the same profile in a window; «Показати на карті» there stays on the map', async ({ page, isMobile }) => {
  // the fixtures hold details for this musician; the deep link brings the camera to its pin, then the pin is used
  await page.goto('/?musician=okean-elzy')
  const pin = page.locator('[data-testid="pin"][data-slug="okean-elzy"]')
  await expect(pin).toBeVisible({ timeout: 15_000 })
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('musician-preview')).toBeHidden()
  await settled(pin) // the camera has stopped
  await activatePin(pin, isMobile)
  const preview = page.getByTestId('musician-preview')
  await expect(preview.getByRole('heading', { name: 'Океан Ельзи', level: 1 })).toBeVisible()
  // the whole profile, as on /m/okean-elzy
  for (const id of ['musician-biography', 'musician-origin', 'musician-social-links', 'musician-platform-links', 'musician-materials', 'musician-projects', 'like-button']) {
    await expect(preview.getByTestId(id), id).toBeAttached()
  }
  await preview.getByRole('button', { name: text('musician.showOnMap') }).click()
  await expect(preview).toBeHidden()
  await expect(page).toHaveURL(/\/$/)
  await expect(mapEl(page)).toBeVisible()
  await expect(pin).toBeFocused()

  // the page's own «Показати на карті» opens the window on the map
  await page.goto('/m/okean-elzy')
  await page.getByRole('link', { name: text('musician.showOnMap') }).click()
  await expect(mapEl(page)).toBeVisible()
  await expect(page.getByTestId('musician-preview').getByRole('heading', { name: 'Океан Ельзи', level: 1 })).toBeVisible()
})

test('a profile people suggested: who suggested it, uploaded pictures captioned, a work’s own track plays (D-165, D-170)', async ({ page }) => {
  await page.goto('/m/midnyi-papir')
  await expect(page.getByTestId('musician-submitted')).toHaveText(text('musician.submitted.SELF'))
  const album = page.getByTestId('works-ALBUM')
  await expect(album.getByRole('img', { name: text('musician.workImage').replace('{title}', 'Мідний папір (EP)') })).toBeVisible()
  await expect(album.getByTestId('work-credit')).toHaveText(text('musician.workUploaded.SELF'))
  const songs = page.getByTestId('works-SONG')
  await page.mouse.click(5, 5) // a user activation opens the browser's autoplay gate
  await songs.getByRole('button', { name: text('musician.workPlay').replace('{title}', 'Демоетюд 4') }).click()
  await expect.poll(() => page.evaluate(() => window.__nashiAudioState?.clipId)).toBe('c_6c616a827657ce10c9bfa3b4_2')
  const stop = songs.getByRole('button', { name: text('musician.workStop').replace('{title}', 'Демоетюд 4') })
  await expect(stop).toBeVisible()
  await stop.click()
  await expect(songs.getByRole('button', { name: text('musician.workPlay').replace('{title}', 'Демоетюд 4') })).toBeVisible()

  await page.goto('/m/tykha-liniia')
  await expect(page.getByTestId('musician-submitted')).toHaveText(text('musician.submitted.OTHER'))
  await expect(page.getByTestId('works-COMPOSITION').getByTestId('work-credit')).toHaveText(text('musician.workUploaded.OTHER'))
})
