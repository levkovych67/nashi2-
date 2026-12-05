import { expect, test, type Page } from '@playwright/test'
import pinsFile from '../../contracts/fixtures/map-pins.json' with { type: 'json' }
import { text } from './helpers/map'

const photo = (name: string) => new URL(`./files/${name}`, import.meta.url).pathname
const SUMMARY = 'Львівський гурт, що пише авторські композиції та грає на великих сценах.'

const next = (page: Page) => page.getByRole('button', { name: text('submit.next') }).click()
const stepTitle = (page: Page, id: 'who' | 'where' | 'about' | 'links' | 'photos' | 'review') =>
  expect(page.getByTestId('step-title')).toHaveText(text(`submit.step.${id}` as 'submit.step.who'))

async function pickOrigin(page: Page, typed = 'Бро') {
  await page.getByRole('combobox', { name: text('submit.field.originPlaceId.label') }).fill(typed)
  await page.getByRole('option', { name: 'Броди, Львівська область' }).click()
}

/** Walks steps 1-5 with valid data and stops on the review step. */
async function reachReview(page: Page, name: string, kind: 'PERSON' | 'BAND' = 'BAND') {
  await page.goto('/suggest')
  await page.getByLabel(text('submit.field.name.label')).fill(name)
  await page.getByRole('radio', { name: text(`submit.kind.${kind}`) }).check()
  await next(page)
  await stepTitle(page, 'where')
  await pickOrigin(page)
  await next(page)
  await stepTitle(page, 'about')
  await page.getByLabel(text('submit.field.summary.label')).fill(SUMMARY)
  await next(page)
  await stepTitle(page, 'links')
  await link(page, 1).fill('https://open.spotify.com/artist/abc')
  await next(page)
  await stepTitle(page, 'photos')
  await page.getByLabel(text('submit.field.images.label')).setInputFiles(photo('photo1.jpg'))
  await expect(page.locator('.n-suggest__photos li')).toHaveCount(1)
  await next(page)
  await stepTitle(page, 'review')
}

const link = (page: Page, n: number) =>
  page.getByRole('textbox', { name: text('submit.link.n').replace('{n}', String(n)), exact: true })

const send = (page: Page, label = text('submit.send')) => page.getByRole('button', { name: label }).click()

test('happy path: autocomplete, links with badge, two photos, success', async ({ page }) => {
  await page.goto('/suggest')
  await expect(page.getByRole('heading', { level: 1, name: text('submit.title') })).toBeVisible()
  await page.getByLabel(text('submit.field.name.label')).fill('Тестовий гурт')
  await page.getByRole('radio', { name: text('submit.kind.BAND') }).check()
  await next(page)

  await stepTitle(page, 'where')
  await pickOrigin(page)
  await expect(page.getByRole('combobox', { name: text('submit.field.originPlaceId.label') })).toHaveValue('Броди, Львівська область')
  await next(page)

  await stepTitle(page, 'about')
  await page.getByLabel(text('submit.field.summary.label')).fill(SUMMARY)
  const genre = page.getByLabel(text('submit.field.genres.label'))
  await genre.fill('фолк')
  await genre.press('Enter')
  await expect(page.locator('.n-suggest__chips li')).toHaveText(/фолк/)
  await next(page)

  await stepTitle(page, 'links')
  await link(page, 1).fill('https://open.spotify.com/artist/abc')
  await expect(page.getByTestId('platform-badge').first()).toHaveText(text('musician.platform.SPOTIFY'))
  await page.getByRole('button', { name: text('submit.link.add') }).click()
  await link(page, 2).fill('https://soundcloud.com/some-band')
  await expect(page.getByTestId('platform-badge').nth(1)).toHaveText(text('musician.platform.SOUNDCLOUD'))
  await next(page)

  await stepTitle(page, 'photos')
  await page.getByLabel(text('submit.field.images.label')).setInputFiles([photo('photo1.jpg'), photo('photo2.png')])
  await expect(page.locator('.n-suggest__photos li')).toHaveCount(2)
  await next(page)

  await stepTitle(page, 'review')
  const review = page.getByTestId('review')
  await expect(review).toContainText('Тестовий гурт')
  await expect(review).toContainText('Броди, Львівська область')
  await expect(review).toContainText('soundcloud.com/some-band')
  await page.getByLabel(text('submit.consent')).check()
  await send(page)

  // real upload progress is shown and a second press cannot send again
  await expect(page.getByTestId('submit-progress')).toBeVisible()
  await expect(page.getByRole('button', { name: text('submit.sending') })).toBeDisabled()
  await expect(page.getByRole('heading', { name: text('submit.success') })).toBeVisible({ timeout: 10_000 })
  await expect(page.getByTestId('suggest-form')).toHaveCount(0)

  // the draft is gone: a new visit starts empty
  await page.goto('/suggest')
  await expect(page.getByLabel(text('submit.field.name.label'))).toHaveValue('')
})

test('each step validates its own fields; going back keeps the values', async ({ page }) => {
  await page.goto('/suggest')
  await next(page)
  await expect(page.getByRole('alert').filter({ hasText: text('submit.error.required') })).toBeVisible()
  await stepTitle(page, 'who')
  await expect(page.getByLabel(text('submit.field.name.label'))).toBeFocused()
  await page.getByLabel(text('submit.field.name.label')).fill('Тарас')
  await next(page)
  await stepTitle(page, 'where')
  await page.getByRole('combobox', { name: text('submit.field.originPlaceId.label') }).fill('Бро')
  await next(page)
  await expect(page.getByRole('alert').filter({ hasText: text('submit.error.placePick') })).toBeVisible()
  await stepTitle(page, 'where')
  // the error focus returns to the field, whose suggestions open over the buttons once they arrive: close them first
  const place = page.getByRole('combobox', { name: text('submit.field.originPlaceId.label') })
  await expect(place).toBeFocused()
  await expect(page.getByRole('option').first()).toBeVisible()
  await place.press('Escape')
  await expect(page.getByRole('option')).toHaveCount(0)
  await page.getByRole('button', { name: text('submit.back') }).click()
  await expect(page.getByLabel(text('submit.field.name.label'))).toHaveValue('Тарас')
})

test('server validation errors are shown at the field, on the step that holds it', async ({ page }) => {
  await reachReview(page, 'Тестовий гурт [msw:400]')
  await page.getByLabel(text('submit.consent')).check()
  await send(page)
  await stepTitle(page, 'about')
  await expect(page.getByText('Опис не пройшов перевірку редакції')).toBeVisible()
  await expect(page.getByLabel(text('submit.field.summary.label'))).toBeFocused()
  await expect(page.getByLabel(text('submit.field.summary.label'))).toHaveValue(SUMMARY)
})

test('network failure keeps the data and allows a retry', async ({ page }) => {
  const name = 'Тестовий гурт [msw:abort]'
  await reachReview(page, name)
  await page.getByLabel(text('submit.consent')).check()
  await send(page)
  await expect(page.getByTestId('submit-error')).toHaveText(text('submit.error.offline'))
  await expect(page.getByTestId('review')).toContainText(name)
  await expect(page.getByLabel(text('submit.consent'))).toBeChecked()
  await send(page, text('submit.retry'))
  await expect(page.getByRole('heading', { name: text('submit.success') })).toBeVisible({ timeout: 10_000 })
})

test('birth place field only for a person', async ({ page }) => {
  await page.goto('/suggest')
  await page.getByLabel(text('submit.field.name.label')).fill('Тарас')
  await next(page)
  await stepTitle(page, 'where')
  await expect(page.getByRole('combobox', { name: text('submit.field.birthPlaceId.label') })).toBeVisible()
  await page.getByRole('button', { name: text('submit.back') }).click()
  await page.getByRole('radio', { name: text('submit.kind.BAND') }).check()
  await next(page)
  await stepTitle(page, 'where')
  await expect(page.getByRole('combobox', { name: text('submit.field.birthPlaceId.label') })).toHaveCount(0)
})

test('a non-image renamed to .jpg is rejected in the browser', async ({ page }) => {
  await page.goto('/suggest')
  await page.getByLabel(text('submit.field.name.label')).fill('Тарас')
  await next(page)
  await pickOrigin(page)
  await next(page)
  await page.getByLabel(text('submit.field.summary.label')).fill(SUMMARY)
  await next(page)
  await link(page, 1).fill('https://open.spotify.com/artist/abc')
  await next(page)
  await stepTitle(page, 'photos')
  await page.getByLabel(text('submit.field.images.label')).setInputFiles(photo('fake.jpg'))
  await expect(page.getByTestId('photo-problems')).toContainText(`fake.jpg: ${text('submit.error.imageUnreadable')}`)
  await expect(page.locator('.n-suggest__photos li')).toHaveCount(0)
  await next(page)
  await expect(page.getByText(text('submit.error.imagesCount'))).toBeVisible()
})

// D-122: the suggestion form is a window over the map, opened by the bar's «+», which is «−» meanwhile.
const plus = (page: Page) => page.getByTestId('suggest-open')
const suggestWindow = (page: Page) => page.getByRole('dialog', { name: text('submit.title') })

/** Marks the map's canvas, to tell later whether the map was mounted again. */
const markMap = (page: Page) => page.locator('canvas.maplibregl-canvas').evaluate((c) => ((c as HTMLElement).dataset.marked = 'yes'))

test('«+» on the map opens the window over it and becomes «−»; «−» closes it back to the same map', async ({ page }) => {
  await page.goto('/?region=LVIV')
  await expect(page.locator('.n-map-stage')).toHaveAttribute('data-dots', /^[1-9]/)
  await markMap(page)
  await expect(plus(page)).toHaveAccessibleName(text('submit.title'))
  await expect(plus(page)).toHaveAttribute('aria-expanded', 'false')
  await plus(page).click()
  await expect(suggestWindow(page)).toBeVisible()
  // the map under it opened on the musicians (D-154)
  await expect(page).toHaveURL(/\/suggest\?region=LVIV&discipline=MUSIC$/)
  // focus in the window; the bar's button is now «−»
  await expect(suggestWindow(page)).toBeFocused()
  await expect(plus(page)).toHaveAccessibleName(text('submit.close'))
  await expect(plus(page)).toHaveAttribute('aria-expanded', 'true')
  await expect(plus(page)).toHaveAttribute('aria-controls', 'suggest-window')
  expect(await plus(page).locator('.n-plus__v').evaluate((el) => getComputedStyle(el).transform)).not.toBe('none')
  // the map is still there under the blur, the same one
  await expect(page.locator('canvas.maplibregl-canvas[data-marked="yes"]')).toHaveCount(1)

  await plus(page).click()
  await expect(suggestWindow(page)).toHaveCount(0)
  await expect(page).toHaveURL(/\/\?region=LVIV&discipline=MUSIC$/)
  await expect(plus(page)).toHaveAccessibleName(text('submit.title'))
  await expect(plus(page)).toHaveAttribute('aria-expanded', 'false')
  await expect(plus(page)).toBeFocused()
  // never remounted: the same canvas, the same filtered dots
  await expect(page.locator('canvas.maplibregl-canvas[data-marked="yes"]')).toHaveCount(1)
  await expect(page.locator('.n-map-stage')).toHaveAttribute('data-dots', String(pinsFile.pins.filter((p) => p.region === 'LVIV' && p.disciplines.includes('MUSIC')).length))
})

test('a click beside the window keeps the form; Escape and × close it', async ({ page }) => {
  await page.goto('/')
  await plus(page).click()
  await page.getByLabel(text('submit.field.name.label')).fill('Тестовий гурт')
  const backdrop = page.getByTestId('dialog-backdrop')
  const box = (await backdrop.boundingBox())!
  await page.mouse.click(box.x + 4, box.y + box.height - 4)
  await expect(suggestWindow(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(suggestWindow(page)).toHaveCount(0)
  await expect(page).toHaveURL(/\/(\?discipline=MUSIC)?$/)
  // the text was kept in the draft: it is there when the window opens again
  await plus(page).click()
  await expect(page.getByLabel(text('submit.field.name.label'))).toHaveValue('Тестовий гурт')
  await suggestWindow(page).getByRole('button', { name: text('common.close') }).click()
  await expect(suggestWindow(page)).toHaveCount(0)
})

test('with photos added, closing asks first: back to the form keeps them, «Закрити» lets them go', async ({ page }) => {
  await reachReview(page, 'Гурт з фото')
  await suggestWindow(page).getByRole('button', { name: text('common.close') }).click()
  const ask = page.getByRole('alertdialog', { name: text('submit.closeConfirm.title') })
  await expect(ask).toContainText(text('submit.closeConfirm.photos'))
  await expect(ask.getByRole('button', { name: text('submit.closeConfirm.stay') })).toBeFocused()
  await ask.getByRole('button', { name: text('submit.closeConfirm.stay') }).click()
  await expect(ask).toHaveCount(0)
  await stepTitle(page, 'review')
  // the bar's «−» asks the same
  await plus(page).click()
  await page.getByRole('alertdialog').getByRole('button', { name: text('submit.closeConfirm.leave') }).click()
  await expect(suggestWindow(page)).toHaveCount(0)
  await expect(page).toHaveURL(/\/(\?discipline=MUSIC)?$/)
})

test('opened by its address (or from the About page), closing lands on the map in place of it', async ({ page }) => {
  await page.goto('/about')
  await page.getByRole('main').getByRole('link', { name: text('submit.title') }).click()
  await expect(suggestWindow(page)).toBeVisible()
  await expect(page.getByTestId('map')).toBeAttached()
  await page.keyboard.press('Escape')
  await expect(page).toHaveURL(/\/(\?discipline=MUSIC)?$/)
  await expect(page.getByTestId('map')).toBeAttached()
})

test('sent: «Повернутися до карти» closes the window; on a phone both ways on are full width and centred', async ({ page, isMobile }) => {
  await reachReview(page, 'Гурт, що надіслав')
  await page.getByLabel(text('submit.consent')).check()
  await send(page)
  const success = page.getByTestId('suggest-success')
  await expect(success.getByRole('heading', { name: text('submit.success') })).toBeVisible({ timeout: 10_000 })
  const back = success.getByRole('button', { name: text('errors.backToMap') })
  const another = success.getByRole('button', { name: text('submit.another') })
  const card = (await success.boundingBox())!
  const [a, b] = [(await back.boundingBox())!, (await another.boundingBox())!]
  const centre = (r: { x: number; width: number }) => r.x + r.width / 2
  if (isMobile) {
    // stacked, each the card's inner width, centred in it
    expect(b.y).toBeGreaterThan(a.y + a.height - 1)
    expect(Math.abs(a.width - b.width)).toBeLessThan(1)
    expect(Math.abs(centre(a) - centre(card))).toBeLessThan(2)
  } else {
    // a pair on one line, centred as a group
    expect(Math.abs(a.y - b.y)).toBeLessThan(1)
    expect(Math.abs((a.x + b.x + b.width) / 2 - centre(card))).toBeLessThan(2)
  }
  await back.click()
  await expect(suggestWindow(page)).toHaveCount(0)
  await expect(page).toHaveURL(/\/(\?discipline=MUSIC)?$/)
})
